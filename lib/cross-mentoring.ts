import "server-only";

/**
 * Cross Mentoring (VAM00061 giai đoạn 3) — đọc bảng và gọi RPC cho màn hình vận hành.
 *
 * Bảng cross_* không có policy RLS nào, chỉ service role đọc được, nên MỌI hàm ở đây tự kiểm vai trò và phạm vi vận hành
 * mùa trước khi đọc. Luật ghi nằm ở các hàm vam_cross_* (kiểm lại người thao tác lần nữa); file này không ghi thẳng bảng.
 */
import { cache } from "react";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import type { CrossActionResult, CrossAnswer, CrossRead, CrossSaveInput } from "@/lib/cross-mentoring-action-types";
import { crossRoleOf, resolveCrossMap } from "@/lib/cross-form-core";
import { crossProfileState, crossRegistrationState, parseCrossRpcError, type CrossGroupStatus } from "@/lib/cross-mentoring-core";
import {
  crossLogEntry,
  uniqueOptions,
  type CrossBoard,
  type CrossFormRow,
  type CrossGroupRow,
  type CrossLogEntry,
  type CrossMenteeRow,
  type CrossMentorRow
} from "@/lib/cross-mentoring-view-core";
import { answerText, formAvailability, storedFields, type CustomFormAnswerValue } from "@/lib/custom-form-core";
import { setCustomFormStatus } from "@/lib/custom-forms";
import { readAllPages, readAllPagesIn } from "@/lib/paged-read";
import { isUuid } from "@/lib/participant-invite-core";
import { canManageCrossFields, canManageCrossMentoring, canOverrideCrossQuota } from "@/lib/permissions";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

type Row = Record<string, any>;
type ServiceClient = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

export const CROSS_DENIED = "Bạn không có quyền quản lý Cross Mentoring của mùa này.";
export const CROSS_SAFE_ERROR = "Hệ thống đang bận, thử lại sau ít phút.";

function log(message: string, error: unknown) {
  console.error(`[cross-mentoring] ${message}`, (error as { message?: string })?.message ?? error);
}

const text = (value: unknown) => String(value ?? "").trim();
const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);

export type CrossAccess = { canOverrideQuota: boolean; canEditFields: boolean };
export type CrossOperator = CrossAccess & { client: ServiceClient; adminId: string };

/** null = không được phép (sai vai trò, tài khoản ngừng, ngoài phạm vi mùa, hoặc không đọc được phạm vi). */
export const crossOperatorFor = cache(async (seasonId: string): Promise<CrossOperator | null> => {
  const admin = await getCurrentAdminUser();
  if (!admin || admin.status !== "active" || !canManageCrossMentoring(admin.role) || !isUuid(seasonId)) return null;
  const context = await getAdminScopeContext();
  if (context.scopeError || !(await canOperateSeason(context, seasonId))) return null;
  const client = getSupabaseServiceRoleClient();
  if (!client) return null;
  return { client, adminId: String(admin.id), canOverrideQuota: canOverrideCrossQuota(admin.role), canEditFields: canManageCrossFields(admin.role) };
});

export async function getCrossAccess(seasonId: string): Promise<CrossAccess | null> {
  const op = await crossOperatorFor(seasonId);
  return op && { canOverrideQuota: op.canOverrideQuota, canEditFields: op.canEditFields };
}

// ── Đọc ─────────────────────────────────────────────────────────────────────

const MENTEE_COLUMNS =
  "id,person_id,had_profile,full_name,email,phone,year_of_study,mentee_code,primary_mentor_name,industry,position,topics,topic_other,problem,goal,level,talked_to_primary,meeting_format,submitted_at";
const MENTOR_COLUMNS =
  "id,person_id,had_profile,full_name,email,phone,company,job_title,years_experience,industries,industry_other,expertise,topics,max_groups_per_month,meeting_format,submitted_at";
const GROUP_COLUMNS =
  "id,code,field,status,mentor_registration_id,over_limit_reason,finalized_at,first_mail_at,sent_at,cancelled_at,cancel_reason,created_by,created_at";

function must<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data;
}

