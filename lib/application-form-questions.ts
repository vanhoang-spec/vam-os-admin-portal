import "server-only";

import { getCurrentAdminUser } from "@/lib/admin-auth";
import { S12_BINDING } from "@/lib/application-form-controls";
import {
  canManageApplicationFormQuestions,
  planQuestionMove,
  type BuiltinWording,
  type FormQuestion,
  type FormQuestionRole,
  type QuestionDraft
} from "@/lib/application-form-questions-core";
import { readApplicationFormTextOverrides } from "@/lib/application-form-texts";
import { readActiveRows, readOptionRows, readWordingRows, rowToQuestion } from "@/lib/application-form-questions-read";
import type { StoredOption } from "@/lib/application-form-option-edits-core";
import { writeAdminAudit } from "@/lib/events";
import { readSupplementarySync, type SupplementarySyncView } from "@/lib/supplementary-form-sync";
import { getAdminScopeContext, getScopeLevelForSeason } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

/**
 * lib/application-form-questions.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Đọc / ghi câu hỏi bổ sung của form đăng ký (VAM00047). Phần thuần ở
 * lib/application-form-questions-core.ts.
 *
 * Không bao giờ chạm bảng applications: đơn đã nộp giữ bản chụp riêng.
 */

type Client = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

// Dùng lại loại nhật ký đã có trong ràng buộc admin_audit_log để khỏi phải nới CHECK.
const AUDIT_ACTION = "update_application_form_text";

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string };
  console.error("[application-form-questions]", scope, { code: err?.code, message: err?.message ?? String(error) });
}

/** Fail-closed: mọi lỗi đọc vai / phạm vi là từ chối. */
export async function canManageFormQuestionsForSeason(seasonId: string): Promise<boolean> {
  try {
    const ctx = await getAdminScopeContext();
    if (ctx.scopeError) return false;
    const admin = ctx.adminUser ?? (await getCurrentAdminUser());
    if (!admin?.id) return false;
    // Chặn sớm theo vai để super_admin (getScopeLevelForSeason trả full_access cho họ) không lọt.
    if (admin.role !== "admin") return false;
    const level = await getScopeLevelForSeason(ctx, seasonId);
    return canManageApplicationFormQuestions({ role: admin.role, status: admin.status, seasonScopeLevel: level });
  } catch (error) {
    log("canManageFormQuestionsForSeason", error);
    return false;
  }
}

export type Gate =
  | { ok: true; client: Client; adminId: string; intakeBatchId: string }
  | { ok: false; message: string };

export async function formQuestionsGate(): Promise<Gate> {
  return gate();
}

async function gate(): Promise<Gate> {
  const admin = await getCurrentAdminUser();
  if (!admin?.id) return { ok: false, message: "Bạn chưa đăng nhập." };
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false, message: "Lỗi hệ thống. Thử lại." };
  const lookup = await readApplicationFormTextOverrides(client);
  if (!lookup.ok) return { ok: false, message: "Chưa đọc được đợt tuyển hiện hành." };
  if (!(await canManageFormQuestionsForSeason(lookup.seasonId))) {
    return { ok: false, message: "Chỉ Admin có quyền full_access của mùa này được sửa câu hỏi trên form đăng ký." };
  }
  return { ok: true, client, adminId: admin.id, intakeBatchId: lookup.intakeBatchId };
}

/** Trang quản trị: danh sách câu hỏi đang hiện của cả hai form. */
export async function readFormQuestionsForAdmin(): Promise<
  {
      ok: true;
      questions: FormQuestion[];
      wording: Record<FormQuestionRole, BuiltinWording>;
      /** VAM00055: lựa chọn đã lưu (thô) theo mã trường; null = bảng chưa có (migration chưa áp). */
      storedOptions: Record<FormQuestionRole, Record<string, unknown>> | null;
      intakeBatchCode: string;
      /** VAM00054 đợt 2: trạng thái tách riêng + danh sách thay đổi chờ đồng bộ của form bổ sung. */
      supplementary: SupplementarySyncView;
    } | { ok: false; message: string }
