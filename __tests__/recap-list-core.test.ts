/** VAM00043 phần 2: danh sách toàn bộ recap — lọc, đếm nhóm, phân trang (thuần). */
import { describe, expect, it } from "vitest";
import { filterRecapList, meetingGroupOf, paginate, parseRecapListParams, type RecapListRow } from "@/lib/recap-list-core";

const row = (id: string, over: Partial<RecapListRow> = {}): RecapListRow => ({
  id,
  meeting_date: "2026-10-01",
  meeting_month: "2026-10",
  meeting_type: "1on1_primary",
  status: "submitted",
  searchText: "",
  ...over
});

describe("meetingGroupOf", () => {
  it("map theo chuẩn hoá, rỗng là Mentoring, lạ là Khác", () => {
    expect(meetingGroupOf("1on1_primary")).toBe("mentoring");
    expect(meetingGroupOf("")).toBe("mentoring");
    expect(meetingGroupOf(null)).toBe("mentoring");
    expect(meetingGroupOf("1on1_cross")).toBe("cross");
    expect(meetingGroupOf("group")).toBe("training");
    expect(meetingGroupOf("group_training")).toBe("training");
    expect(meetingGroupOf("online")).toBe("khac");
    expect(meetingGroupOf("offline")).toBe("khac");
    expect(meetingGroupOf("unknown")).toBe("khac");
    expect(meetingGroupOf("xyz-la")).toBe("khac");
  });
});

describe("filterRecapList", () => {
  const rows = [
    row("a", { searchText: "Nguyễn Văn Đạt UEHE0001", meeting_type: "1on1_primary" }),
    row("b", { searchText: "Trần Thị B", meeting_type: "1on1_cross", status: "needs_review" }),
    row("c", { searchText: "Lê C", meeting_type: "group", meeting_month: "2026-11" }),
    row("d", { searchText: "Nguyen Van Dat khac", meeting_type: "online" })
  ];

  it("không chọn gì = tất cả, đếm đủ nhóm", () => {
    const r = filterRecapList(rows, { q: "", months: [], statuses: [], groups: [] });
    expect(r.rows.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
    expect(r.groupCounts).toEqual({ mentoring: 1, cross: 1, training: 1, khac: 1 });
  });

  it("tìm không dấu trên toàn bộ dữ liệu", () => {
    const r = filterRecapList(rows, { q: "nguyen van dat", months: [], statuses: [], groups: [] });
    expect(r.rows.map((x) => x.id)).toEqual(["a", "d"]);
  });

  it("đếm nhóm tính theo điều kiện còn lại, không theo chính bộ lọc nhóm", () => {
    const r = filterRecapList(rows, { q: "dat", months: [], statuses: [], groups: ["khac"] });
    expect(r.rows.map((x) => x.id)).toEqual(["d"]);
    expect(r.groupCounts).toEqual({ mentoring: 1, cross: 0, training: 0, khac: 1 });
  });

  it("chọn nhiều nhóm, kết hợp tháng và trạng thái", () => {
    expect(filterRecapList(rows, { q: "", months: [], statuses: [], groups: ["cross", "training"] }).rows.map((x) => x.id)).toEqual(["b", "c"]);
    expect(filterRecapList(rows, { q: "", months: ["2026-10"], statuses: ["needs_review"], groups: [] }).rows.map((x) => x.id)).toEqual(["b"]);
  });
});

describe("paginate + parse", () => {
  it("cắt trang và kẹp số trang", () => {
    const items = Array.from({ length: 120 }, (_, i) => i);
    expect(paginate(items, 3, 50)).toEqual({ items: items.slice(100), page: 3, pageCount: 3 });
    expect(paginate(items, 9, 50).page).toBe(3);
    expect(paginate([], 1, 50)).toEqual({ items: [], page: 1, pageCount: 1 });
  });

  it("đọc tham số nhiều giá trị, bỏ nhóm lạ", () => {
    expect(parseRecapListParams({ q: " Đạt ", group: ["cross", "bad"], status: "submitted", month: ["2026-10"], page: "2" })).toEqual({
      q: "Đạt", groups: ["cross"], statuses: ["submitted"], months: ["2026-10"], page: 2
    });
    expect(parseRecapListParams(undefined).page).toBe(1);
  });
});