function slotOptions(forms: Row[], role: "mentee" | "mentor", slot: string): string[] {
  return uniqueOptions(
    ...forms
      .filter((f) => f.cross_role === role)
      .map((f) => {
        const fields = storedFields(f.fields);
        const id = resolveCrossMap(fields, role, f.cross_map)[slot];
        return fields.find((field) => field.id === id)?.options ?? [];
      })
  );
}

/** Cả màn hình của một mùa. Bộ lọc chạy trên trình duyệt nên đọc trọn mùa; nội dung từng câu trả lời chỉ đọc khi mở. */
export async function loadCrossBoard(seasonId: string, nowMs = Date.now()): Promise<CrossRead<CrossBoard>> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  const { client } = op;
  const bySeason = (table: "cross_groups" | "cross_mentee_registrations" | "cross_mentor_registrations", columns: string) =>
    readAllPages<Row>(table, columns, (c) => client.from(table).select(c).eq("season_id", seasonId));
  try {
    const [groupsRes, menteesRes, mentorsRes, matchesRes, usageRes, fieldsRes, formsRes] = await Promise.all([
      bySeason("cross_groups", GROUP_COLUMNS),
      bySeason("cross_mentee_registrations", MENTEE_COLUMNS),
      bySeason("cross_mentor_registrations", MENTOR_COLUMNS),
      readAllPages<Row>("matches", "id,mentee_person_id,mentor_person_id", (c) => client.from("matches").select(c).eq("season_id", seasonId).eq("status", "active")),
      client.rpc("vam_cross_mentor_usage", { p_season: seasonId }),
      client.rpc("vam_cross_fields", { p_season: seasonId }),
      client.from("custom_forms").select("id,title,status,opens_at,closes_at,fields,cross_role,cross_map").eq("cross_season_id", seasonId).limit(50)
    ]);
    const groupRows = must(groupsRes);
    const menteeRows = must(menteesRes);
    const mentorRows = must(mentorsRes);
    const forms = (must(formsRes) ?? []) as Row[];

    const [membersRes, creatorsRes] = await Promise.all([
      readAllPagesIn<Row>(client, "cross_group_members", "group_id", groupRows.map((g) => g.id), "id,group_id,registration_id,added_at,ended_at,end_kind"),
      readAllPagesIn<Row>(client, "admin_users", "id", groupRows.map((g) => g.created_by), "id,full_name,email")
    ]);
    const members = must(membersRes).sort((a, b) => String(a.added_at).localeCompare(String(b.added_at)) || String(a.id).localeCompare(String(b.id)));
    const creators = new Map(must(creatorsRes).map((u) => [String(u.id), text(u.full_name) || text(u.email)]));
    const groupById = new Map(groupRows.map((g) => [String(g.id), g]));
    const menteeById = new Map(menteeRows.map((m) => [String(m.id), m]));
    const mentorById = new Map(mentorRows.map((m) => [String(m.id), m]));

    // Đăng ký → nhóm đang giữ. Nhóm đã hủy mà không trả đăng ký về Chờ gom thì vẫn giữ.
    const holding = new Map<string, Row>();
    const memberIds = new Map<string, string[]>();
    for (const m of members) {
      const group = groupById.get(String(m.group_id));
      if (!group) continue;
      if (!m.ended_at) holding.set(String(m.registration_id), group);
      // Nhóm đã hủy, chỉ để xem: vẫn hiện những người có mặt lúc hủy.
      if (!m.ended_at || m.end_kind === "group_cancelled") memberIds.set(String(group.id), [...(memberIds.get(String(group.id)) ?? []), String(m.registration_id)]);
    }

    // Một người = một hồ sơ, hoặc một email khi chưa có hồ sơ; hai đăng ký nối nhau bằng cái nào cũng là một người.
    const groupsOf = new Map<string, Set<string>>();
    const identities = (m: Row) => [`email:${m.email}`, ...(m.person_id ? [`person:${m.person_id}`] : [])];
    for (const m of menteeRows) {
      const group = holding.get(String(m.id));
      if (!group || (group.status !== "finalized" && group.status !== "sent")) continue;
      for (const key of identities(m)) groupsOf.set(key, (groupsOf.get(key) ?? new Set()).add(String(group.id)));
    }

    const mentorIdsByPerson = new Map<string, string[]>();
    for (const r of mentorRows) {
      if (r.person_id) mentorIdsByPerson.set(String(r.person_id), [...(mentorIdsByPerson.get(String(r.person_id)) ?? []), String(r.id)]);
    }
    const primaryMentors = new Map<string, string[]>();
    for (const m of must(matchesRes)) {
      const ids = mentorIdsByPerson.get(String(m.mentor_person_id));
      if (ids) primaryMentors.set(String(m.mentee_person_id), [...(primaryMentors.get(String(m.mentee_person_id)) ?? []), ...ids]);
    }

    const usage = new Map(((must(usageRes) ?? []) as Row[]).map((u) => [String(u.mentor_registration_id), Number(u.used)]));

    const groups: CrossGroupRow[] = groupRows.map((g) => {
      const ids = memberIds.get(String(g.id)) ?? [];
      return {
        id: String(g.id),
        code: String(g.code),
        field: text(g.field),
        status: g.status as CrossGroupStatus,
        mailStarted: Boolean(g.first_mail_at),
        mentorId: g.mentor_registration_id ? String(g.mentor_registration_id) : null,
        mentorName: text(mentorById.get(String(g.mentor_registration_id))?.full_name),
        createdById: g.created_by ? String(g.created_by) : null,
        createdByName: creators.get(String(g.created_by)) ?? "",
        createdAt: String(g.created_at),
        finalizedAt: g.finalized_at ?? null,
        sentAt: g.sent_at ?? null,
        cancelledAt: g.cancelled_at ?? null,
        cancelReason: text(g.cancel_reason),
        overLimitReason: text(g.over_limit_reason),
        memberIds: ids,
        memberNames: ids.map((id) => text(menteeById.get(id)?.full_name))
      };
    });

    const mentees: CrossMenteeRow[] = menteeRows.map((m) => {
      const group = holding.get(String(m.id));
      const inGroups = new Set(identities(m).flatMap((key) => Array.from(groupsOf.get(key) ?? [])));
      return {
        id: String(m.id),
        personId: m.person_id ? String(m.person_id) : null,
        code: text(m.mentee_code),
        name: text(m.full_name),
        email: text(m.email),
        phone: text(m.phone),
        year: text(m.year_of_study),
        primaryMentorName: text(m.primary_mentor_name),
        industry: text(m.industry),
        position: text(m.position),
        topics: list(m.topics),
        topicOther: text(m.topic_other),
        problem: text(m.problem),
        goal: text(m.goal),
        level: text(m.level),
        talked: text(m.talked_to_primary),
        format: text(m.meeting_format),
        submittedAt: String(m.submitted_at),
        state: crossRegistrationState({ submittedAt: String(m.submitted_at), groupStatus: (group?.status ?? null) as CrossGroupStatus | null }, nowMs),
        profile: crossProfileState({ personId: m.person_id ?? null, hadProfile: m.had_profile === true }),
        groupId: group ? String(group.id) : null,
        groupCode: group ? String(group.code) : null,
        groupCount: inGroups.size,
        primaryMentorIds: m.person_id ? primaryMentors.get(String(m.person_id)) ?? [] : []
      };
    });

    const mentors: CrossMentorRow[] = mentorRows.map((r) => ({
      id: String(r.id),
      personId: r.person_id ? String(r.person_id) : null,
      name: text(r.full_name),
      email: text(r.email),
      phone: text(r.phone),
      company: text(r.company),
      jobTitle: text(r.job_title),
      years: text(r.years_experience),
      industries: list(r.industries),
      industryOther: text(r.industry_other),
      expertise: text(r.expertise),
      topics: text(r.topics),
      format: text(r.meeting_format),
      used: usage.get(String(r.id)) ?? 0,
      max: Number(r.max_groups_per_month),
      submittedAt: String(r.submitted_at),
      profile: crossProfileState({ personId: r.person_id ?? null, hadProfile: r.had_profile === true })
    }));

    const formRows: CrossFormRow[] = forms.flatMap((f) => {
      const role = crossRoleOf(f.cross_role);
      if (!role) return [];
      const status = f.status === "published" || f.status === "closed" ? f.status : "draft";
      return [{ id: String(f.id), role, title: text(f.title), status, availability: formAvailability({ status, opensAt: f.opens_at ?? null, closesAt: f.closes_at ?? null }, nowMs) }];
    });

    return {
      ok: true,
      data: {
        groups,
        mentees,
        mentors,
        forms: formRows.sort((a, b) => a.role.localeCompare(b.role) || a.title.localeCompare(b.title, "vi")),
        fields: list(must(fieldsRes)),
        options: {
          mentee: {
            industry: uniqueOptions(slotOptions(forms, "mentee", "industry"), mentees.map((m) => m.industry)),
            topics: uniqueOptions(slotOptions(forms, "mentee", "topics"), mentees.flatMap((m) => m.topics)),
            level: uniqueOptions(slotOptions(forms, "mentee", "level"), mentees.map((m) => m.level)),
            format: uniqueOptions(slotOptions(forms, "mentee", "meeting_format"), mentees.map((m) => m.format)),
            year: uniqueOptions(slotOptions(forms, "mentee", "year_of_study"), mentees.map((m) => m.year)),
            talked: uniqueOptions(slotOptions(forms, "mentee", "talked_to_primary"), mentees.map((m) => m.talked))
          },
          mentor: {
            industries: uniqueOptions(slotOptions(forms, "mentor", "industries"), mentors.flatMap((m) => m.industries)),
            format: uniqueOptions(slotOptions(forms, "mentor", "meeting_format"), mentors.map((m) => m.format))
          }
        }
      }
    };
  } catch (error) {
    log("load failed", error);
    return { ok: false, message: CROSS_SAFE_ERROR };
  }
}

