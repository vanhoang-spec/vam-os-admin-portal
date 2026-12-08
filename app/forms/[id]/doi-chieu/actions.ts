"use server";

import { revalidatePath } from "next/cache";
import { CUSTOM_FORMS_PATH } from "@/lib/custom-form-core";
import { parseRosterRole, saveRosterDecision } from "@/lib/form-roster-check";
import type { RosterDecisionState } from "./decision-state";

/**
 * Duyệt tay một dòng "Cần xem xét" (VAM00040 đợt 2). Quyền và tính hợp lệ của dòng / ứng viên kiểm
 * lại ở lib/form-roster-check.ts — ô chọn trên trang chỉ là gợi ý.
 */
export async function saveRosterDecisionAction(formId: string, _prev: RosterDecisionState, formData: FormData): Promise<RosterDecisionState> {
  const choice = String(formData.get("choice") ?? "");
  // Ô chọn mang "nguoi:<personId>" cho ứng viên, còn lại là tên loại quyết định.
  const [kind, personId] = choice.startsWith("nguoi:") ? ["nguoi", choice.slice(6)] : [choice, null];
  if (!kind) return { ok: false, message: "Chọn một quyết định trước khi lưu." };
  const season = String(formData.get("season") ?? "");
  const result = await saveRosterDecision(String(formId ?? ""), {
    role: parseRosterRole(formData.get("role")),
    season: season || undefined,
    responseId: String(formData.get("responseId") ?? ""),
    kind: kind as "nguoi" | "vai_khac" | "ngoai" | "bo",
    personId
  });
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath(`${CUSTOM_FORMS_PATH}/${formId}/doi-chieu`);
  return { ok: true, message: kind === "bo" ? "Đã bỏ duyệt." : "Đã lưu." };
}
