/** Cross Mentoring (VAM00061) — phần thuần. Luật ép ở database được kiểm trong cross-mentoring-sql.test.ts. */
import { describe, expect, it } from "vitest";
import {
  canPickCrossRegistration,
  crossFinalizeProblems,
  crossGroupActions,
  crossGroupCode,
  crossMonthKey,
  crossQuota,
  crossQuotaFullMessage,
  crossRegistrationState,
  parseCrossRpcError,
  suggestCrossFields
} from "@/lib/cross-mentoring-core";
import { canManageCrossFields, canManageCrossMentoring, canOverrideCrossQuota } from "@/lib/permissions";

describe("mã nhóm và thao tác theo trạng thái", () => {
  it("mã đệm 4 chữ số, quá 9999 không bị cắt", () => {
    expect([1, 42, 9999, 10000].map(crossGroupCode)).toEqual(["UEHCRM0001", "UEHCRM0042", "UEHCRM9999", "UEHCRM10000"]);
  });

  it("đúng bảng trạng thái mục 6 của đặc tả", () => {
    expect(crossGroupActions("draft")).toContain("delete");
    expect(crossGroupActions("draft")).not.toContain("send_mail");
    expect(crossGroupActions("finalized")).toEqual(["edit_members", "edit_field", "edit_mentor", "send_mail", "delete"]);
    expect(crossGroupActions("sent")).toEqual(["edit_members", "send_mail", "cancel"]);
    expect(crossGroupActions("cancelled")).toEqual([]);
  });

  it("đã có thư đi mà chưa đủ: hủy chứ không xóa, khóa Mentor và lĩnh vực, vẫn gửi lại được", () => {
    const actions = crossGroupActions("finalized", true);
    expect(actions).toEqual(["edit_members", "send_mail", "cancel"]);
  });

  it("báo đủ mọi điều kiện còn thiếu khi chốt", () => {
    expect(crossFinalizeProblems({ memberCount: 0, hasMentor: false, field: " " })).toHaveLength(3);
    expect(crossFinalizeProblems({ memberCount: 5, hasMentor: true, field: "Nhân sự", overLimitReason: " " })).toEqual([
      "quá 4 mentee mà chưa ghi lý do (đang có 5)"
    ]);
    expect(crossFinalizeProblems({ memberCount: 5, hasMentor: true, field: "Nhân sự", overLimitReason: "Cùng nhu cầu" })).toEqual([]);
    for (const memberCount of [1, 2, 3, 4]) {
      expect(crossFinalizeProblems({ memberCount, hasMentor: true, field: "Nhân sự" })).toEqual([]);
    }
  });
});

describe("trạng thái đăng ký", () => {
  const submittedAt = "2026-12-01T03:00:00Z";
  const after = (days: number, ms = 0) => Date.parse(submittedAt) + days * 86400000 + ms;

  it("quá 14 ngày mới là Chờ lâu", () => {
    expect(crossRegistrationState({ submittedAt, groupStatus: null }, after(14))).toBe("waiting");
    expect(crossRegistrationState({ submittedAt, groupStatus: null }, after(14, 1))).toBe("long_waiting");
  });

  it("nhóm nháp vẫn là Chờ gom, chốt rồi mới là Đã vào nhóm", () => {
    expect(crossRegistrationState({ submittedAt, groupStatus: "draft" }, after(1))).toBe("waiting");
    for (const groupStatus of ["finalized", "sent", "cancelled"] as const) {
      expect(crossRegistrationState({ submittedAt, groupStatus }, after(30))).toBe("grouped");
    }
  });

  it("không chọn đăng ký đang ở nhóm nháp khác hoặc hồ sơ đã bị xoá; chưa có hồ sơ thì chọn được", () => {
    expect(canPickCrossRegistration({ groupStatus: "draft", personId: "p", hadProfile: true })).toBe(false);
    expect(canPickCrossRegistration({ groupStatus: null, personId: null, hadProfile: true })).toBe(false);
    expect(canPickCrossRegistration({ groupStatus: null, personId: null, hadProfile: false })).toBe(true);
  });
});

describe("hạn mức mentor", () => {
  it("tháng tính theo giờ Việt Nam", () => {
    expect(crossMonthKey("2026-12-31T16:59:59Z")).toBe("2026-12-01");
    expect(crossMonthKey("2026-12-31T17:00:00Z")).toBe("2027-01-01");
  });

  it("đủ là khóa, kể cả khi mentor giảm số tối đa sau khi đã nhận", () => {
    expect(crossQuota(1, 2)).toMatchObject({ full: false, label: "1/2" });
    expect(crossQuota(2, 1).full).toBe(true);
    expect(crossQuotaFullMessage(crossQuota(1, 1))).toBe("Mentor này đã nhận đủ 1/1 nhóm trong tháng.");
  });

  it("Core Team quản lý được nhưng không vượt hạn mức", () => {
    expect([canManageCrossMentoring("core_team"), canOverrideCrossQuota("core_team")]).toEqual([true, false]);
    expect([canManageCrossMentoring("admin"), canOverrideCrossQuota("admin")]).toEqual([true, true]);
    for (const role of ["support_team", "reviewer", "viewer", null]) {
      expect([canManageCrossMentoring(role), canOverrideCrossQuota(role)]).toEqual([false, false]);
    }
  });
});

it("danh mục lĩnh vực: chỉ Admin sửa", () => {
  expect(["super_admin", "admin", "core_team", "viewer", null].map(canManageCrossFields)).toEqual([true, true, false, false, false]);
});

describe("gợi ý lĩnh vực và lỗi", () => {
  it("ngành nhiều người chọn lên trước", () => {
    expect(suggestCrossFields([{ industry: "Nhân sự" }, { industry: "Marketing" }, { industry: null }, { industry: "Marketing" }]))
      .toEqual(["Marketing", "Nhân sự"]);
  });

  it("chỉ hiện lỗi nghiệp vụ, lỗi database khác không lộ ra", () => {
    expect(parseCrossRpcError({ message: "CROSS_QUOTA_CONFIRM: Vẫn gán?" })).toEqual({
      code: "CROSS_QUOTA_CONFIRM", message: "Vẫn gán?", needsQuotaConfirm: true, needsOverLimitReason: false
    });
    expect(parseCrossRpcError({ message: "CROSS_OVER_LIMIT_REASON: x" }).needsOverLimitReason).toBe(true);
    const other = parseCrossRpcError({ message: 'duplicate key violates "cross_groups_code_key"' });
    expect(other.code).toBe("UNKNOWN");
    expect(other.message).not.toContain("cross_groups");
  });
});
