import "server-only";

import {
  isFormQuestionRole,
  isFormQuestionType,
  type BuiltinWording,
  type FormQuestion,
  type FormQuestionRole
} from "@/lib/application-form-questions-core";
import { findBuiltinField } from "@/lib/application-form-catalog";
import { buildOptionOverrides, type BuiltinOptionOverrides } from "@/lib/application-form-option-edits-core";
import { readApplicationFormTextOverrides } from "@/lib/application-form-texts";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

/**
 * Đường ĐỌC câu hỏi bổ sung cho form công khai và hàm nộp đơn. Tách khỏi đường ghi
 * (lib/application-form-questions.ts) để trang công khai không kéo theo module
 * phạm vi quyền / nhật ký.
 */

type Client = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string };
  console.error("[application-form-questions-read]", scope, { code: err?.code, message: err?.message ?? String(error) });
}

export function rowToQuestion(row: Record<string, unknown>): FormQuestion | null {
  if (!isFormQuestionRole(row.role) || !isFormQuestionType(row.field_type)) return null;
  return {
    id: String(row.id ?? ""),
    role: row.role,
    label: String(row.label ?? ""),
    description: String(row.description ?? ""),
    fieldType: row.field_type,
    options: Array.isArray(row.options) ? row.options.map(String) : [],
    required: row.required === true,
    sortOrder: Number(row.sort_order ?? 0),
    anchorField: typeof row.anchor_field === "string" && row.anchor_field ? row.anchor_field : null
  };
}

const COLUMNS = "id, role, label, description, field_type, options, required, sort_order, anchor_field";

export async function readActiveRows(client: Client, intakeBatchId: string, role?: FormQuestionRole) {
  let query = client
    .from("application_form_questions")
    .select(COLUMNS)
    .eq("intake_batch_id", intakeBatchId)
    .is("archived_at", null);
  if (role) query = query.eq("role", role);
  const { data, error } = await query.order("sort_order", { ascending: true });
  if (error) return { ok: false as const, error };
  const questions = ((data ?? []) as Array<Record<string, unknown>>)
    .map(rowToQuestion)
    .filter((q): q is FormQuestion => q !== null);
  return { ok: true as const, questions };
}

export async function readWordingRows(client: Client, intakeBatchId: string, role: FormQuestionRole) {
  const { data, error } = await client
    .from("application_form_field_wording")
    .select("field_key, label, description")
    .eq("intake_batch_id", intakeBatchId)
    .eq("role", role);
  if (error) return { ok: false as const, error };
  const wording: BuiltinWording = {};
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    // Câu đã chuyển sang khoá thì dòng cũ trong database không còn hiệu lực.
    const field = findBuiltinField(role, String(row.field_key ?? ""));
    if (!field || field.locked) continue;
    wording[field.key] = {
      ...(typeof row.label === "string" && row.label ? { label: row.label } : {}),
      ...(typeof row.description === "string" && row.description ? { description: row.description } : {})
    };
  }
  return { ok: true as const, wording };
}

/** VAM00055: dòng lựa chọn đã sửa (thô) của một form. */
export async function readOptionRows(client: Client, intakeBatchId: string, role: FormQuestionRole) {
  const { data, error } = await client
    .from("application_form_field_options")
    .select("field_key, options")
    .eq("intake_batch_id", intakeBatchId)
    .eq("role", role);
  if (error) return { ok: false as const, error };
  return { ok: true as const, rows: (data ?? []) as Array<{ field_key?: unknown; options?: unknown }> };
}

/**
 * Lựa chọn đã sửa cho form công khai. Đọc hỏng (bảng chưa có vì migration
 * 20261216150000 chưa áp…) thì là lựa chọn mặc định — form vẫn mở y như cũ.
 */
export async function getBuiltinOptionOverrides(role: FormQuestionRole): Promise<BuiltinOptionOverrides> {
  try {
    const client = getSupabaseServiceRoleClient();
    if (!client) return {};
    const lookup = await readApplicationFormTextOverrides(client);
    if (!lookup.ok) return {};
    const result = await readOptionRows(client, lookup.intakeBatchId, role);
    if (!result.ok) {
      log("getBuiltinOptionOverrides", result.error);
      return {};
    }
    return buildOptionOverrides(role, result.rows);
  } catch (error) {
    log("getBuiltinOptionOverrides", error);
    return {};
  }
}

/** Chữ đã sửa cho form công khai. Đọc hỏng thì là chữ mặc định. */
export async function getBuiltinWording(role: FormQuestionRole): Promise<BuiltinWording> {
  try {
    const client = getSupabaseServiceRoleClient();
    if (!client) return {};
    const lookup = await readApplicationFormTextOverrides(client);
    if (!lookup.ok) return {};
    const result = await readWordingRows(client, lookup.intakeBatchId, role);
    if (!result.ok) {
      log("getBuiltinWording", result.error);
      return {};
    }
    return result.wording;
  } catch (error) {
    log("getBuiltinWording", error);
    return {};
  }
}

/**
 * Câu hỏi đang hiện trên form công khai. Đọc hỏng (bảng chưa có…) thì trả danh
 * sách rỗng: form vẫn mở với các câu cố định, không thành trang lỗi giữa đợt tuyển.
 * Phía nộp đơn dùng CHÍNH hàm này để kiểm, nên câu nào không hiện thì không bị đòi.
 */
export async function getActiveFormQuestions(role: FormQuestionRole): Promise<FormQuestion[]> {
  try {
    const client = getSupabaseServiceRoleClient();
    if (!client) return [];
    const lookup = await readApplicationFormTextOverrides(client);
    if (!lookup.ok) return [];
    const result = await readActiveRows(client, lookup.intakeBatchId, role);
    if (!result.ok) {
      log("getActiveFormQuestions", result.error);
      return [];
    }
    return result.questions;
  } catch (error) {
    log("getActiveFormQuestions", error);
    return [];
  }
}

