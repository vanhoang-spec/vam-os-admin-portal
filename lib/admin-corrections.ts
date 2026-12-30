import "server-only";

import { createHash } from "node:crypto";

import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canManageWorkflow } from "@/lib/auth-constants";
import { canOperateAnyScope, canOperateSeason, getAdminScopeContext, getScopeFilter } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { SEASON_CONFIG } from "@/lib/season-config";
import { compareNewest, newestFirst } from "@/lib/list-order";
import type { JsonRecord, MentoringRecap, Person, Season } from "@/lib/types";
import { normalizeMeetingType } from "./normalizers";
import { canBulkDeleteRecap } from "@/lib/permissions";
import { bulkDeleteMessage, checkBeforeDelete, parseConfirmedRecaps, type BulkDeleteSummary } from "@/lib/recap-bulk-delete-core";
import {
  evaluateRecapUpload,
  parseRecapUploadTable,
  recapTableFingerprint,
  selectRowsToInsert,
  type KeepDecision,
  type RecapUploadContext,
  type RecapUploadPreview,
  type RecapUploadRow
} from "@/lib/recap-upload-core";

export type AdminWorkflowStatus = "open" | "in_progress" | "resolved" | "dropped" | "no_response";
export type AdminWorkflowType =
  | "followup_no_recap"
  | "data_issue"
  | "unmatched_recap"
  | "missing_mentee"
  | "missing_mentor"
  | "invalid_date"
  | "duplicate_recap";

export type AdminActionItem = JsonRecord & {
  id: string;
  type: AdminWorkflowType;
  target_person_id: string | null;
  season_code: string | null;
  status: AdminWorkflowStatus;
  owner_email: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminDataIssue = {
  key: string;
  type: AdminWorkflowType;
  label: string;
  severity: "high" | "medium" | "low";
  recap_id: string;
  target_person_id: string | null;
  season_code: string;
  meeting_date: string | null;
  mentee_name: string | null;
  mentor_name: string | null;
  recap_url: string | null;
  details: string;
  actionItem?: AdminActionItem | null;
};

export type AdminCorrectionData = {
  ok: boolean;
  error: string | null;
  issues: AdminDataIssue[];
  followups: AdminActionItem[];
  actionItems: AdminActionItem[];
  recaps: MentoringRecap[];
  people: Person[];
  seasons: Season[];
};

export type MutationResult = {
  ok: boolean;
  message: string;
};

const DEFAULT_SEASON_CODE = SEASON_CONFIG.CURRENT_OPERATING_SEASON_CODE;
const SAFE_ERROR = "Không thể thực hiện tác vụ. Vui lòng kiểm tra migration Phase 2D và server logs.";
const RECAP_STATUSES = new Set(["submitted", "needs_review", "invalid", "duplicate", "deleted", "excluded"]);
const ACTION_STATUSES = new Set(["open", "in_progress", "resolved", "dropped", "no_response"]);
const ACTION_TYPES = new Set([
  "followup_no_recap",
  "data_issue",
  "unmatched_recap",
  "missing_mentee",
  "missing_mentor",
  "invalid_date",
  "duplicate_recap"
]);

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string; hint?: string; details?: string };
  console.error("[admin-corrections]", scope, {
    code: err?.code,
    message: err?.message ?? String(error),
    hint: err?.hint,
    details: err?.details
  });
}

