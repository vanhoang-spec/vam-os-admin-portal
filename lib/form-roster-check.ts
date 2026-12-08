import "server-only";

import { getCurrentAdminUser } from "@/lib/admin-auth";
import type { CustomFormDetail, FormsResult } from "@/lib/custom-forms";
import { listCustomFormResponses } from "@/lib/custom-forms";
import {
  checkFormAgainstRoster,
  normalizeMatchEmail,
  normalizeMatchPhone,
  submissionIdentity,
  REVIEW_DECISION_KINDS,
  type ReviewDecision,
  type ReviewDecisionKind,
  type RosterCheckResult,
  type RosterCheckRole,
  type RosterPerson
} from "@/lib/form-roster-check-core";
import { readAllPages, readAllPagesIn } from "@/lib/paged-read";
import { canManageCustomForms } from "@/lib/permissions";
import { canBrowseParticipants } from "@/lib/read-access";
import { getSeasonCohortRoleMap } from "@/lib/season-cohort";
import { resolveSeasonContext, SeasonAccessDeniedError } from "@/lib/season-context";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

/**
 * lib/form-roster-check.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Đọc dữ liệu cho trang /forms/[id]/doi-chieu: câu trả lời của form + danh sách mentee/mentor chính
 * thức của mùa (`lib/season-cohort.ts` — cùng nguồn với trang Mentee/Mentor).
 *
 * Một phép đọc hỏng thì trả lỗi, không trả danh sách thiếu: thiếu email trên đơn là báo "chưa nộp"
 * cho người đã nộp, và Support team nhắc nhầm người.
 */

const DENIED = "Bạn không có quyền xem danh sách thành viên của mùa này.";
const SAFE_ERROR = "Không đọc được đầy đủ dữ liệu để đối chiếu. Trang không hiện số liệu để tránh báo sai — vui lòng tải lại.";

export type FormRosterCheck = {
  form: CustomFormDetail;
  seasonCode: string;
  result: RosterCheckResult;
};

export function parseRosterRole(value: unknown): RosterCheckRole {
  return value === "mentor" ? "mentor" : "mentee";
}

export async function checkFormRoster(
  formId: string,
  input: { role: RosterCheckRole; season?: string | string[]; ignoreDecisions?: boolean }
): Promise<FormsResult<FormRosterCheck>> {
  const admin = await getCurrentAdminUser();
  if (!admin || !canBrowseParticipants(admin.role)) return { ok: false, message: DENIED };

  // Cổng của form (đang hoạt động, quyền vận hành form) nằm trong listCustomFormResponses.
  const responses = await listCustomFormResponses(formId);
  if (!responses.ok) return responses;
  const { form } = responses.data;

  let season: Awaited<ReturnType<typeof resolveSeasonContext>>;
  try {
    season = await resolveSeasonContext(input.season);
  } catch (error) {
    if (error instanceof SeasonAccessDeniedError) return { ok: false, message: DENIED };
    console.error("[form-roster-check] season", error instanceof Error ? error.message : error);
    return { ok: false, message: SAFE_ERROR };
  }

  const cohort = await getSeasonCohortRoleMap(season.selectedSeasonId);
  if (cohort.error) return { ok: false, message: SAFE_ERROR };
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false, message: SAFE_ERROR };

  const ids = Array.from(cohort.data.keys());
  const [people, apps] = await Promise.all([
    readAllPagesIn<{ id: string; full_name: string | null; email_primary: string | null; phone_primary: string | null }>(
      client,
      "people",
      "id",
      ids,
      "id, full_name, email_primary, phone_primary"
    ),
    readAllPagesIn<{ id: string; person_id: string | null; email_primary: string | null; phone_primary: string | null }>(
      client,
      "applications",
      "person_id",
      ids,
      "id, person_id, email_primary, phone_primary",
      (query) => query.eq("season_id", season.selectedSeasonId)
    )
  ]);
  if (people.error || apps.error) {
    console.error("[form-roster-check] read", people.error ?? apps.error);
    return { ok: false, message: SAFE_ERROR };
  }

  const appsByPerson = new Map<string, Array<{ email_primary: string | null; phone_primary: string | null }>>();
  for (const app of apps.data) {
    const key = String(app.person_id ?? "");
    appsByPerson.set(key, [...(appsByPerson.get(key) ?? []), app]);
  }
  const peopleById = new Map(people.data.map((p) => [String(p.id), p]));
  const roster: RosterPerson[] = ids.map((personId) => {
    const p = peopleById.get(personId);
    const extra = appsByPerson.get(personId) ?? [];
    const uniq = (values: string[]) => Array.from(new Set(values.filter(Boolean)));
    return {
      personId,
      name: String(p?.full_name ?? "").trim(),
      emails: uniq([normalizeMatchEmail(p?.email_primary), ...extra.map((a) => normalizeMatchEmail(a.email_primary))]),
      phones: uniq([normalizeMatchPhone(p?.phone_primary), ...extra.map((a) => normalizeMatchPhone(a.phone_primary))]),
      roles: cohort.data.get(personId) ?? []
    };
  });

  let decisions: ReviewDecision[] = [];
  if (!input.ignoreDecisions) {
    // Đọc hỏng thì báo lỗi, không bỏ qua: thiếu quyết định là dòng đã duyệt hiện lại thành "chưa nộp".
    const read = await readAllPages<{ response_id: string; decision: string; person_id: string | null; decided_at: string | null }>(
      "custom_form_roster_decisions",
      "id, response_id, decision, person_id, decided_at",
      (columns) => client.from("custom_form_roster_decisions").select(columns).eq("form_id", form.id).eq("role", input.role)
    );
    if (read.error) {
      console.error("[form-roster-check] decisions", read.error);
      return { ok: false, message: SAFE_ERROR };
    }
    decisions = read.data
      .filter((d) => (REVIEW_DECISION_KINDS as readonly string[]).includes(d.decision))
      .map((d) => ({
        responseId: String(d.response_id),
        kind: d.decision as ReviewDecisionKind,
        personId: d.person_id ? String(d.person_id) : null,
        decidedAt: String(d.decided_at ?? "")
      }));
  }

  const result = checkFormAgainstRoster({
    role: input.role,
    decisions,
    people: roster,
    submissions: responses.data.responses.map((r) => submissionIdentity(form.fields, r))
  });
  return { ok: true, data: { form, seasonCode: season.selectedSeasonCode, result } };
}

