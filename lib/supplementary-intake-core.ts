/**
 * VAM00054 đợt 1 — link đăng ký mentee BỔ SUNG.
 *
 * Dùng chung câu hỏi, chung luồng ghi với form mentee chính; chỉ khác:
 *   - cổng mở/đóng riêng (admin bật ở Mùa & Form đăng ký), độc lập với form chính;
 *   - hồ sơ mang nhãn nguồn trong raw_payload (cột `source` giữ nguyên
 *     `vam_os_form` để hồ sơ đi chung quy trình chấm / phỏng vấn / ghép cặp).
 *
 * Không có migration: trạng thái lưu thành một dòng trong `application_form_texts`
 * (khoá riêng dưới đây). Không có dòng / đọc hỏng = ĐÓNG.
 */

export const SUPPLEMENTARY_MENTEE_PATH = "/apply/mentee/bo-sung";

/** Khoá trong application_form_texts. Hợp với CHECK `^[a-z][a-z0-9_.]{2,79}$`. */
export const SUPPLEMENTARY_STATE_TEXT_KEY = "mentee.bo_sung.state";

/** Khoá nhãn nguồn trong applications.raw_payload. */
export const INTAKE_CHANNEL_PAYLOAD_KEY = "intake_channel";
export const SUPPLEMENTARY_INTAKE_CHANNEL = "bo_sung";

export type SupplementaryState = "open" | "closed";

export function parseSupplementaryState(body: unknown): SupplementaryState {
  return typeof body === "string" && body.trim() === "open" ? "open" : "closed";
}

export function isSupplementaryState(value: unknown): value is SupplementaryState {
  return value === "open" || value === "closed";
}

/** Bật/tắt: Super Admin, hoặc Admin có scope full_access trên mùa. */
export function canToggleSupplementaryForm(role: string | null | undefined, seasonScope: string | null | undefined) {
  if (role === "super_admin") return true;
  return role === "admin" && seasonScope === "full_access";
}

/** Nhãn nguồn cho màn admin. Null = hồ sơ form chính / nguồn khác. */
export function intakeChannelLabel(rawPayload: unknown): string | null {
  if (!rawPayload || typeof rawPayload !== "object") return null;
  const value = (rawPayload as Record<string, unknown>)[INTAKE_CHANNEL_PAYLOAD_KEY];
  return value === SUPPLEMENTARY_INTAKE_CHANNEL ? "Đợt bổ sung" : null;
}

/**
 * VAM00054 đợt 2 — "không chặn chéo": đơn nộp qua link bổ sung chỉ bị coi là TRÙNG cùng mùa
 * với đơn bổ sung khác (mỗi người nộp form bổ sung một lần). Form chính giữ nguyên hành vi:
 * mọi đơn cùng mùa đều tính.
 * Luật chặn người đã từng là mentee (hồ sơ mentee, membership, ghép cặp, đơn đã duyệt) không đổi.
 */
export function countsAsSameSeasonDuplicate(existingRawPayload: unknown, submittingSupplementary: boolean): boolean {
  if (!submittingSupplementary) return true;
  return intakeChannelLabel(existingRawPayload) !== null;
}
