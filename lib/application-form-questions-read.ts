import "server-only";

import {
  isFormQuestionRole,
  isFormQuestionType,
  type FormQuestion,
  type FormQuestionRole
} from "@/lib/application-form-questions-core";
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
    sortOrder: Number(row.sort_order ?? 0)
  };
}

const COLUMNS = "id, role, label, description, field_type, options, required, sort_order";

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

