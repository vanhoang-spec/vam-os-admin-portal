import { describe, expect, it } from "vitest";
import {
  DEFAULT_GROUP_FILTER, EMPTY_MENTEE_FILTER, EMPTY_MENTOR_FILTER, crossExportRow, crossLogEntry, crossMentorRelevance, crossPickProblem, crossStats,
  crossThisMonth, filterCrossGroups, filterCrossMentees, filterCrossMentors
} from "@/lib/cross-mentoring-view-core";
import { group, mentee, mentor } from "./support/cross-board";

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("lọc đăng ký mentee", () => {
  it("ví dụ 5.5 của đặc tả: VÀ giữa các bộ lọc, HOẶC trong một bộ lọc, Online kèm Linh hoạt", () => {
    const M = "Marketing – Truyền thông";
    const rows = [
      mentee("a", { industry: M, topics: ["CV và phỏng vấn"], format: "Online" }),
      mentee("b", { industry: M, topics: ["Thực tập và việc làm", "Kỹ năng mềm"], format: "Linh hoạt" }),
      mentee("c", { industry: M, topics: ["CV và phỏng vấn"], format: "Offline" }),
      mentee("d", { industry: M, topics: ["Kỹ năng mềm"], format: "Online" }),
      mentee("e", { industry: "Nhân sự", topics: ["CV và phỏng vấn"], format: "Online" })
    ];
    expect(ids(filterCrossMentees(rows, { ...EMPTY_MENTEE_FILTER, industry: [M], topics: ["CV và phỏng vấn", "Thực tập và việc làm"], format: ["Online"] }))).toEqual(["a", "b"]);
  });

  it("tìm không dấu theo tên, mã, email; Chờ lâu lên đầu rồi tới người gửi trước", () => {
    const rows = [
      mentee("moi", { name: "Nguyễn Đức A", submittedAt: "2026-12-20T00:00:00Z" }),
      mentee("cu", { name: "NGUYEN B", submittedAt: "2026-12-15T00:00:00Z" }),
      mentee("lau", { name: "Nguyễn C", state: "long_waiting", submittedAt: "2026-12-01T00:00:00Z" }),
      mentee("khac", { name: "Trần D", code: "MT01" })
    ];
    expect(ids(filterCrossMentees(rows, { ...EMPTY_MENTEE_FILTER, search: "nguyen" }))).toEqual(["lau", "cu", "moi"]);
    expect(ids(filterCrossMentees(rows, { ...EMPTY_MENTEE_FILTER, search: "duc" }))).toEqual(["moi"]);
    expect(ids(filterCrossMentees(rows, { ...EMPTY_MENTEE_FILTER, search: "mt01" }))).toEqual(["khac"]);
  });
});

describe("lọc và xếp mentor", () => {
  it("liên quan lĩnh vực trước, rồi còn nhiều chỗ hơn, rồi tên", () => {
    const rows = [
      mentor("khong", { industries: ["Nhân sự"], max: 2 }),
      mentor("chuyen-sau", { industries: ["Khác"], expertise: "Digital Marketing" }),
      mentor("dung-1", { industries: ["Marketing – Truyền thông"], name: "B" }),
      mentor("dung-2", { industries: ["Marketing – Truyền thông"], max: 2, name: "C" }),
      mentor("dung-0", { industries: ["Marketing – Truyền thông"], name: "A" })
    ];
    expect(ids(filterCrossMentors(rows, EMPTY_MENTOR_FILTER, "Marketing – Truyền thông"))).toEqual(["dung-2", "dung-0", "dung-1", "chuyen-sau", "khong"]);
  });

  it("một phần tên ngành phải khớp trọn chữ, không khớp giữa chữ", () => {
    const at = (expertise: string) => crossMentorRelevance({ industries: [], industryOther: "", expertise, topics: "" }, "Data – BI – Phân tích");
    expect(at("Power BI")).toBe(1);
    expect(at("Ambition coaching")).toBe(0);
  });

  it("còn chỗ / đã đủ, số nhóm tối đa, và Khác tìm cả ngành tự ghi", () => {
    const rows = [mentor("du", { used: 1 }), mentor("con", { used: 1, max: 2 }), mentor("khac", { industries: ["Khác"], industryOther: "Luật" })];
    expect(ids(filterCrossMentors(rows, { ...EMPTY_MENTOR_FILTER, room: "full" }))).toEqual(["du"]);
    expect(ids(filterCrossMentors(rows, { ...EMPTY_MENTOR_FILTER, room: "open", max: "2" }))).toEqual(["con"]);
    expect(ids(filterCrossMentors(rows, { ...EMPTY_MENTOR_FILTER, search: "luat" }))).toEqual([]);
    expect(ids(filterCrossMentors(rows, { ...EMPTY_MENTOR_FILTER, industries: ["Khác"], search: "luat" }))).toEqual(["khac"]);
  });
});

