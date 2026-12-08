/** VAM00048: kiểm danh sách trước khi xoá mềm hàng loạt (thuần). */
import { describe, expect, it } from "vitest";
import { BULK_DELETE_MAX, bulkDeleteMessage, checkBeforeDelete, parseConfirmedRecaps } from "@/lib/recap-bulk-delete-core";
import { canBulkDeleteRecap } from "@/lib/permissions";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("parseConfirmedRecaps", () => {
  it("bỏ trùng, giữ dấu thời gian", () => {
    const r = parseConfirmedRecaps([{ id: id(1), updatedAt: "2026-12-01T00:00:00+00:00" }, { id: id(1), updatedAt: "x" }, { id: id(2) }]);
    expect(r).toEqual({ ok: true, items: [{ id: id(1), updatedAt: "2026-12-01T00:00:00+00:00" }, { id: id(2), updatedAt: null }] });
  });
  it("từ chối rỗng, id lạ, không phải mảng, vượt trần", () => {
    expect(parseConfirmedRecaps([]).ok).toBe(false);
    expect(parseConfirmedRecaps([{ id: "1 or 1=1" }]).ok).toBe(false);
    expect(parseConfirmedRecaps("abc").ok).toBe(false);
    expect(parseConfirmedRecaps(Array.from({ length: BULK_DELETE_MAX + 1 }, (_, i) => ({ id: id(i) }))).ok).toBe(false);
  });
});

describe("checkBeforeDelete", () => {
  it("chỉ xoá dòng còn khớp đúng bản đã xác nhận", () => {
    const t = "2026-12-01T10:00:00.123+00:00";
    const r = checkBeforeDelete(
      [{ id: id(1), updatedAt: t }, { id: id(2), updatedAt: t }, { id: id(3), updatedAt: t }, { id: id(4), updatedAt: t }],
      [
        { id: id(1), status: "submitted", updatedAt: "2026-12-01T10:00:00.123Z", seasonId: "s" },
        { id: id(2), status: "deleted", updatedAt: t, seasonId: "s" },
        { id: id(3), status: "submitted", updatedAt: "2026-12-02T00:00:00+00:00", seasonId: "s" }
      ]
    );
    expect(r.ready.map((x) => x.id)).toEqual([id(1)]);
    expect(r.alreadyDeleted).toEqual([id(2)]);
    expect(r.changed).toEqual([id(3)]);
    expect(r.missing).toEqual([id(4)]);
  });
});

describe("bulkDeleteMessage + quyền", () => {
  it("không báo xoá toàn bộ khi còn sót", () => {
    expect(bulkDeleteMessage({ requested: 3, deleted: 3, failed: 0, skipped: 0 })).toBe("Đã xoá 3 recap đã chọn.");
    const partial = bulkDeleteMessage({ requested: 3, deleted: 1, failed: 1, skipped: 1 });
    expect(partial).toContain("1/3");
    expect(partial).toContain("không thành công");
    expect(partial).not.toContain("đã chọn.");
  });
  it("chỉ admin, super_admin", () => {
    expect(["super_admin", "admin", "core_team", "support_team", "viewer", null].map((r) => canBulkDeleteRecap(r))).toEqual([true, true, false, false, false, false]);
  });
});
