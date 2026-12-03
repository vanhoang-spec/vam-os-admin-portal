import { describe, expect, it } from "vitest";
import { checkFormAgainstRoster, describeCandidate, type FormSubmission, type RosterPerson } from "@/lib/form-roster-check-core";

const person = (personId: string, name: string, emails: string[], phones: string[], roles: RosterPerson["roles"] = ["mentee"]): RosterPerson => ({
  personId,
  name,
  emails,
  phones,
  roles
});
const sub = (responseId: string, name: string, emails: string[] = [], phones: string[] = []): FormSubmission => ({
  responseId,
  createdAt: `2026-11-0${responseId.slice(-1)}T00:00:00Z`,
  name,
  emails,
  phones
});

const people = [
  person("a", "Nguyễn Văn An", ["an@x.test"], ["0900000001"]),
  person("b", "Trần Thị Bình", ["binh@x.test"], ["0900000002"]),
  person("c", "Trần Thị Bình", ["binh2@x.test"], []),
  person("d", "Lê Chi", ["chi@x.test", "shared@x.test"], ["0900000004"]),
  person("e", "Phạm Dũng", ["shared@x.test"], []),
  person("m", "Mentor Một", ["mentor@x.test"], [], ["mentor"])
];

describe("checkFormAgainstRoster — Cần xem xét (VAM00040)", () => {
  const result = checkFormAgainstRoster({
    role: "mentee",
    people,
    submissions: [
      sub("r1", "An", ["AN@x.test"]),
      sub("r2", "Nguyen Van An", ["khac@x.test"]),
      sub("r3", "Tran Thi Binh", ["moi@x.test"], ["0911111111"]),
      sub("r4", "Ai Đó", ["shared@x.test"]),
      sub("r5", "Người Lạ", ["la@x.test"]),
      sub("r6", "Mentor Một", ["mentor@x.test"]),
      sub("r7", "Khác Tên", [], ["0900000004"])
    ]
  });

  it("giữ nguyên khớp chắc chắn theo email / SĐT", () => {
    expect(new Set(result.submitted.map((e) => e.person.personId))).toEqual(new Set(["a", "d"]));
    expect(result.submitted.find((e) => e.person.personId === "a")?.matchedBy).toBe("email");
    expect(result.submitted.find((e) => e.person.personId === "d")?.matchedBy).toBe("phone");
  });

  it("chỉ trùng họ tên (một người) → Cần xem xét, không vào đã nộp", () => {
    const r2 = result.review.find((r) => r.submission.responseId === "r2")!;
    expect(r2.candidates.map((c) => c.person.personId)).toEqual(["a"]);
    expect(r2.candidates[0]).toMatchObject({ name: "khop", email: "khac", phone: "thieu" });
    expect(result.submitted.flatMap((e) => e.submissions.map((s) => s.responseId))).not.toContain("r2");
  });

  it("trùng họ tên nhiều người → liệt kê đủ, không chọn một", () => {
    const r3 = result.review.find((r) => r.submission.responseId === "r3")!;
    expect(r3.candidates.map((c) => c.person.personId).sort()).toEqual(["b", "c"]);
    expect(r3.candidates.find((c) => c.person.personId === "b")).toMatchObject({ name: "khop", email: "khac", phone: "khac" });
    expect(r3.candidates.find((c) => c.person.personId === "c")).toMatchObject({ name: "khop", email: "khac", phone: "thieu" });
    expect(notSubmittedIds()).toEqual(expect.arrayContaining(["b", "c"]));
  });

  it("email trùng nhiều người → Cần xem xét với mọi ứng viên", () => {
    const r4 = result.review.find((r) => r.submission.responseId === "r4")!;
    expect(r4.candidates.map((c) => c.person.personId).sort()).toEqual(["d", "e"]);
    expect(r4.candidates.every((c) => c.email === "khop" && c.name === "khac")).toBe(true);
    expect(describeCandidate(r4.candidates[0])).toMatch(/họ tên khác, email khớp, SĐT thiếu/);
  });

  it("không trùng gì → ngoài danh sách; trùng vai kia → ngoài danh sách kèm ghi chú", () => {
    expect(result.outsiders.map((o) => o.submission.responseId).sort()).toEqual(["r5", "r6"]);
    expect(result.outsiders.find((o) => o.submission.responseId === "r6")?.note).toMatch(/mentor/);
    expect(result.review.map((r) => r.submission.responseId).sort()).toEqual(["r2", "r3", "r4"]);
  });

  function notSubmittedIds() {
    return result.notSubmitted.map((p) => p.personId);
  }
});
