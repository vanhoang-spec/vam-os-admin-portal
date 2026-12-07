/** VAM00050: lọc Cộng đồng VAM theo mùa + trạng thái tham gia (thuần). */
import { describe, expect, it } from "vitest";
import { filterPeopleBySeason, seasonOptions, statusOptions, type MembershipRow } from "@/lib/people-season-filter-core";

const m = (person_id: string, season_id: string, role: string, status: string): MembershipRow => ({ person_id, season_id, role, status });
const memberships = [
  m("a", "s11", "mentee", "completed"),
  m("a", "s12", "mentor", "active"),
  m("b", "s12", "mentee", "withdrawn"),
  m("c", "s12", "mentee", "active"),
  m("d", "s12", "reviewer", "active")
];
const seasons = [
  { id: "s11", code: "UEHM-S11", name: "Season 11" },
  { id: "s12", code: "UEHM-S12", name: "Season 12" },
  { id: "s13", code: "UEHM-S13", name: "Season 13" }
];
const people = ["a", "b", "c", "d", "e"].map((id) => ({ id }));

describe("VAM00050", () => {
  it("chỉ mùa có dữ liệu, mới nhất trước, đếm người", () => {
    expect(seasonOptions(memberships, seasons)).toEqual([
      { value: "UEHM-S12", label: "Season 12", count: 4 },
      { value: "UEHM-S11", label: "Season 11", count: 1 }
    ]);
  });

  it("trạng thái theo đúng mùa, chỉ mentor/mentee, nhãn như hồ sơ", () => {
    expect(statusOptions(memberships, null)).toEqual([]);
    const s12 = statusOptions(memberships, "s12");
    expect(s12.map((o) => o.value)).toEqual(["mentee:active", "mentee:withdrawn", "mentor:active"]);
    expect(s12.find((o) => o.value === "mentee:withdrawn")?.label).toBe("Mentee · Không tham dự · đã rút khỏi chương trình");
    expect(statusOptions(memberships, "s11").map((o) => o.value)).toEqual(["mentee:completed"]);
  });

  it("không chọn mùa giữ cả danh sách; chọn mùa / trạng thái thì lọc", () => {
    const ids = (seasonId: string | null, status = "") => filterPeopleBySeason(people, memberships, { seasonId, status }).map((p) => p.id);
    expect(ids(null)).toEqual(["a", "b", "c", "d", "e"]);
    expect(ids("s12")).toEqual(["a", "b", "c", "d"]);
    expect(ids("s12", "mentee:active")).toEqual(["c"]);
    expect(ids("s11", "mentee:active")).toEqual([]);
  });
});