> {
  const g = await gate();
  if (!g.ok) return g;
  const result = await readActiveRows(g.client, g.intakeBatchId);
  if (!result.ok) {
    log("readFormQuestionsForAdmin", result.error);
    return {
      ok: false,
      message: "Chưa đọc được bảng câu hỏi (application_form_questions). Có thể migration 20261203140000 chưa được chạy."
    };
  }
  const mentor = await readWordingRows(g.client, g.intakeBatchId, "mentor");
  const mentee = await readWordingRows(g.client, g.intakeBatchId, "mentee");
  const boSung = await readWordingRows(g.client, g.intakeBatchId, "mentee_bo_sung");
  if (!mentor.ok || !mentee.ok || !boSung.ok) {
    return { ok: false, message: "Chưa đọc được bảng chữ câu hỏi. Có thể migration 20261208150000 chưa được chạy." };
  }
  const mentorOptions = await readOptionRows(g.client, g.intakeBatchId, "mentor");
  const menteeOptions = await readOptionRows(g.client, g.intakeBatchId, "mentee");
  const boSungOptions = await readOptionRows(g.client, g.intakeBatchId, "mentee_bo_sung");
  const byKey = (rows: Array<{ field_key?: unknown; options?: unknown }>) =>
    Object.fromEntries(rows.map((row) => [String(row.field_key ?? ""), row.options]));
  if (!mentorOptions.ok) log("readFormQuestionsForAdmin.options", mentorOptions.error);
  return {
    ok: true,
    questions: result.questions,
    wording: { mentor: mentor.wording, mentee: mentee.wording, mentee_bo_sung: boSung.wording },
    // Bảng lựa chọn đọc hỏng không chặn cả trang: phần chữ / câu hỏi vẫn sửa được.
    storedOptions:
      mentorOptions.ok && menteeOptions.ok && boSungOptions.ok
        ? { mentor: byKey(mentorOptions.rows), mentee: byKey(menteeOptions.rows), mentee_bo_sung: byKey(boSungOptions.rows) }
        : null,
    intakeBatchCode: S12_BINDING.intakeBatchCode,
    supplementary: await readSupplementarySync(g.client, g.intakeBatchId)
  };
}

const COLUMNS = "id, role, label, description, field_type, options, required, sort_order, anchor_field";

async function loadOne(client: Client, intakeBatchId: string, id: string) {
  const { data, error } = await client
    .from("application_form_questions")
    .select(COLUMNS)
    .eq("id", id)
    .eq("intake_batch_id", intakeBatchId)
    .is("archived_at", null)
    .maybeSingle();
  if (error || !data) return null;
  return rowToQuestion(data as Record<string, unknown>);
}

function draftColumns(draft: QuestionDraft) {
  return {
    label: draft.label,
    description: draft.description,
    field_type: draft.fieldType,
    options: draft.options,
    required: draft.required,
    anchor_field: draft.anchorField
  };
}

export async function createFormQuestion(draft: QuestionDraft): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if (!g.ok) return g;
  const existing = await readActiveRows(g.client, g.intakeBatchId, draft.role);
  if (!existing.ok) return { ok: false, message: "Không đọc được danh sách câu hỏi." };
  const nextOrder = existing.questions.reduce((max, q) => Math.max(max, q.sortOrder), 0) + 10;
  const now = new Date().toISOString();
  const { data, error } = await g.client
    .from("application_form_questions")
    .insert({
      intake_batch_id: g.intakeBatchId,
      role: draft.role,
      ...draftColumns(draft),
      sort_order: nextOrder,
      created_at: now,
      updated_at: now,
      created_by: g.adminId,
      updated_by: g.adminId
    })
    .select("id")
    .maybeSingle();
  if (error) {
    log("create", error);
    return { ok: false, message: "Không thêm được câu hỏi." };
  }
  await writeAdminAudit(g.client, {
    actionType: AUDIT_ACTION,
    beforeData: null,
    afterData: { form_question: { op: "create", id: (data as { id?: string } | null)?.id ?? null, ...draft } }
  });
  return { ok: true, message: "Đã thêm câu hỏi. Chỉ áp cho đơn nộp từ bây giờ." };
}

export async function updateFormQuestion(id: string, draft: QuestionDraft): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if (!g.ok) return g;
  const before = await loadOne(g.client, g.intakeBatchId, id);
  if (!before) return { ok: false, message: "Không tìm thấy câu hỏi (có thể đã bị xoá)." };
  if (before.role !== draft.role) return { ok: false, message: "Không đổi được câu hỏi sang form khác." };
  const { error } = await g.client
    .from("application_form_questions")
    .update({ ...draftColumns(draft), updated_at: new Date().toISOString(), updated_by: g.adminId })
    .eq("id", id)
    .eq("intake_batch_id", g.intakeBatchId)
    .is("archived_at", null);
  if (error) {
    log("update", error);
    return { ok: false, message: "Không lưu được câu hỏi." };
  }
  await writeAdminAudit(g.client, {
    actionType: AUDIT_ACTION,
    beforeData: { form_question: before },
    afterData: { form_question: { op: "update", id, ...draft } }
  });
  return { ok: true, message: "Đã lưu. Đơn đã nộp giữ nguyên câu hỏi và câu trả lời cũ." };
}

/** Xoá mềm: câu hỏi biến khỏi form mới; đơn cũ vẫn giữ bản chụp. */
export async function archiveFormQuestion(id: string): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if (!g.ok) return g;
  const before = await loadOne(g.client, g.intakeBatchId, id);
  if (!before) return { ok: false, message: "Không tìm thấy câu hỏi (có thể đã bị xoá)." };
  const now = new Date().toISOString();
  const { error } = await g.client
    .from("application_form_questions")
    .update({ archived_at: now, updated_at: now, updated_by: g.adminId })
    .eq("id", id)
    .eq("intake_batch_id", g.intakeBatchId);
  if (error) {
    log("archive", error);
    return { ok: false, message: "Không xoá được câu hỏi." };
  }
  await writeAdminAudit(g.client, {
    actionType: AUDIT_ACTION,
    beforeData: { form_question: before },
    afterData: { form_question: { op: "archive", id } }
  });
  return { ok: true, message: "Đã xoá câu hỏi khỏi form. Câu trả lời trong các đơn cũ vẫn còn nguyên." };
}