/** Nguyên câu trả lời lúc gửi form của một đăng ký. */
export async function loadCrossAnswers(seasonId: string, kind: "mentee" | "mentor", id: string): Promise<CrossRead<CrossAnswer[]>> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!isUuid(id)) return { ok: false, message: "Không tìm thấy đăng ký." };
  const table = kind === "mentor" ? "cross_mentor_registrations" : "cross_mentee_registrations";
  const { data, error } = await op.client.from(table).select("answers").eq("id", id).eq("season_id", seasonId).maybeSingle();
  if (error) {
    log("answers failed", error);
    return { ok: false, message: CROSS_SAFE_ERROR };
  }
  if (!data) return { ok: false, message: "Không tìm thấy đăng ký." };
  const answers = (data as Row).answers;
  return {
    ok: true,
    data: (Array.isArray(answers) ? (answers as Row[]) : []).map((a) => ({ label: text(a.label), value: answerText(a.value as CustomFormAnswerValue) }))
  };
}

export async function loadCrossHistory(seasonId: string, groupId: string): Promise<CrossRead<CrossLogEntry[]>> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!isUuid(groupId)) return { ok: false, message: "Không tìm thấy nhóm." };
  const { data, error } = await op.client
    .from("cross_group_logs")
    .select("id,action,actor_name,note,before,after,created_at")
    .eq("group_id", groupId)
    .eq("season_id", seasonId)
    .order("id", { ascending: false })
    .limit(500);
  if (error) {
    log("history failed", error);
    return { ok: false, message: CROSS_SAFE_ERROR };
  }
  return { ok: true, data: ((data ?? []) as Row[]).map(crossLogEntry) };
}

