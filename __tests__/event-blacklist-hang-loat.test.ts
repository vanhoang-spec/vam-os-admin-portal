import { describe, expect, it } from "vitest";
import {
  absenceRuleFor,
  attendanceOutcome,
  BULK_BLACKLIST_MAX,
  CONFIRM_RULE_SINCE,
  DEFAULT_BLACKLIST_REASON,
  effectiveSetting,
  parseBulkBlacklistItems,
  type BlacklistEvent
} from "@/lib/event-blacklist-core";

const NOW = new Date("2026-12-16T00:00:00Z");
const past: BlacklistEvent = {
  id: "e",
  starts_at: "2026-12-10T10:00:00Z",
  ends_at: "2026-12-10T12:00:00Z",
  status: "active"
};
const old: BlacklistEvent = {
  id: "o",
  starts_at: "2025-03-01T10:00:00Z",
  ends_at: "2025-03-01T12:00:00Z",
  status: "active"
};
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);

describe("absenceRuleFor: quy tắc vắng theo giai đoạn", () => {
  it("event tạo sau mốc Confirm và có form Confirm → đã Confirm mà không check-in", () => {
    expect(absenceRuleFor("2026-12-08T03:00:00Z", true)).toBe("confirmed");
    expect(absenceRuleFor(CONFIRM_RULE_SINCE, true)).toBe("confirmed");
  });
  it("event tạo trước mốc → đã đăng ký mà không check-in, kể cả khi gắn form Confirm sau", () => {
    expect(absenceRuleFor("2026-12-07T16:59:59Z", true)).toBe("registered");
    expect(absenceRuleFor("2026-10-01T00:00:00Z", false)).toBe("registered");
  });
  it("event tạo sau mốc nhưng không có form Confirm → vẫn theo đăng ký (không ai Confirm được)", () => {
    expect(absenceRuleFor("2026-12-14T00:00:00Z", false)).toBe("registered");
  });
  it("thiếu giờ tạo thì không đoán là sau mốc", () => {
    expect(absenceRuleFor(null, true)).toBe("registered");
  });
});

describe("attendanceOutcome theo quy tắc Confirm", () => {
  it("quy tắc Confirm: đã Confirm mà không check-in = vắng", () => {
    expect(
      attendanceOutcome(
        {
          registration_status: "registered",
          event_confirmed_at: "2026-12-09T00:00:00Z"
        },
        past,
        NOW,
        "confirmed"
      )
    ).toBe("absent");
  });
  it("quy tắc Confirm: đăng ký mà chưa Confirm thì không tính vắng", () => {
    expect(attendanceOutcome({ registration_status: "registered", event_confirmed_at: null }, past, NOW, "confirmed")).toBe("not_counted");
  });
  it("quy tắc Confirm: đã Confirm và check-in = tham dự", () => {
    expect(
      attendanceOutcome(
        {
          registration_status: "registered",
          event_confirmed_at: "2026-12-09T00:00:00Z",
          checked_in_at: "2026-12-10T10:05:00Z"
        },
        past,
        NOW,
        "confirmed"
      )
    ).toBe("attended");
  });
  it("quy tắc Confirm: đã Confirm rồi huỷ thì không tính vắng", () => {
    expect(
      attendanceOutcome(
        {
          registration_status: "cancelled",
          event_confirmed_at: "2026-12-09T00:00:00Z"
        },
        past,
        NOW,
        "confirmed"
      )
    ).toBe("not_counted");
  });
  it("quy tắc đăng ký (mặc định): chưa Confirm vẫn tính vắng như trước", () => {
    expect(attendanceOutcome({ registration_status: "registered" }, past, NOW)).toBe("absent");
    expect(attendanceOutcome({ registration_status: "registered" }, past, NOW, "registered")).toBe("absent");
  });
  it("event cũ hơn 90 ngày vẫn tính vắng (không giới hạn cửa sổ)", () => {
    expect(attendanceOutcome({ registration_status: "registered" }, old, NOW)).toBe("absent");
  });
});

describe("effectiveSetting: thiết lập chung và riêng", () => {
  const common = { blockedCount: "2", reason: "Chung" };
  it("không sửa riêng thì dùng chung", () => {
    expect(effectiveSetting(common, undefined)).toEqual({
      blockedCount: "2",
      reason: "Chung"
    });
    expect(effectiveSetting(common, { blockedCount: " ", reason: "" })).toEqual({ blockedCount: "2", reason: "Chung" });
  });
  it("sửa riêng từng ô độc lập", () => {
    expect(effectiveSetting(common, { blockedCount: "5" })).toEqual({
      blockedCount: "5",
      reason: "Chung"
    });
    expect(effectiveSetting(common, { reason: "Riêng" })).toEqual({
      blockedCount: "2",
      reason: "Riêng"
    });
  });
});

describe("parseBulkBlacklistItems", () => {
  it("hợp lệ: chuẩn hoá số, lý do trống lấy mặc định, bỏ trùng", () => {
    const parsed = parseBulkBlacklistItems(
      [
        { registrationId: ID(1), blockedCount: "3", reason: " Lý do " },
        { registrationId: ID(2), blockedCount: "1", reason: "" },
        { registrationId: ID(1), blockedCount: "9", reason: "x" }
      ],
      isId
    );
    expect(parsed).toEqual({
      ok: true,
      items: [
        { registrationId: ID(1), blockedCount: 3, reason: "Lý do" },
        {
          registrationId: ID(2),
          blockedCount: 1,
          reason: DEFAULT_BLACKLIST_REASON
        }
      ]
    });
  });
  it("một ô sai thì từ chối cả lượt", () => {
    expect(
      parseBulkBlacklistItems(
        [
          { registrationId: ID(1), blockedCount: "2" },
          { registrationId: ID(2), blockedCount: "0" }
        ],
        isId
      ).ok
    ).toBe(false);
    expect(parseBulkBlacklistItems([{ registrationId: "khong-phai-id", blockedCount: "1" }], isId).ok).toBe(false);
  });
  it("rỗng, không phải mảng, quá giới hạn đều bị từ chối", () => {
    expect(parseBulkBlacklistItems([], isId).ok).toBe(false);
    expect(parseBulkBlacklistItems("x", isId).ok).toBe(false);
    const many = Array.from({ length: BULK_BLACKLIST_MAX + 1 }, (_, i) => ({
      registrationId: ID(i),
      blockedCount: "1"
    }));
    expect(parseBulkBlacklistItems(many, isId).ok).toBe(false);
  });
});
