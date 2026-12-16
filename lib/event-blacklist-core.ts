/**
 * Black list sự kiện (đề xuất VAM00045, 12/2026). Phần thuần, không I/O.
 *
 * - Vắng mặt được TÍNH lúc xem trang, không có job: sự kiện đã kết thúc, đăng ký còn hiệu lực mà không
 *   check-in = vắng. Huỷ (và bị từ chối, danh sách chờ) không tính vắng.
 * - Hệ thống KHÔNG tự đưa ai vào black list; admin chọn từng lượt vắng và đặt N.
 * - Phạm vi chặn: N sự kiện kế tiếp theo thời gian diễn ra, trong CHÍNH chuỗi của sự kiện vắng; sự kiện
 *   lẻ thì N sự kiện lẻ kế tiếp. Sự kiện đã huỷ không chiếm chỗ.
 *
 * Chốt chặn thật nằm ở database (trigger `vam_enforce_event_blacklist`, migration 20261203120000), nên
 * mọi đường ghi đăng ký đều đi qua nó. Hàm `blacklistScope` dưới đây phải khớp `vam_event_blacklist_scope`.
 */

export const BLACKLIST_ERROR = "EVENT_REGISTRATION_BLACKLISTED";
export const DEFAULT_BLACKLIST_REASON = "Mentee đã đăng ký nhưng không tham dự Event";
export const BLACKLIST_MAX_COUNT = 100;
export const BLACKLIST_BLOCKED_MESSAGE =
  "Bạn đang tạm thời không thể đăng ký sự kiện này do đã vắng mặt ở một sự kiện trước mà không huỷ đăng ký. Vui lòng liên hệ Ban tổ chức nếu cần hỗ trợ.";

export type BlacklistEvent = {
  id: string;
  starts_at: string | null;
  ends_at?: string | null;
  status?: string | null;
  series_id?: string | null;
};

export type BlacklistRegistration = {
  registration_status?: string | null;
  event_confirmed_at?: string | null;
  attendance_status?: string | null;
  checked_in_at?: string | null;
  is_walk_in?: boolean | null;
};

export type AttendanceOutcome = "attended" | "absent" | "not_counted" | "not_ended";

/**
 * Quy tắc xác định vắng mặt theo giai đoạn (VAM00052 mục 2.1):
 *  - "registered": sự kiện trước chức năng Confirm (VAM00046) — đã đăng ký mà không check-in.
 *  - "confirmed":  sự kiện tạo sau khi có Confirm VÀ có gắn form Confirm — đã Confirm mà không check-in.
 * Sự kiện tạo sau mốc nhưng không gắn form Confirm thì không ai Confirm được, nên vẫn dùng "registered"
 * (nếu không, mọi người đăng ký mà không đến đều thoát).
 */
export type AbsenceRule = "registered" | "confirmed";

/** Mốc triển khai Confirm (#327 lên web tối 07/12/2026): 00:00 ngày 08/12/2026 giờ Việt Nam. */
export const CONFIRM_RULE_SINCE = "2026-12-07T17:00:00Z";

export const ABSENCE_RULE_LABEL: Record<AbsenceRule, string> = {
  registered: "Đã đăng ký nhưng không check-in",
  confirmed: "Đã Confirm nhưng không check-in"
};

export function absenceRuleFor(eventCreatedAt: string | null | undefined, hasConfirmForm: boolean): AbsenceRule {
  if (!hasConfirmForm) return "registered";
  const created = time(eventCreatedAt);
  return created !== null && created >= Date.parse(CONFIRM_RULE_SINCE) ? "confirmed" : "registered";
}

/** Trạng thái đăng ký còn giữ chỗ: chỉ những lượt này mới có thể "vắng". */
const ACTIVE_REGISTRATION = new Set(["registered", "pending_review", "confirmed"]);