export async function moveFormQuestion(id: string, direction: "up" | "down"): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if (!g.ok) return g;
  const all = await readActiveRows(g.client, g.intakeBatchId);
  if (!all.ok) return { ok: false, message: "Không đọc được danh sách câu hỏi." };
  const plan = planQuestionMove(all.questions, id, direction);
  if (!plan) return { ok: true, message: "Câu hỏi đã ở đầu / cuối." };
  const now = new Date().toISOString();
  for (const entry of plan) {
    const { error } = await g.client
      .from("application_form_questions")
      .update({ sort_order: entry.sortOrder, updated_at: now, updated_by: g.adminId })
      .eq("id", entry.id)
      .eq("intake_batch_id", g.intakeBatchId);
    if (error) {
      log("move", error);
      return { ok: false, message: "Không đổi được thứ tự. Thử lại." };
    }
  }
  await writeAdminAudit(g.client, {
    actionType: AUDIT_ACTION,
    afterData: { form_question: { op: "move", id, direction } }
  });
  return { ok: true, message: "Đã đổi thứ tự." };
}

/** Sửa / trả về mặc định chữ của một câu có sẵn. Đầu vào đã qua validateBuiltinWording. */
export async function saveBuiltinWording(input: {
  role: FormQuestionRole;
  fieldKey: string;
  label: string | null;
  description: string | null;
}): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if (!g.ok) return g;
  const current = await readWordingRows(g.client, g.intakeBatchId, input.role);
  if (!current.ok) return { ok: false, message: "Không đọc được chữ hiện tại." };
  const table = g.client.from("application_form_field_wording");
  const reset = input.label === null && input.description === null;
  const { error } = reset
    ? await table.delete().eq("intake_batch_id", g.intakeBatchId).eq("role", input.role).eq("field_key", input.fieldKey)
    : await table.upsert(
        {
          intake_batch_id: g.intakeBatchId,
          role: input.role,
          field_key: input.fieldKey,
          label: input.label,
          description: input.description,
          updated_at: new Date().toISOString(),
          updated_by: g.adminId
        },
        { onConflict: "intake_batch_id,role,field_key" }
      );
  if (error) {
    log("wording", error);
    return { ok: false, message: "Không lưu được." };
  }
  await writeAdminAudit(g.client, {
    actionType: AUDIT_ACTION,
    beforeData: { form_wording: { role: input.role, field: input.fieldKey, ...current.wording[input.fieldKey] } },
    afterData: { form_wording: { role: input.role, field: input.fieldKey, label: input.label, description: input.description } }
  });
  return { ok: true, message: reset ? "Đã trả về chữ mặc định." : "Đã lưu. Mã trường và dữ liệu đã nộp giữ nguyên." };
}

/**
 * VAM00055: lưu / trả về mặc định danh sách lựa chọn của một câu có sẵn.
 * Đầu vào đã qua validateOptionEdit (options null = mặc định → xoá dòng tuỳ chỉnh).
 * Chỉ chạm bảng application_form_field_options; không bao giờ chạm applications.
 */
export async function saveBuiltinOptions(input: {
  role: FormQuestionRole;
  fieldKey: string;
  options: StoredOption[] | null;
}): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if (!g.ok) return g;
  const current = await readOptionRows(g.client, g.intakeBatchId, input.role);
  if (!current.ok) {
    log("options.read", current.error);
    return { ok: false, message: "Chưa sửa được lựa chọn: bảng lựa chọn chưa có (migration 20261216150000 chưa được chạy)." };
  }
  const before = current.rows.find((row) => row.field_key === input.fieldKey)?.options ?? null;
  const table = g.client.from("application_form_field_options");
  const { error } =
    input.options === null
      ? await table.delete().eq("intake_batch_id", g.intakeBatchId).eq("role", input.role).eq("field_key", input.fieldKey)
      : await table.upsert(
          {
            intake_batch_id: g.intakeBatchId,
            role: input.role,
            field_key: input.fieldKey,
            options: input.options,
            updated_at: new Date().toISOString(),
            updated_by: g.adminId
          },
          { onConflict: "intake_batch_id,role,field_key" }
        );
  if (error) {
    log("options", error);
    return { ok: false, message: "Không lưu được lựa chọn." };
  }
  await writeAdminAudit(g.client, {
    actionType: AUDIT_ACTION,
    beforeData: { form_options: { role: input.role, field: input.fieldKey, options: before } },
    afterData: { form_options: { role: input.role, field: input.fieldKey, options: input.options } }
  });
  return {
    ok: true,
    message:
      input.options === null
        ? "Đã trả về lựa chọn mặc định."
        : "Đã lưu lựa chọn. Áp cho đơn nộp từ bây giờ; câu trả lời đã nộp giữ nguyên."
  };
}