describe("bảng nhóm", () => {
  // 17:30 UTC ngày 30/11 đã là 01/12 ở Việt Nam.
  const rows = [
    group("1", { createdAt: "2026-11-30T16:30:00Z", memberNames: ["Lê Ánh"] }),
    group("2", { createdAt: "2026-11-30T17:30:00Z", mentorName: "Trần Bình" }),
    group("3", { status: "cancelled", createdAt: "2026-12-10T00:00:00Z" })
  ];
  const NOW = Date.parse("2026-12-26T00:00:00Z");

  it("mặc định ẩn Đã hủy, mới tạo lên trước; tìm theo tên mentee và mentor", () => {
    expect(ids(filterCrossGroups(rows, DEFAULT_GROUP_FILTER))).toEqual(["2", "1"]);
    expect(ids(filterCrossGroups(rows, { ...DEFAULT_GROUP_FILTER, search: "anh" }))).toEqual(["1"]);
    expect(ids(filterCrossGroups(rows, { ...DEFAULT_GROUP_FILTER, search: "tran" }))).toEqual(["2"]);
  });

  it("Tháng này và ô số liệu tính theo giờ Việt Nam", () => {
    expect(crossThisMonth(NOW)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(ids(filterCrossGroups(rows, { ...DEFAULT_GROUP_FILTER, ...crossThisMonth(NOW) }))).toEqual(["2"]);
    const stats = crossStats(
      {
        groups: rows,
        mentees: [mentee("a"), mentee("b", { state: "long_waiting" }), mentee("c", { state: "grouped" })],
        mentors: [mentor("x", { personId: "p" }), mentor("y", { personId: "p" }), mentor("z", { used: 1 }), mentor("t", { profile: "deleted" })]
      },
      NOW
    );
    expect(stats).toEqual({ groupsThisMonth: 2, waiting: 2, longWaiting: 1, openMentors: 1 });
  });

  it("dòng Excel: ngày Việt Nam, tên mentee, nhãn trạng thái", () => {
    expect(crossExportRow(group("2", { createdAt: "2026-11-30T17:30:00Z", memberIds: ["a", "b"], memberNames: ["A", "B"], mentorName: "M" }))).toEqual([
      "UEHCRM0002", "Nhân sự", 2, "A\nB", "M", "Core", "01/12/2026", "Nháp"
    ]);
  });
});

describe("chọn mentee vào nhóm", () => {
  it("chặn đăng ký ở nhóm khác, hồ sơ đã xóa, và cùng một người; nhóm đang sửa thì được", () => {
    expect(crossPickProblem(mentee("a"), [], null)).toBeNull();
    expect(crossPickProblem(mentee("a", { groupId: "g2", groupCode: "UEHCRM0002" }), [], "g1")).toContain("UEHCRM0002");
    expect(crossPickProblem(mentee("a", { groupId: "g1", groupCode: "UEHCRM0001" }), [], "g1")).toBeNull();
    expect(crossPickProblem(mentee("a", { profile: "deleted" }), [], null)).toContain("đã xóa");
    expect(crossPickProblem(mentee("a", { personId: "p" }), [mentee("b", { personId: "p" })], null)).toContain("đăng ký khác");
    expect(crossPickProblem(mentee("a"), [mentee("b")], null)).toBeNull();
  });
});

describe("lịch sử", () => {
  it("đổi thành viên nêu tên người thêm, người bỏ và lý do", () => {
    const m = (id: string) => ({ registration_id: id, full_name: `Bạn ${id}` });
    expect(
      crossLogEntry({ id: 7, action: "change_members", actor_name: "Core", note: "Xin rút", created_at: "t", before: { members: [m("1"), m("2")] }, after: { members: [m("2"), m("3")] } })
    ).toEqual({ id: "7", at: "t", actor: "Core", title: "Đổi thành viên", details: ["Thêm: Bạn 3", "Bỏ: Bạn 1"], note: "Xin rút" });
  });
});