export type RosterDecisionInput = {
  role: RosterCheckRole;
  season?: string | string[];
  responseId: string;
  /** "bo" = bỏ duyệt (xoá quyết định). */
  kind: ReviewDecisionKind | "bo";
  personId?: string | null;
};

/**
 * Lưu / bỏ quyết định tay cho một dòng "Cần xem xét" (VAM00040 đợt 2). Mọi thứ gửi lên đều tự đặt
 * được, nên kiểm lại trên dữ liệu thật: tính lại đối chiếu KHÔNG kèm quyết định cũ, dòng phải đang
 * nằm ở "Cần xem xét" của đúng form + vai + mùa, và personId phải là một trong các ứng viên của dòng đó.
 * Không thế thì ai có quyền cũng gắn được một câu trả lời bất kỳ vào một người bất kỳ.
 */
export async function saveRosterDecision(formId: string, input: RosterDecisionInput): Promise<FormsResult<null>> {
  const admin = await getCurrentAdminUser();
  if (!admin || admin.status !== "active" || !canManageCustomForms(admin.role) || !canBrowseParticipants(admin.role)) {
    return { ok: false, message: DENIED };
  }
  const kind = input.kind;
  if (kind !== "bo" && !(REVIEW_DECISION_KINDS as readonly string[]).includes(kind)) return { ok: false, message: "Lựa chọn không hợp lệ." };
  const check = await checkFormRoster(formId, { role: input.role, season: input.season, ignoreDecisions: true });
  if (!check.ok) return check;
  const row = check.data.result.review.find((r) => r.submission.responseId === input.responseId);
  if (!row) return { ok: false, message: "Câu trả lời này không còn ở nhóm “Cần xem xét”. Tải lại trang để xem số mới." };
  const personId = kind === "nguoi" ? String(input.personId ?? "") : null;
  if (kind === "nguoi" && !row.candidates.some((c) => c.person.personId === personId)) {
    return { ok: false, message: "Người được chọn không phải ứng viên của dòng này." };
  }
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false, message: SAFE_ERROR };
  const formKey = check.data.form.id;
  const { error } =
    kind === "bo"
      ? await client.from("custom_form_roster_decisions").delete().eq("form_id", formKey).eq("response_id", input.responseId).eq("role", input.role)
      : await client.from("custom_form_roster_decisions").upsert(
          {
            form_id: formKey,
            response_id: input.responseId,
            role: input.role,
            decision: kind,
            person_id: personId,
            decided_by: String(admin.id),
            decided_at: new Date().toISOString()
          },
          { onConflict: "response_id,role" }
        );
  if (error) {
    console.error("[form-roster-check] save decision", error);
    return { ok: false, message: "Không lưu được quyết định. Vui lòng thử lại." };
  }
  return { ok: true, data: null };
}
