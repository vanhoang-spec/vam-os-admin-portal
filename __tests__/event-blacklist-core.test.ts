import { describe, expect, it } from "vitest";
import {
  attendanceOutcome,
  blacklistScope,
  blacklistState,
  cleanReason,
  DEFAULT_BLACKLIST_REASON,
  isBlacklistError,
  parseBlockedCount,
  type BlacklistEvent
} from "@/lib/event-blacklist-core";

const NOW = new Date("2026-12-10T00:00:00Z");
const ev = (id: string, day: number, extra: Partial<BlacklistEvent> = {}): BlacklistEvent => ({
  id,
  starts_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`,
  ends_at: `2026-12-${String(day).padStart(2, "0")}T12:00:00Z`,
  status: "active",
  series_id: null,
  ...extra
});

describe("attendanceOutcome", () => {
  const past = ev("p", 1);
  it("check-in = tham dự, không check-in = vắng", () => {
    expect(attendanceOutcome({ registration_status: "registered", checked_in_at: "2026-12-01T10:05:00Z" }, past, NOW)).toBe("attended");
    expect(attendanceOutcome({ registration_status: "registered", attendance_status: "checked_in" }, past, NOW)).toBe("attended");
    expect(attendanceOutcome({ registration_status: "confirmed" }, past, NOW)).toBe("absent");
  });
  it("huỷ / từ chối / chờ không tính vắng", () => {
    for (const status of ["cancelled", "rejected", "waitlisted"]) {
      expect(attendanceOutcome({ registration_status: status }, past, NOW)).toBe("not_counted");
    }
  });
  it("sự kiện chưa kết thúc hoặc đã huỷ thì chưa tính", () => {
    expect(attendanceOutcome({ registration_status: "registered" }, ev("f", 20), NOW)).toBe("not_ended");
    expect(attendanceOutcome({ registration_status: "registered" }, ev("c", 1, { status: "cancelled" }), NOW)).toBe("not_ended");
  });
});

describe("blacklistScope", () => {
  const s = "series-1";
  const events = [
    ev("a1", 1, { series_id: s }),
    ev("a2", 8, { series_id: s }),
    ev("a3", 15, { series_id: s, status: "cancelled" }),
    ev("a4", 22, { series_id: s }),
    ev("b1", 9, { series_id: "series-2" }),
    ev("l0", 2),
    ev("l1", 5),
    ev("l2", 12),
    ev("l3", 20)
  ];

  it("chuỗi: N buổi kế tiếp trong chính chuỗi, bỏ buổi huỷ", () => {
    expect(blacklistScope(events[0], events, 2).map((e) => e.id)).toEqual(["a2", "a4"]);
  });
  it("chuỗi còn ít hơn N: chặn phần còn lại, không sang chuỗi khác hay sự kiện lẻ", () => {
    expect(blacklistScope(events[0], events, 10).map((e) => e.id)).toEqual(["a2", "a4"]);
  });
  it("sự kiện lẻ: chỉ N sự kiện lẻ kế tiếp, không chặn buổi của chuỗi", () => {
    expect(blacklistScope(events[5], events, 2).map((e) => e.id)).toEqual(["l1", "l2"]);
  });
  it("không chặn sự kiện diễn ra trước", () => {
    expect(blacklistScope(events[6], events, 5).map((e) => e.id)).toEqual(["l2", "l3"]);
  });
});

describe("blacklistState", () => {
  const s = "series-1";
  const events = [ev("a1", 1, { series_id: s }), ev("a2", 8, { series_id: s }), ev("a3", 15, { series_id: s }), ev("l0", 2), ev("l1", 5), ev("l2", 12)];

  it("đang bị chặn: đếm buổi chưa diễn ra", () => {
    const state = blacklistState({ blockedCount: 2, absentEvent: events[0], events, now: NOW });
    expect(state.status).toBe("active");
    expect(state.remaining).toBe(1);
  });
  it("chuỗi hết buổi trong phạm vi thì hết hạn", () => {
    const state = blacklistState({ blockedCount: 1, absentEvent: events[0], events, now: NOW });
    expect(state).toMatchObject({ status: "expired", remaining: 0 });
  });
  it("sự kiện lẻ: còn = N trừ số đã diễn ra, chờ sự kiện lẻ mới", () => {
    const state = blacklistState({ blockedCount: 3, absentEvent: events[3], events, now: NOW });
    expect(state).toMatchObject({ status: "active", remaining: 2 });
    expect(blacklistState({ blockedCount: 1, absentEvent: events[3], events, now: NOW }).status).toBe("expired");
  });
  it("đã gỡ thắng mọi thứ", () => {
    expect(blacklistState({ removedAt: "2026-12-09T00:00:00Z", blockedCount: 3, absentEvent: events[0], events, now: NOW })).toMatchObject({
      status: "removed",
      remaining: 0
    });
  });
});

describe("nhập liệu và lỗi", () => {
  it("parseBlockedCount", () => {
    expect(parseBlockedCount("3")).toEqual({ ok: true, value: 3 });
    expect(parseBlockedCount("0").ok).toBe(false);
    expect(parseBlockedCount("abc").ok).toBe(false);
    expect(parseBlockedCount("101").ok).toBe(false);
  });
  it("lý do trống lấy mặc định", () => {
    expect(cleanReason("  ")).toBe(DEFAULT_BLACKLIST_REASON);
    expect(cleanReason(" Lý do khác ")).toBe("Lý do khác");
  });
  it("nhận ra lỗi trigger", () => {
    expect(isBlacklistError({ message: "EVENT_REGISTRATION_BLACKLISTED" })).toBe(true);
    expect(isBlacklistError({ message: "EVENT_REGISTRATION_LIMIT_REACHED" })).toBe(false);
    expect(isBlacklistError(null)).toBe(false);
  });
});