function clientResult() {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { client: null, error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server." };
  return { client, error: null };
}

async function requireWorkflowAdmin(): Promise<{ ok: true; admin: Awaited<ReturnType<typeof getCurrentAdminUser>> } | { ok: false; message: string }> {
  const admin = await getCurrentAdminUser();
  if (!canManageWorkflow(admin)) return { ok: false, message: "Bạn không có quyền quản lý correction workflow." };
  const ctx = await getAdminScopeContext();
  if (!canOperateAnyScope(ctx)) return { ok: false, message: "Ban khong co quyen operations trong pham vi chuong trinh." };
  return { ok: true, admin };
}

async function requireOperationsForSeason(seasonId: string | null | undefined) {
  const ctx = await getAdminScopeContext();
  if (await canOperateSeason(ctx, seasonId)) return { ok: true as const };
  return { ok: false as const, message: "Ban khong co quyen operations trong mua nay." };
}

function clean(value: unknown) {
  const text = String(value ?? "").trim();
  return text || null;
}

function validStatus(value: unknown): AdminWorkflowStatus {
  const status = String(value ?? "open").trim();
  return ACTION_STATUSES.has(status) ? (status as AdminWorkflowStatus) : "open";
}

function validType(value: unknown): AdminWorkflowType {
  const type = String(value ?? "data_issue").trim();
  return ACTION_TYPES.has(type) ? (type as AdminWorkflowType) : "data_issue";
}

function validRecapStatus(value: unknown) {
  const status = String(value ?? "submitted").trim();
  return RECAP_STATUSES.has(status) ? status : "submitted";
}

function validateDate(value: string | null) {
  if (!value) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function seasonCodeFor(seasonsById: Map<string, Season>, seasonId: string | null | undefined) {
  return (seasonId ? seasonsById.get(seasonId)?.code : null) ?? DEFAULT_SEASON_CODE;
}

function issueKey(type: AdminWorkflowType, recapId: string, extra = "") {
  return `${type}:${recapId}${extra ? `:${extra}` : ""}`;
}

async function writeAdminAudit(client: any, input: {
  actionType: string;
  beforeData?: unknown;
  afterData?: unknown;
  details?: unknown;
}) {
  try {
    const admin = await getCurrentAdminUser();
    const { error } = await client.from("admin_audit_log").insert({
      actor_admin_user_id: admin?.id ?? null,
      action_type: input.actionType,
      target_admin_user_id: null,
      before_data: input.beforeData ?? null,
      after_data: input.afterData ?? null,
      details: input.details ?? null
    });
    if (error) log("admin_audit_log insert failed", error);
  } catch (error) {
    log("admin audit crashed", error);
  }
}

async function writeActivityAudit(client: any, input: {
  targetId: string;
  correctionType: string;
  fieldName?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
}) {
  const admin = await getCurrentAdminUser();
  const correctedBy = admin?.full_name ? `${admin.full_name} <${admin.email}>` : admin?.email ?? "admin";
  const { error } = await client.from("activity_correction_log").insert({
    target_table: "mentoring_recaps",
    target_id: input.targetId,
    correction_type: input.correctionType,
    field_name: input.fieldName ?? null,
    old_value: input.oldValue === undefined || input.oldValue === null ? null : String(input.oldValue),
    new_value: input.newValue === undefined || input.newValue === null ? null : String(input.newValue),
    reason: input.reason ?? null,
    corrected_by: correctedBy
  });
  if (error) log("activity_correction_log insert failed", error);
}

async function selectAll<T>(client: any, table: string, columns = "*") {
  let allData: T[] = [];
  let from = 0;
  const step = 1000;
  while (true) {
    const { data, error } = await client.from(table).select(columns).range(from, from + step - 1);
    if (error) {
      log(`${table} select failed`, error);
      return { data: allData, error: error.message as string };
    }
    if (!data || data.length === 0) break;
    allData = allData.concat(data as T[]);
    if (data.length < step) break;
    from += step;
  }
  return { data: allData, error: null };
}

function buildIssues(input: {
  recaps: MentoringRecap[];
  people: Person[];
  seasons: Season[];
  actionItems: AdminActionItem[];
}) {
  const peopleById = new Map(input.people.map((person) => [person.id, person]));
  const seasonsById = new Map(input.seasons.map((season) => [season.id, season]));
  const activeItemsByKey = new Map<string, AdminActionItem>();
  for (const item of input.actionItems) {
    const key = String(item.metadata?.issue_key ?? "");
    if (key && item.status !== "resolved" && item.status !== "dropped") activeItemsByKey.set(key, item);
  }

  const issues: AdminDataIssue[] = [];
  const duplicateBuckets = new Map<string, MentoringRecap[]>();
  for (const recap of input.recaps.filter((row) => row.status !== "deleted" && row.status !== "excluded")) {
    const seasonCode = seasonCodeFor(seasonsById, recap.season_id);
    const mentee = recap.mentee_person_id ? peopleById.get(recap.mentee_person_id) : undefined;
    const mentor = recap.mentor_person_id ? peopleById.get(recap.mentor_person_id) : undefined;
    const base = {
      recap_id: recap.id,
      target_person_id: recap.mentee_person_id ?? recap.mentor_person_id ?? null,
      season_code: seasonCode,
      meeting_date: recap.meeting_date,
      mentee_name: mentee?.full_name ?? mentee?.email_primary ?? null,
      mentor_name: mentor?.full_name ?? mentor?.email_primary ?? null,
      recap_url: recap.recap_url
    };

    const push = (type: AdminWorkflowType, label: string, severity: AdminDataIssue["severity"], details: string, extra = "") => {
      const key = issueKey(type, recap.id, extra);
      issues.push({
        ...base,
        key,
        type,
        label,
        severity,
        details,
        actionItem: activeItemsByKey.get(key) ?? null
      });
    };

    if (!recap.match_id) push("unmatched_recap", "Unmatched recap", "medium", "Recap chưa liên kết match_id.");
    if (!recap.mentee_person_id || !mentee) push("missing_mentee", "Missing mentee", "high", "Recap thiếu mentee hoặc mentee_person_id không tồn tại.");
    if (!recap.mentor_person_id || !mentor) push("missing_mentor", "Missing mentor", "high", "Recap thiếu mentor hoặc mentor_person_id không tồn tại.");
    if (!validateDate(String(recap.meeting_date ?? "").slice(0, 10))) {
      push("invalid_date", "Invalid date", "high", "meeting_date không hợp lệ.");
    } else if (recap.meeting_month && String(recap.meeting_date).slice(0, 7) !== recap.meeting_month) {
      push("invalid_date", "Invalid date", "medium", "meeting_month không khớp meeting_date.", "month_mismatch");
    }

    const duplicateKey = [
      recap.season_id ?? seasonCode,
      recap.match_id ?? "",
      recap.mentor_person_id ?? "",
      recap.mentee_person_id ?? "",
      recap.meeting_date ?? "",
      recap.recap_url ?? ""
    ].join("|");
    duplicateBuckets.set(duplicateKey, [...(duplicateBuckets.get(duplicateKey) ?? []), recap]);
  }

  for (const rows of Array.from(duplicateBuckets.values())) {
    if (rows.length < 2) continue;
    for (const recap of rows) {
      const key = issueKey("duplicate_recap", recap.id);
      if (issues.some((issue) => issue.key === key)) continue;
      const seasonCode = seasonCodeFor(seasonsById, recap.season_id);
      const mentee = recap.mentee_person_id ? peopleById.get(recap.mentee_person_id) : undefined;
      const mentor = recap.mentor_person_id ? peopleById.get(recap.mentor_person_id) : undefined;
      issues.push({
        key,
        type: "duplicate_recap",
        label: "Duplicate recap",
        severity: "medium",
        recap_id: recap.id,
        target_person_id: recap.mentee_person_id ?? recap.mentor_person_id ?? null,
        season_code: seasonCode,
        meeting_date: recap.meeting_date,
        mentee_name: mentee?.full_name ?? mentee?.email_primary ?? null,
        mentor_name: mentor?.full_name ?? mentor?.email_primary ?? null,
        recap_url: recap.recap_url,
        details: "Có nhiều recap trùng season/match/người/ngày/link.",
        actionItem: activeItemsByKey.get(key) ?? null
      });
    }
  }

  // Cùng mức và cùng loại thì buổi gặp mới nhất trước; trang chỉ hiện 30 dòng đầu.
  return issues.sort(
    (a, b) =>
      a.severity.localeCompare(b.severity) ||
      a.type.localeCompare(b.type) ||
      compareNewest(a.meeting_date, b.meeting_date) ||
      a.key.localeCompare(b.key)
  );
}

export async function getAdminCorrectionData(): Promise<AdminCorrectionData> {
  const { client, error } = clientResult();
  if (!client) return { ok: false, error, issues: [], followups: [], actionItems: [], recaps: [], people: [], seasons: [] };
  const scope = await getScopeFilter(await getAdminScopeContext());

  const [recaps, people, seasons, actionItems] = await Promise.all([
    selectAll<MentoringRecap>(client, "mentoring_recaps", "id,season_id,match_id,mentor_person_id,mentee_person_id,meeting_date,meeting_month,recap_url,recap_source,recap_note,meeting_type,captured_by,issue_flag,status,admin_notes"),
    selectAll<Person>(client, "people", "id,full_name,email_primary,phone_primary"),
    selectAll<Season>(client, "seasons", "id,code,name"),
    selectAll<AdminActionItem>(client, "action_items", "id,type,target_person_id,season_code,status,owner_email,created_at,updated_at,notes,metadata")
  ]);
  const allowedSeasonIds = scope?.allowedSeasonIds;
  const scopedSeasons = allowedSeasonIds ? seasons.data.filter((season) => allowedSeasonIds.includes(season.id)) : seasons.data;
  const scopedSeasonCodes = new Set(scopedSeasons.map((season) => season.code).filter(Boolean));
  const scopedRecaps = allowedSeasonIds ? recaps.data.filter((recap) => recap.season_id && allowedSeasonIds.includes(recap.season_id)) : recaps.data;
  const scopedPersonIds = new Set(scopedRecaps.flatMap((recap) => [recap.mentor_person_id, recap.mentee_person_id]).filter(Boolean) as string[]);
  const scopedPeople = allowedSeasonIds ? people.data.filter((person) => scopedPersonIds.has(person.id)) : people.data;
  // Mới cập nhật trước: "Lịch sử việc cần xử lý" cắt 20 dòng đầu và hướng dẫn
  // hứa "20 việc mới nhất" — đọc phân trang không có thứ tự thì 20 dòng đó là
  // 20 dòng bất kỳ. Tab "Hỗ trợ follow-up" lọc từ cùng danh sách này.
  const scopedActionItems = newestFirst(
    allowedSeasonIds
      ? actionItems.data.filter((item) => item.season_code && scopedSeasonCodes.has(item.season_code))
      : actionItems.data,
    (item) => item.updated_at,
    (item) => item.created_at
  );

  const errors = [recaps.error, people.error, seasons.error, actionItems.error].filter(Boolean);
  const issues = buildIssues({
    recaps: scopedRecaps,
    people: scopedPeople,
    seasons: scopedSeasons,
    actionItems: scopedActionItems
  });

  return {
    ok: !errors.length,
    error: errors.join(" | ") || null,
    issues,
    followups: scopedActionItems.filter((item) => item.type === "followup_no_recap"),
    actionItems: scopedActionItems,
    recaps: scopedRecaps,
    people: scopedPeople,
    seasons: scopedSeasons
  };
}

export async function createActionItem(input: {
  type: unknown;
  targetPersonId?: unknown;
  seasonCode?: unknown;
  ownerEmail?: unknown;
  notes?: unknown;
  issueKey?: unknown;
}): Promise<MutationResult> {
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error };

  const type = validType(input.type);
  const notes = clean(input.notes);
  const seasonCode = clean(input.seasonCode) ?? DEFAULT_SEASON_CODE;
  const { data: seasonForScope, error: seasonScopeError } = await client
    .from("seasons")
    .select("id,code")
    .eq("code", seasonCode)
    .maybeSingle();
  if (seasonScopeError) {
    log("load season for action item scope failed", seasonScopeError);
    return { ok: false, message: SAFE_ERROR };
  }
  const seasonAccess = await requireOperationsForSeason((seasonForScope as JsonRecord | null)?.id as string | null);
  if (!seasonAccess.ok) return { ok: false, message: seasonAccess.message };
  const payload = {
    type,
    action_type: type,
    title: type.replaceAll("_", " "),
    target_person_id: clean(input.targetPersonId),
    season_code: seasonCode,
    status: "open",
    owner_email: clean(input.ownerEmail),
    notes,
    entity_type: "person",
    entity_id: clean(input.targetPersonId),
    source: "admin_phase2d",
    metadata: {
      issue_key: clean(input.issueKey),
      created_by: access.admin?.email ?? null
    }
  };

  const { data, error: insertError } = await client.from("action_items").insert(payload).select("id").maybeSingle();
  if (insertError) {
    log("create action item failed", insertError);
    return { ok: false, message: `${SAFE_ERROR} (${insertError.message})` };
  }
  await writeAdminAudit(client, { actionType: "create_action_item", afterData: { id: data?.id, ...payload } });
  return { ok: true, message: "Đã tạo action item." };
}

export async function updateActionItem(input: {
  id: unknown;
  status?: unknown;
  ownerEmail?: unknown;
  noteToAppend?: unknown;
}): Promise<MutationResult> {
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error };
  const id = clean(input.id);
  if (!id) return { ok: false, message: "Thiếu action item id." };

  const { data: before, error: beforeError } = await client.from("action_items").select("*").eq("id", id).maybeSingle();
  if (beforeError) {
    log("load action item failed", beforeError);
    return { ok: false, message: `${SAFE_ERROR} (${beforeError.message})` };
  }
  if (!before) return { ok: false, message: "Không tìm thấy action item." };

  const { data: seasonForScope, error: seasonScopeError } = await client
    .from("seasons")
    .select("id,code")
    .eq("code", clean(before.season_code) ?? DEFAULT_SEASON_CODE)
    .maybeSingle();
  if (seasonScopeError) {
    log("load season for action item update scope failed", seasonScopeError);
    return { ok: false, message: SAFE_ERROR };
  }
  const seasonAccess = await requireOperationsForSeason((seasonForScope as JsonRecord | null)?.id as string | null);
  if (!seasonAccess.ok) return { ok: false, message: seasonAccess.message };

  const appendedNote = clean(input.noteToAppend);
  const existingNotes = clean(before.notes);
  const updates: JsonRecord = {};
  if (Object.prototype.hasOwnProperty.call(input, "status")) updates.status = validStatus(input.status);
  if (Object.prototype.hasOwnProperty.call(input, "ownerEmail")) updates.owner_email = clean(input.ownerEmail);
  if (appendedNote) {
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    const author = access.admin?.email ?? "admin";
    updates.notes = [existingNotes, `[${stamp}] ${author}: ${appendedNote}`].filter(Boolean).join("\n");
  }
  if (!Object.keys(updates).length) return { ok: true, message: "Không có thay đổi mới." };

  const { data: after, error: updateError } = await client.from("action_items").update(updates).eq("id", id).select("*").maybeSingle();
  if (updateError) {
    log("update action item failed", updateError);
    return { ok: false, message: `${SAFE_ERROR} (${updateError.message})` };
  }
  await writeAdminAudit(client, { actionType: "update_action_item", beforeData: before, afterData: after });
  return { ok: true, message: "Đã cập nhật action item." };
}

