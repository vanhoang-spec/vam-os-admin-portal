/**
 * Form Confirm cho Sự kiện (đề xuất VAM00046, 03/12/2026) — phần thuần, không I/O.
 *
 * Một form tùy chỉnh gắn sự kiện có "Loại liên kết":
 *   - "registration" (Đăng ký, mặc định — mọi liên kết cũ): ghi đăng ký như trước.
 *   - "confirm": đối chiếu đăng ký sẵn có theo email (đúng cơ chế nhận diện của form gắn sự kiện),
 *     đặt Đã Confirm một lần và gửi thư kèm QR.
 *   - "registration_qr" (Đăng ký nhận QR, VAM00065): một lần gửi làm cả hai bước trên rồi gửi thư kèm QR,
 *     kể cả khi sự kiện còn một form Confirm đang mở.
 *
 * Form Đăng ký chỉ KHÔNG gửi thư/QR khi sự kiện có thêm một form Confirm chưa đóng — khi đó QR đi
 * ở bước Confirm. Sự kiện không có form Confirm thì giữ nguyên hành vi cũ.
 */

export type EventFormLinkType = "registration" | "confirm" | "registration_qr";
export type CapacityBasis = "registration" | "confirm";

export const EVENT_FORM_LINK_TYPES: ReadonlyArray<{ value: EventFormLinkType; label: string }> = [
  { value: "registration", label: "Đăng ký" },
  { value: "confirm", label: "Confirm" },
  { value: "registration_qr", label: "Đăng ký nhận QR" }
];

export function eventFormLinkTypeOf(value: unknown): EventFormLinkType {
  return value === "confirm" || value === "registration_qr" ? value : "registration";
}

export function capacityBasisOf(event: { capacity_basis?: unknown } | null | undefined): CapacityBasis {
  return event?.capacity_basis === "confirm" ? "confirm" : "registration";
}

/** Một lần đăng ký mới qua form có gửi thư xác nhận/QR ngay không. */
export function registrationSendsTicket(linkType: EventFormLinkType, eventHasOpenConfirmForm: boolean): boolean {
  if (linkType === "registration_qr") return true;
  if (linkType !== "registration") return false;
  return !eventHasOpenConfirmForm;
}

export const EVENT_CONFIRM_MESSAGES = {
  notRegistered: "Chúng tôi chưa tìm thấy đăng ký của bạn cho sự kiện này. Vui lòng điền form Đăng ký trước, rồi quay lại Confirm.",
  notEligible: "Đăng ký của bạn chưa được duyệt hoặc đang ở danh sách chờ, nên chưa Confirm được. Vui lòng liên hệ BTC nếu cần hỗ trợ.",
  alreadyConfirmed: "Bạn đã Confirm tham dự sự kiện này rồi. Vé QR đã được gửi tới email của bạn ở lần Confirm trước.",
  eventFull: "Sự kiện đã đủ số lượng Confirm. Vui lòng liên hệ BTC nếu cần hỗ trợ.",
  eventClosed: "Sự kiện đã đóng đăng ký."
} as const;

export type ConfirmRpcStatus = "confirmed" | "already_confirmed" | "not_registered" | "not_eligible" | "event_full" | "event_closed" | string;

/** Câu trả lời cho người nộp form Confirm; null = Confirm thành công (dùng lời cảm ơn của form). */
export function confirmFailureMessage(status: ConfirmRpcStatus): string | null {
  switch (status) {
    case "confirmed":
      return null;
    case "already_confirmed":
      return EVENT_CONFIRM_MESSAGES.alreadyConfirmed;
    case "not_registered":
      return EVENT_CONFIRM_MESSAGES.notRegistered;
    case "not_eligible":
      return EVENT_CONFIRM_MESSAGES.notEligible;
    case "event_full":
      return EVENT_CONFIRM_MESSAGES.eventFull;
    case "event_closed":
      return EVENT_CONFIRM_MESSAGES.eventClosed;
    default:
      throw new Error(`confirm returned ${status}`);
  }
}

/** Trạm quét thuộc mục Check out ("checkout", "checkout_2", …). */
export function isCheckoutStation(station: unknown): boolean {
  const s = String(station ?? "").trim();
  return s === "checkout" || /^checkout_\d+$/.test(s);
}

/** Số người (đăng ký còn hiệu lực) đã có ít nhất một lượt quét Check out. */
export function countCheckouts(scans: ReadonlyArray<{ registrationId: string; station: string }>, activeRegistrationIds: ReadonlySet<string>): number {
  const ids = new Set<string>();
  for (const scan of scans) {
    if (isCheckoutStation(scan.station) && activeRegistrationIds.has(scan.registrationId)) ids.add(scan.registrationId);
  }
  return ids.size;
}

/** Tập đăng ký đã Check out, để bảng danh sách hiện nhãn "Đã Check-out". */
export function checkedOutIds(scans: ReadonlyArray<{ registrationId: string; station: string }>): Set<string> {
  return new Set(scans.filter((s) => isCheckoutStation(s.station)).map((s) => s.registrationId));
}