// ── Ghi ─────────────────────────────────────────────────────────────────────

export function crossFailure(label: string, error: { message?: string | null }): CrossActionResult {
  const parsed = parseCrossRpcError(error);
  if (parsed.code === "UNKNOWN") log(label, error);
  return { ok: false, message: parsed.message, needsQuotaConfirm: parsed.needsQuotaConfirm };
}

const ids = (value: unknown): string[] | null => (Array.isArray(value) && value.length <= 200 && value.every(isUuid) ? value : null);

export async function saveCrossGroup(input: CrossSaveInput): Promise<CrossActionResult> {
  const op = await crossOperatorFor(input.seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  const add = ids(input.add);
  const remove = ids(input.remove);
  if (!add || !remove || (input.groupId !== null && !isUuid(input.groupId)) || (input.mentorId && !isUuid(input.mentorId))) {
    return { ok: false, message: "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang." };
  }
  const { data, error } = await op.client.rpc("vam_cross_save_group", {
    p_actor: op.adminId,
    p_season: input.seasonId,
    p_group: input.groupId,
    p_add: add,
    p_remove: remove,
    p_remove_reason: text(input.removeReason) || null,
    p_over_limit_reason: text(input.overLimitReason) || null,
    p_set_field: input.field !== undefined,
    p_field: text(input.field) || null,
    p_set_mentor: input.mentorId !== undefined,
    p_mentor: input.mentorId || null,
    p_confirm_over_quota: input.confirmOverQuota === true,
    p_finalize: input.finalize === true
  });
  if (error) return crossFailure("save failed", error);
  const code = text((data as Row | null)?.code);
  return { ok: true, message: input.finalize ? `Đã chốt nhóm ${code}.` : input.groupId ? `Đã lưu nhóm ${code}.` : `Đã tạo nhóm ${code}.` };
}

export async function deleteCrossGroup(seasonId: string, groupId: string): Promise<CrossActionResult> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!isUuid(groupId)) return { ok: false, message: "Không tìm thấy nhóm." };
  const { data, error } = await op.client.rpc("vam_cross_delete_group", { p_actor: op.adminId, p_group: groupId });
  if (error) return crossFailure("delete failed", error);
  return { ok: true, message: `Đã xóa nhóm ${text((data as Row | null)?.code)}. Các đăng ký đã về Chờ gom.` };
}