/**
 * Recap còn được tính khi so trùng: mọi trạng thái trừ "deleted" (VAM00067). Bài đã xoá mềm vẫn nằm trong
 * bảng nhưng không chặn bài mới. Lọc ở đây chứ không dùng .neq("status","deleted"): SQL bỏ luôn dòng status null.
 */
function countsAsExistingRecap(row: JsonRecord) {
  return row.status !== "deleted";
}

export async function addManualRecap(input: JsonRecord): Promise<MutationResult> {
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error };

  const meetingDate = clean(input.meeting_date);
  if (!validateDate(meetingDate)) return { ok: false, message: "meeting_date phải đúng định dạng YYYY-MM-DD." };
  const seasonCode = clean(input.season_code) ?? DEFAULT_SEASON_CODE;
  const { data: season } = await client.from("seasons").select("id,code").eq("code", seasonCode).maybeSingle();
  const seasonAccess = await requireOperationsForSeason((season as JsonRecord | null)?.id as string | null);
  if (!seasonAccess.ok) return { ok: false, message: seasonAccess.message };
  const matchId = clean(input.match_id);
  const mentorId = clean(input.mentor_person_id);
  const menteeId = clean(input.mentee_person_id);

  if (!matchId && !mentorId && !menteeId) {
    return { ok: false, message: "Phải chọn ít nhất Mentor, Mentee hoặc Match." };
  }

  if (matchId && meetingDate) {
    const { data: existing } = await client.from("mentoring_recaps")
      .select("id,status")
      .eq("match_id", matchId)
      .eq("meeting_date", meetingDate);

    if (((existing ?? []) as JsonRecord[]).some(countsAsExistingRecap)) {
      return { ok: false, message: `Hệ thống đã có recap cho match này vào ngày ${meetingDate}.` };
    }
  }

  let meetingType;
  try {
    meetingType = normalizeMeetingType(input.meeting_type);
  } catch (e) {
    return { ok: false, message: "Loại buổi mentoring không hợp lệ. Vui lòng chọn lại." };
  }

  const payload = {
    season_id: season?.id ?? null,
    match_id: matchId,
    mentor_person_id: mentorId,
    mentee_person_id: menteeId,
    meeting_date: meetingDate,
    meeting_month: meetingDate!.slice(0, 7),
    recap_url: clean(input.recap_url) ?? "manual://missing-recap-url",
    recap_source: "admin_input",
    recap_note: clean(input.recap_note),
    meeting_type: meetingType,
    captured_by: access.admin?.email ?? "admin",
    issue_flag: String(input.issue_flag ?? "false") === "true",
    status: validRecapStatus(input.status),
    admin_notes: clean(input.admin_notes)
  };

  const { data, error: insertError } = await client.from("mentoring_recaps").insert(payload).select("*").maybeSingle();
  if (insertError) {
    log("add manual recap failed", insertError);
    return { ok: false, message: `${SAFE_ERROR} (${insertError.message})` };
  }
  await writeActivityAudit(client, {
    targetId: data.id,
    correctionType: "manual_review",
    fieldName: "insert",
    newValue: JSON.stringify(payload),
    reason: "Manual recap added from Admin Correction Workflow"
  });
  await writeAdminAudit(client, { actionType: "add_manual_recap", afterData: data });
  return { ok: true, message: "Đã thêm recap manual." };
}