function time(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** Sự kiện đã kết thúc chưa: lấy giờ kết thúc, thiếu thì giờ bắt đầu. Sự kiện đã huỷ không bao giờ "kết thúc". */
export function eventHasEnded(event: BlacklistEvent, now: Date): boolean {
  if (event.status === "cancelled") return false;
  const end = time(event.ends_at) ?? time(event.starts_at);
  return end !== null && end <= now.getTime();
}

/**
 * Đối chiếu một đăng ký với check-in. Có check-in = tham dự; còn hiệu lực mà không check-in = vắng.
 * Huỷ / bị từ chối / danh sách chờ = không tính. Bảng đăng ký không lưu giờ huỷ, nên mọi lượt đã huỷ đều
 * coi là huỷ trước giờ diễn ra (hướng an toàn: không ai bị tính vắng oan).
 */
export function attendanceOutcome(
  registration: BlacklistRegistration,
  event: BlacklistEvent,
  now: Date,
  rule: AbsenceRule = "registered"
): AttendanceOutcome {
  if (!eventHasEnded(event, now)) return "not_ended";
  if (registration.checked_in_at || registration.attendance_status === "checked_in" || registration.is_walk_in === true) {
    return "attended";
  }
  if (!ACTIVE_REGISTRATION.has(String(registration.registration_status ?? ""))) return "not_counted";
  if (rule === "confirmed" && !registration.event_confirmed_at) return "not_counted";
  return "absent";
}

function compareEvents(a: BlacklistEvent, b: BlacklistEvent) {
  const left = time(a.starts_at) ?? Number.POSITIVE_INFINITY;
  const right = time(b.starts_at) ?? Number.POSITIVE_INFINITY;
  if (left !== right) return left - right;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Các sự kiện bị chặn bởi một lượt vắng, theo thứ tự diễn ra. Chuỗi: chỉ buổi sau trong chính chuỗi đó
 * (còn ít hơn N thì chặn phần còn lại). Lẻ: chỉ sự kiện lẻ sau đó. Sự kiện không có giờ bắt đầu và sự
 * kiện đã huỷ không tính.
 */
export function blacklistScope(absentEvent: BlacklistEvent, events: BlacklistEvent[], blockedCount: number): BlacklistEvent[] {
  const n = Math.max(0, Math.floor(blockedCount));
  if (n === 0 || time(absentEvent.starts_at) === null) return [];
  const seriesId = absentEvent.series_id ?? null;
  return events
    .filter((event) => event.id !== absentEvent.id)
    .filter((event) => event.status !== "cancelled" && time(event.starts_at) !== null)
    .filter((event) => (seriesId ? event.series_id === seriesId : !event.series_id))
    .filter((event) => compareEvents(event, absentEvent) > 0)
    .sort(compareEvents)
    .slice(0, n);
}

export type BlacklistStatus = "active" | "expired" | "removed";

export const BLACKLIST_STATUS_LABEL: Record<BlacklistStatus, string> = {
  active: "Đang bị chặn",
  expired: "Hết hạn",
  removed: "Đã gỡ"
};

/**
 * Trạng thái và số sự kiện còn bị chặn của một lượt.
 *
 * - Đã gỡ: admin gỡ sớm.
 * - Chuỗi: còn = số buổi trong phạm vi chưa bắt đầu. Hết buổi để chặn thì hết hạn (chuỗi ít hơn N buổi
 *   thì chỉ chặn phần còn lại, không chuyển sang chuỗi khác).
 * - Lẻ: còn = N trừ số sự kiện lẻ trong phạm vi đã bắt đầu. Sự kiện lẻ được tạo sau vẫn vào phạm vi, nên
 *   lượt chỉ hết hạn khi đủ N sự kiện lẻ đã diễn ra.
 */
export function blacklistState(input: {
  removedAt?: string | null;
  blockedCount: number;
  absentEvent: BlacklistEvent;
  events: BlacklistEvent[];
  now: Date;
}): { status: BlacklistStatus; remaining: number; scope: BlacklistEvent[] } {
  const scope = blacklistScope(input.absentEvent, input.events, input.blockedCount);
  if (input.removedAt) return { status: "removed", remaining: 0, scope };
  const nowMs = input.now.getTime();
  const started = scope.filter((event) => (time(event.starts_at) ?? 0) <= nowMs).length;
  const remaining = input.absentEvent.series_id ? scope.length - started : Math.max(0, Math.floor(input.blockedCount) - started);
  return { status: remaining > 0 ? "active" : "expired", remaining, scope };
}

/** Đọc ô "Số event bị chặn": số nguyên 1..BLACKLIST_MAX_COUNT. */
export function parseBlockedCount(raw: unknown): { ok: true; value: number } | { ok: false; message: string } {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) return { ok: false, message: "Số event bị chặn phải là số nguyên dương." };
  const value = Number(text);
  if (value < 1 || value > BLACKLIST_MAX_COUNT) {
    return {
      ok: false,
      message: `Số event bị chặn phải từ 1 đến ${BLACKLIST_MAX_COUNT}.`
    };
  }
  return { ok: true, value };
}

export function cleanReason(raw: unknown): string {
  const text = String(raw ?? "")
    .trim()
    .slice(0, 1000);
  return text || DEFAULT_BLACKLIST_REASON;
}

/** Mỗi lượt đưa vào black list hàng loạt tối đa bấy nhiêu người (VAM00052). */
export const BULK_BLACKLIST_MAX = 300;

export type BlacklistSetting = { blockedCount: string; reason: string };

/**
 * Thiết lập áp cho một người khi đưa hàng loạt: ô nào admin sửa riêng (khác rỗng) thì dùng giá trị
 * riêng, còn lại lấy thiết lập chung.
 */
export function effectiveSetting(common: BlacklistSetting, override?: Partial<BlacklistSetting> | null): BlacklistSetting {
  const count = String(override?.blockedCount ?? "").trim();
  const reason = String(override?.reason ?? "").trim();
  return {
    blockedCount: count || String(common.blockedCount ?? "").trim(),
    reason: reason || String(common.reason ?? "").trim()
  };
}

export type BulkBlacklistItem = {
  registrationId: string;
  blockedCount: number;
  reason: string;
};

/**
 * Kiểm danh sách gửi lên từ bước xác nhận. Sai một ô thì từ chối CẢ lượt (không ghi nửa chừng vì nhập
 * nhầm). Lượt trùng chỉ giữ lần đầu.
 */
export function parseBulkBlacklistItems(
  raw: unknown,
  isId: (value: string) => boolean
): { ok: true; items: BulkBlacklistItem[] } | { ok: false; message: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, message: "Chưa chọn Mentee nào." };
  if (raw.length > BULK_BLACKLIST_MAX)
    return {
      ok: false,
      message: `Mỗi lượt tối đa ${BULK_BLACKLIST_MAX} Mentee.`
    };
  const seen = new Set<string>();
  const items: BulkBlacklistItem[] = [];
  for (const entry of raw) {
    const value = (entry ?? {}) as {
      registrationId?: unknown;
      blockedCount?: unknown;
      reason?: unknown;
    };
    const registrationId = String(value.registrationId ?? "").trim();
    if (!isId(registrationId)) return { ok: false, message: "Danh sách có lượt đăng ký không hợp lệ." };
    const count = parseBlockedCount(value.blockedCount);
    if (!count.ok) return { ok: false, message: count.message };
    if (seen.has(registrationId)) continue;
    seen.add(registrationId);
    items.push({
      registrationId,
      blockedCount: count.value,
      reason: cleanReason(value.reason)
    });
  }
  return { ok: true, items };
}

/** Nhận ra lỗi trigger black list (từ Supabase / PostgREST). */
export function isBlacklistError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { message?: unknown; details?: unknown; hint?: unknown };
  return [err.message, err.details, err.hint].some((part) => String(part ?? "").includes(BLACKLIST_ERROR));
}