export async function cancelCrossGroup(seasonId: string, groupId: string, reason: string, release: boolean | null): Promise<CrossActionResult> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!isUuid(groupId)) return { ok: false, message: "Không tìm thấy nhóm." };
  const { data, error } = await op.client.rpc("vam_cross_cancel_group", {
    p_actor: op.adminId,
    p_group: groupId,
    p_reason: text(reason),
    p_release_registrations: typeof release === "boolean" ? release : null
  });
  if (error) return crossFailure("cancel failed", error);
  return { ok: true, message: `Đã hủy nhóm ${text((data as Row | null)?.code)}.` };
}

export async function saveCrossFields(seasonId: string, names: string[], expected: string[]): Promise<CrossActionResult> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!op.canEditFields) return { ok: false, message: "Chỉ Admin được sửa danh mục lĩnh vực." };
  if (![names, expected].every((l) => Array.isArray(l) && l.length <= 100 && l.every((n) => typeof n === "string"))) {
    return { ok: false, message: "Danh mục không hợp lệ (tối đa 100 lĩnh vực)." };
  }
  const { error } = await op.client.rpc("vam_cross_set_fields", { p_actor: op.adminId, p_season: seasonId, p_names: names, p_expected: expected });
  if (error) return crossFailure("fields failed", error);
  return { ok: true, message: "Đã lưu danh mục lĩnh vực." };
}

/** Công tắc Mở / Đóng: chỉ form đăng ký Cross của đúng mùa. Điều kiện mở form do setCustomFormStatus kiểm. */
export async function setCrossFormOpen(seasonId: string, formId: string, open: boolean): Promise<CrossActionResult> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!isUuid(formId)) return { ok: false, message: "Không tìm thấy form." };
  const { data, error } = await op.client.from("custom_forms").select("id").eq("id", formId).eq("cross_season_id", seasonId).maybeSingle();
  if (error) {
    log("form lookup failed", error);
    return { ok: false, message: CROSS_SAFE_ERROR };
  }
  if (!data) return { ok: false, message: "Form này không nhận đăng ký Cross Mentoring của mùa đang chọn." };
  return setCustomFormStatus(formId, open ? "published" : "closed");
}