export async function editRecap(input: JsonRecord): Promise<MutationResult> {
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error };
  const id = clean(input.id);
  if (!id) return { ok: false, message: "Thiếu recap id." };

  const { data: before, error: beforeError } = await client.from("mentoring_recaps").select("*").eq("id", id).maybeSingle();
  if (beforeError) {
    log("load recap failed", beforeError);
    return { ok: false, message: `${SAFE_ERROR} (${beforeError.message})` };
  }
  if (!before) return { ok: false, message: "Không tìm thấy recap." };

  const meetingDate = clean(input.meeting_date);
  if (meetingDate && !validateDate(meetingDate)) return { ok: false, message: "meeting_date phải đúng định dạng YYYY-MM-DD." };

  const seasonAccess = await requireOperationsForSeason(clean(before.season_id));
  if (!seasonAccess.ok) return { ok: false, message: seasonAccess.message };

  let meetingType;
  try {
    meetingType = input.meeting_type ? normalizeMeetingType(input.meeting_type) : undefined;
  } catch (e) {
    return { ok: false, message: "Loại buổi mentoring không hợp lệ. Vui lòng chọn lại." };
  }

  const updates: JsonRecord = {
    match_id: clean(input.match_id),
    mentor_person_id: clean(input.mentor_person_id),
    mentee_person_id: clean(input.mentee_person_id),
    recap_url: clean(input.recap_url) ?? "manual://missing-recap-url",
    recap_note: clean(input.recap_note),
    meeting_type: meetingType,
    status: validRecapStatus(input.status),
    issue_flag: String(input.issue_flag ?? "false") === "true",
    admin_notes: clean(input.admin_notes)
  };
  if (meetingDate) {
    updates.meeting_date = meetingDate;
    updates.meeting_month = meetingDate.slice(0, 7);
  }

  const { data: after, error: updateError } = await client.from("mentoring_recaps").update(updates).eq("id", id).select("*").maybeSingle();
  if (updateError) {
    log("edit recap failed", updateError);
    return { ok: false, message: `${SAFE_ERROR} (${updateError.message})` };
  }

  await writeActivityAudit(client, {
    targetId: id,
    correctionType: "update_field",
    fieldName: "recap_record",
    oldValue: JSON.stringify(before),
    newValue: JSON.stringify(after),
    reason: clean(input.reason) ?? "Manual recap edit from Admin Correction Workflow"
  });
  await writeAdminAudit(client, { actionType: "edit_recap", beforeData: before, afterData: after });
  return { ok: true, message: "Đã cập nhật recap." };
}

