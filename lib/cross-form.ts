import "server-only";

/**
 * Form tùy chỉnh → đăng ký Cross Mentoring (VAM00061 giai đoạn 2), phần máy chủ. Đối chiếu hồ sơ, đếm lần sai và ghi
 * đều nằm trong vam_cross_submit_registration: một giao dịch, và dữ liệu hồ sơ không rời database.
 */
import { createHash } from "node:crypto";
import { CROSS_NO_MATCH_MESSAGE, CROSS_THROTTLED_MESSAGE, buildCrossRegistration, type CrossFormSettings } from "@/lib/cross-form-core";
import { EVENT_FORM_MESSAGES } from "@/lib/custom-form-event";
import type { CustomFormAnswers, CustomFormField } from "@/lib/custom-form-core";
import type { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

type ServiceClient = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

const REFUSALS: Record<string, string> = {
  no_match: CROSS_NO_MATCH_MESSAGE,
  throttled: CROSS_THROTTLED_MESSAGE,
  full: EVENT_FORM_MESSAGES.formFull,
  closed: "Form đã đóng, không nhận thêm câu trả lời."
};

/** Lỗi hệ thống thì NÉM ra để bên gọi báo câu chung; từ chối theo luật thì trả câu cho người điền. */
export async function submitCrossForm(input: {
  client: ServiceClient;
  formId: string;
  fields: CustomFormField[];
  answers: CustomFormAnswers;
  cross: CrossFormSettings;
  ip?: string | null;
  nowMs: number;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await input.client.rpc("vam_cross_submit_registration", {
    p_form: input.formId,
    p_answers: input.answers,
    p_consent_at: new Date(input.nowMs).toISOString(),
    p_registration: buildCrossRegistration(input.fields, input.answers, input.cross),
    p_ip_hash: input.ip ? createHash("sha256").update(`vam-cross-form:${input.ip}`).digest("hex").slice(0, 32) : null
  });
  if (error) throw error;
  const status = String((data as { status?: string } | null)?.status ?? "");
  if (status === "inserted" || status === "updated") return { ok: true };
  if (REFUSALS[status]) return { ok: false, message: REFUSALS[status] };
  throw new Error(`cross_submit returned ${status}`);
}