export async function softDeleteRecap(input: { id: unknown; reason?: unknown }): Promise<MutationResult> {
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error };
  const id = clean(input.id);
  if (!id) return { ok: false, message: "Thiếu recap id." };

  const { data: before, error: beforeError } = await client.from("mentoring_recaps").select("*").eq("id", id).maybeSingle();
  if (beforeError || !before) {
    if (beforeError) log("load recap for delete failed", beforeError);
    return { ok: false, message: beforeError ? `${SAFE_ERROR} (${beforeError.message})` : "Không tìm thấy recap." };
  }

  const seasonAccess = await requireOperationsForSeason(clean(before.season_id));
  if (!seasonAccess.ok) return { ok: false, message: seasonAccess.message };

  const nextNotes = [clean(before.admin_notes), `Soft deleted by ${access.admin?.email ?? "admin"}: ${clean(input.reason) ?? "No reason provided"}`].filter(Boolean).join("\n");
  const { data: after, error: updateError } = await client
    .from("mentoring_recaps")
    .update({ status: "deleted", issue_flag: true, admin_notes: nextNotes })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (updateError) {
    log("soft delete recap failed", updateError);
    return { ok: false, message: `${SAFE_ERROR} (${updateError.message})` };
  }

  await writeActivityAudit(client, {
    targetId: id,
    correctionType: "status_change",
    fieldName: "status",
    oldValue: before.status,
    newValue: "deleted",
    reason: clean(input.reason) ?? "Soft delete recap"
  });
  await writeAdminAudit(client, { actionType: "soft_delete_recap", beforeData: before, afterData: after });
  return { ok: true, message: "Đã soft delete recap." };
}

// ---------------------------------------------------------------------------
// VAM00048 — xoá mềm recap hàng loạt
// ---------------------------------------------------------------------------

export type BulkDeleteResult = { ok: boolean; message: string; summary?: BulkDeleteSummary };

export async function bulkSoftDeleteRecaps(input: { items: unknown; reason?: unknown }): Promise<BulkDeleteResult> {
  const admin = await getCurrentAdminUser();
  if (!canBulkDeleteRecap(admin?.role)) return { ok: false, message: "Chỉ admin mới được xoá recap hàng loạt." };
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const parsed = parseConfirmedRecaps(input.items);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error };

  // Đọc lại ngay trước khi xoá: dòng đã mất, đã xoá hoặc vừa bị sửa thì không đụng.
  const ids = parsed.items.map((item) => item.id);
  const { data: rows, error: readError } = await client
    .from("mentoring_recaps")
    .select("id,season_id,status,updated_at,admin_notes,issue_flag")
    .in("id", ids);
  if (readError) {
    log("bulk delete: load recaps failed", readError);
    return { ok: false, message: `Không đọc lại được recap đã chọn nên chưa xoá dòng nào. (${readError.message})` };
  }
  const beforeById = new Map((rows ?? []).map((row: JsonRecord) => [String(row.id), row]));
  const check = checkBeforeDelete(
    parsed.items,
    (rows ?? []).map((row: JsonRecord) => ({ id: String(row.id), status: clean(row.status), updatedAt: clean(row.updated_at), seasonId: clean(row.season_id) }))
  );

  // Quyền theo mùa: thiếu quyền ở bất kỳ mùa nào là dừng cả lượt, không xoá nửa chừng.
  for (const seasonId of Array.from(new Set(check.ready.map((row) => row.seasonId)))) {
    const seasonAccess = await requireOperationsForSeason(seasonId);
    if (!seasonAccess.ok) return { ok: false, message: `${seasonAccess.message} Chưa xoá dòng nào.` };
  }

  const reason = clean(input.reason) ?? "Xoá hàng loạt ở trang Tất cả recap";
  const actor = access.admin?.email ?? "admin";
  let deleted = 0;
  let failed = 0;
  let skipped = check.missing.length + check.alreadyDeleted.length + check.changed.length;
  const deletedIds: string[] = [];
  for (const row of check.ready) {
    const before = beforeById.get(row.id) as JsonRecord;
    const nextNotes = [clean(before.admin_notes), `Soft deleted (bulk) by ${actor}: ${reason}`].filter(Boolean).join("\n");
    // Điều kiện updated_at chặn trường hợp ai đó sửa dòng giữa lúc đọc lại và lúc ghi.
    let query = client.from("mentoring_recaps").update({ status: "deleted", issue_flag: true, admin_notes: nextNotes }).eq("id", row.id).neq("status", "deleted");
    query = row.updatedAt ? query.eq("updated_at", row.updatedAt) : query.is("updated_at", null);
    const { data: after, error: updateError } = await query.select("id");
    if (updateError) {
      log("bulk soft delete recap failed", updateError);
      failed += 1;
      continue;
    }
    if (!after?.length) {
      skipped += 1;
      continue;
    }
    deleted += 1;
    deletedIds.push(row.id);
    await writeActivityAudit(client, {
      targetId: row.id,
      correctionType: "status_change",
      fieldName: "status",
      oldValue: before.status,
      newValue: "deleted",
      reason: `Xoá hàng loạt: ${reason}`
    });
  }

  const summary: BulkDeleteSummary = { requested: parsed.items.length, deleted, failed, skipped };
  await writeAdminAudit(client, {
    actionType: "soft_delete_recap",
    beforeData: check.ready.map((row) => ({ id: row.id, status: (beforeById.get(row.id) as JsonRecord)?.status, updated_at: row.updatedAt })),
    afterData: { deleted_ids: deletedIds },
    details: { bulk: true, ...summary, reason, missing: check.missing, already_deleted: check.alreadyDeleted, changed: check.changed }
  });
  return { ok: deleted === summary.requested, message: bulkDeleteMessage(summary), summary };
}

// ---------------------------------------------------------------------------
// VAM00042 — upload recap hàng loạt bằng Excel
// ---------------------------------------------------------------------------

export type RecapUploadOutcome =
  | { ok: false; message: string }
  | { ok: true; seasonCode: string; preview: RecapUploadPreview; fingerprint: string };

export type RecapUploadCommit =
  | { ok: false; message: string; preview?: RecapUploadPreview; fingerprint?: string }
  | { ok: true; message: string; inserted: number; skipped: number; invalid: number };

const RECAP_COLUMNS_MISSING =
  "Database chưa có cột posted_date / post_content của mentoring_recaps (migration VAM00042 chưa chạy). Chưa ghi dòng nào — báo kỹ thuật dán migration rồi thử lại.";

/** Đọc mọi dòng khớp một bộ lọc, theo trang 1000, thứ tự cố định theo id (đọc trang không thứ tự là lặp/sót dòng). */
async function selectPaged(client: any, table: string, columns: string, apply: (query: any) => any): Promise<{ data: JsonRecord[]; error: string | null }> {
  const out: JsonRecord[] = [];
  const step = 1000;
  for (let from = 0; ; from += step) {
    const { data, error } = await apply(client.from(table).select(columns)).order("id", { ascending: true }).range(from, from + step - 1);
    if (error) {
      log(`${table} select failed`, error);
      return { data: out, error: error.message as string };
    }
    out.push(...((data ?? []) as JsonRecord[]));
    if (!data || data.length < step) break;
  }
  return { data: out, error: null };
}

function chunks<T>(items: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function loadRecapUploadContext(client: any, seasonId: string, rows: RecapUploadRow[]): Promise<{ context: RecapUploadContext | null; error: string | null }> {
  const matches = await selectPaged(client, "matches", "id,mentor_person_id,mentee_person_id,status", (q) => q.eq("season_id", seasonId));
  if (matches.error) return { context: null, error: matches.error };
  const recaps = await selectPaged(client, "mentoring_recaps", "id,match_id,mentor_person_id,mentee_person_id,meeting_date,posted_date,recap_url,status", (q) => q.eq("season_id", seasonId));
  if (recaps.error) return { context: null, error: recaps.error };

  const codes = Array.from(new Set(rows.flatMap((row) => {
    const code = row.menteeCode.trim();
    return code ? [code, code.toUpperCase()] : [];
  })));
  const personIds = new Set<string>();
  for (const match of matches.data) {
    if (match.mentor_person_id) personIds.add(String(match.mentor_person_id));
    if (match.mentee_person_id) personIds.add(String(match.mentee_person_id));
  }
  const people: JsonRecord[] = [];
  const legacy: JsonRecord[] = [];
  for (const part of chunks(codes)) {
    const byCode = await client.from("people").select("id,full_name,member_code").in("member_code", part);
    if (byCode.error) return { context: null, error: byCode.error.message };
    people.push(...(byCode.data ?? []));
    const byLegacy = await client.from("mentee_profiles").select("person_id,mentee_code").in("mentee_code", part);
    if (byLegacy.error) return { context: null, error: byLegacy.error.message };
    legacy.push(...(byLegacy.data ?? []));
  }
  for (const part of chunks(Array.from(personIds))) {
    const byId = await client.from("people").select("id,full_name,member_code").in("id", part);
    if (byId.error) return { context: null, error: byId.error.message };
    people.push(...(byId.data ?? []));
  }
  const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
  return {
    error: null,
    context: {
      matches: matches.data.map((m) => ({ id: String(m.id), mentorPersonId: text(m.mentor_person_id), menteePersonId: text(m.mentee_person_id), status: text(m.status) })),
      people: Array.from(new Map(people.map((p) => [String(p.id), { id: String(p.id), fullName: text(p.full_name), memberCode: text(p.member_code) }])).values()),
      legacyMenteeCodes: legacy.filter((l) => l.person_id && l.mentee_code).map((l) => ({ code: String(l.mentee_code), personId: String(l.person_id) })),
      existingRecaps: recaps.data.filter(countsAsExistingRecap).map((r) => ({
        id: String(r.id),
        matchId: text(r.match_id),
        mentorPersonId: text(r.mentor_person_id),
        menteePersonId: text(r.mentee_person_id),
        meetingDate: text(r.meeting_date)?.slice(0, 10) ?? null,
        postedDate: text(r.posted_date)?.slice(0, 10) ?? null,
        recapUrl: text(r.recap_url)
      }))
    }
  };
}

/**
 * Id của dòng suy từ mã phiên xem trước + số dòng: hai lần xác nhận chạy SONG SONG cùng qua được phép kiểm trùng,
 * nhưng khoá chính chặn lần thứ hai. Xem trước lại thì có mã mới, nên người dùng vẫn chủ động giữ bài trùng được.
 */
function recapUploadId(token: string, excelRow: number) {
  const hex = createHash("sha256").update(`${token}:${excelRow}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Xem trước file recap: quyền như nhập từng bài (workflow admin + operations của ĐÚNG mùa chọn),
 * fail-closed. Không ghi gì. Cột mới chưa có → báo lỗi ngay ở bước này, trước khi người dùng chọn.
 */
async function evaluateUploadedRecaps(seasonCodeInput: unknown, table: string): Promise<
  | { ok: false; message: string }
  | { ok: true; client: any; admin: Awaited<ReturnType<typeof getCurrentAdminUser>>; season: { id: string; code: string }; preview: RecapUploadPreview; fingerprint: string }
> {
  const access = await requireWorkflowAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const { client, error } = clientResult();
  if (!client) return { ok: false, message: error ?? SAFE_ERROR };
  const seasonCode = clean(seasonCodeInput);
  if (!seasonCode) return { ok: false, message: "Chọn mùa trước khi tải file." };
  const { data: season, error: seasonError } = await client.from("seasons").select("id,code").eq("code", seasonCode).maybeSingle();
  if (seasonError) return { ok: false, message: `${SAFE_ERROR} (${seasonError.message})` };
  if (!season?.id) return { ok: false, message: `Không tìm thấy mùa ${seasonCode}.` };
  const seasonAccess = await requireOperationsForSeason(season.id as string);
  if (!seasonAccess.ok) return { ok: false, message: seasonAccess.message };

  const columns = await client.from("mentoring_recaps").select("id,posted_date,post_content").limit(1);
  if (columns.error) {
    log("recap upload column check failed", columns.error);
    return { ok: false, message: RECAP_COLUMNS_MISSING };
  }

  const parsed = parseRecapUploadTable(table);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  if (!parsed.rows.length) return { ok: false, message: "File không có dòng recap nào dưới dòng tiêu đề." };
  const loaded = await loadRecapUploadContext(client, season.id as string, parsed.rows);
  if (!loaded.context) return { ok: false, message: `${SAFE_ERROR} (${loaded.error})` };
  return {
    ok: true,
    client,
    admin: access.admin,
    season: { id: String(season.id), code: String(season.code ?? seasonCode) },
    preview: evaluateRecapUpload(parsed.rows, loaded.context),
    fingerprint: recapTableFingerprint(`${season.id}\n${table}`)
  };
}

export async function previewRecapUpload(seasonCode: unknown, table: string): Promise<RecapUploadOutcome> {
  const result = await evaluateUploadedRecaps(seasonCode, table);
  if (!result.ok) return result;
  return { ok: true, seasonCode: result.season.code, preview: result.preview, fingerprint: result.fingerprint };
}

/**
 * Ghi các dòng đã xác nhận. Máy chủ đọc lại file, tính lại toàn bộ bản xem trước rồi mới chọn dòng
 * (selectRowsToInsert); trình duyệt chỉ gửi số dòng muốn giữ. Một lệnh insert cho cả lô: hoặc ghi
 * hết, hoặc không dòng nào.
 */
export async function commitRecapUpload(input: { seasonCode: unknown; table: string; fingerprint: unknown; previewToken: unknown; keep: KeepDecision[]; fileName: string }): Promise<RecapUploadCommit> {
  const result = await evaluateUploadedRecaps(input.seasonCode, input.table);
  if (!result.ok) return result;
  if (String(input.fingerprint ?? "") !== result.fingerprint) {
    return {
      ok: false,
      message: "File đã đổi so với lúc xem trước. Xem lại bản xem trước bên dưới rồi bấm xác nhận lần nữa.",
      preview: result.preview,
      fingerprint: result.fingerprint
    };
  }
  const token = String(input.previewToken ?? "");
  if (!/^[0-9a-f-]{36}$/.test(token)) return { ok: false, message: "Thiếu mã phiên xem trước. Bấm Xem trước lại." };
  const { insert, skipped } = selectRowsToInsert(result.preview, input.keep);
  const invalid = result.preview.invalidCount;
  if (!insert.length) {
    return { ok: true, message: `Không có dòng nào để ghi (${skipped.length} dòng nghi trùng đã bỏ, ${invalid} dòng lỗi).`, inserted: 0, skipped: skipped.length, invalid };
  }

  const capturedBy = result.admin?.email ?? "admin";
  const payload = insert.map((row) => {
    const record = row.record!;
    const notes = [`Tải lên từ file ${input.fileName}, dòng ${row.excelRow}.`, ...row.warnings];
    return {
      id: recapUploadId(token, row.excelRow),
      season_id: result.season.id,
      match_id: record.matchId,
      mentor_person_id: record.mentorPersonId,
      mentee_person_id: record.menteePersonId,
      // File không có ngày gặp: ngày gặp = ngày đăng (quyết định VAM00042).
      meeting_date: record.postedDate,
      meeting_month: record.postedDate.slice(0, 7),
      posted_date: record.postedDate,
      post_content: record.content,
      recap_url: record.link,
      recap_source: "admin_input",
      recap_note: null,
      meeting_type: record.meetingType,
      captured_by: capturedBy,
      issue_flag: false,
      status: record.status,
      admin_notes: notes.join("\n")
    };
  });

  const { data, error: insertError } = await result.client.from("mentoring_recaps").insert(payload).select("id");
  if (insertError) {
    log("recap upload insert failed", insertError);
    if (insertError.code === "23505") return { ok: false, message: "Bản xem trước này đã được ghi rồi. Lần bấm này không ghi thêm dòng nào." };
    if (/posted_date|post_content/.test(String(insertError.message ?? ""))) return { ok: false, message: RECAP_COLUMNS_MISSING };
    return { ok: false, message: `${SAFE_ERROR} (${insertError.message}). Chưa ghi dòng nào.` };
  }
  const ids = ((data ?? []) as JsonRecord[]).map((row) => String(row.id));
  const correctedBy = result.admin?.full_name ? `${result.admin.full_name} <${result.admin.email}>` : capturedBy;
  const { error: logError } = await result.client.from("activity_correction_log").insert(
    ids.map((id, index) => ({
      target_table: "mentoring_recaps",
      target_id: id,
      correction_type: "manual_review",
      field_name: "insert",
      old_value: null,
      new_value: JSON.stringify(payload[index] ?? null),
      reason: `Recap tải lên hàng loạt từ file ${input.fileName}`,
      corrected_by: correctedBy
    }))
  );
  if (logError) log("activity_correction_log bulk insert failed", logError);
  await writeAdminAudit(result.client, {
    actionType: "add_manual_recap",
    afterData: { recap_ids: ids },
    details: { bulk_upload: true, file: input.fileName, season: result.season.code, inserted: ids.length, skipped: skipped.length, invalid }
  });
  return {
    ok: true,
    message: `Đã ghi ${ids.length} recap. Bỏ ${skipped.length} dòng nghi trùng, loại ${invalid} dòng lỗi.`,
    inserted: ids.length,
    skipped: skipped.length,
    invalid
  };
}
