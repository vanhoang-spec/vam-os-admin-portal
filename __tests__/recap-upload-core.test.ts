/**
 * VAM00042 — upload recap hàng loạt: đọc bảng, đổi ngày/hình thức, nghi trùng, chọn dòng ghi.
 * Dữ liệu đều giả.
 */
import { describe, expect, it } from "vitest";
import {
  evaluateRecapUpload,
  facebookLinkKey,
  keepDecisionValue,
  parseKeepDecisions,
  parseRecapPostedDate,
  parseRecapUploadTable,
  recapFormToMeetingType,
  recapTableFingerprint,
  selectRowsToInsert,
  type RecapUploadContext,
  type RecapUploadRow
} from "@/lib/recap-upload-core";

const HEADER = "1\tSTT\tThời gian đăng\tMã code Mentee\tHình thức mentoring\tTên Mentor\tTên Mentee\tNội dung bài đăng\tLink Facebook";

function row(over: Partial<RecapUploadRow> & { excelRow: number }): RecapUploadRow {
  return {
    postedAt: "15/11/2026 20:30",
    menteeCode: "ME01",
    form: "Mentoring",
    mentorName: "Mentor Một",
    menteeName: "Mentee Một",
    content: "Nội dung",
    link: `https://www.facebook.com/groups/g/posts/${over.excelRow}`,
    ...over
  };
}

const context: RecapUploadContext = {
  matches: [
    { id: "m1", mentorPersonId: "p-mentor1", menteePersonId: "p-mentee1", status: "active" },
    { id: "m2", mentorPersonId: "p-mentor2", menteePersonId: "p-mentee2", status: "active" },
    { id: "m3a", mentorPersonId: "p-mentor1", menteePersonId: "p-mentee3", status: "active" },
    { id: "m3b", mentorPersonId: "p-mentor2", menteePersonId: "p-mentee3", status: "active" }
  ],
  people: [
    { id: "p-mentor1", fullName: "Mentor Một", memberCode: "MT01" },
    { id: "p-mentor2", fullName: "Mentor Hai", memberCode: "MT02" },
    { id: "p-mentee1", fullName: "Mentee Một", memberCode: "ME01" },
    { id: "p-mentee2", fullName: "Mentee Hai", memberCode: "ME02" },
    { id: "p-mentee3", fullName: "Mentee Ba", memberCode: "ME03" },
    { id: "p-mentee9", fullName: "Mentee Lẻ", memberCode: "ME09" }
  ],
  legacyMenteeCodes: [{ code: "OLD-02", personId: "p-mentee2" }],
  existingRecaps: [
    { id: "r-old", matchId: "m2", mentorPersonId: "p-mentor2", menteePersonId: "p-mentee2", meetingDate: "2026-11-10", postedDate: null, recapUrl: "https://m.facebook.com/groups/g/posts/999/?mibextid=abc" }
  ]
};

describe("parseRecapUploadTable", () => {
  it("đọc theo tên cột (không theo vị trí), giữ số dòng Excel", () => {
    const table = [
      "1\tLink Facebook\tTHOI GIAN DANG\tMã code Mentee\tHình thức Mentoring\tTên mentor\tTên mentee\tNội dung bài đăng",
      "3\thttps://facebook.com/x/1\t15/11/2026\tME01\tMentoring\tA\tB\tC"
    ].join("\n");
    const parsed = parseRecapUploadTable(table);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows).toEqual([
      { excelRow: 3, postedAt: "15/11/2026", menteeCode: "ME01", form: "Mentoring", mentorName: "A", menteeName: "B", content: "C", link: "https://facebook.com/x/1" }
    ]);
  });

  it("thiếu cột bắt buộc thì từ chối cả file và nêu tên cột", () => {
    const parsed = parseRecapUploadTable("1\tSTT\tThời gian đăng\tMã code Mentee");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.message).toContain("Link Facebook");
    expect(parsed.message).toContain("Hình thức mentoring");
  });

  it("file chỉ có tiêu đề cho ra không dòng nào", () => {
    const parsed = parseRecapUploadTable(HEADER);
    expect(parsed).toEqual({ ok: true, rows: [] });
  });
});

describe("parseRecapPostedDate", () => {
  it("dd/mm/yyyy, kèm giờ, yyyy-mm-dd", () => {
    expect(parseRecapPostedDate("05/11/2026")).toBe("2026-11-05");
    expect(parseRecapPostedDate("5/11/2026 23:45")).toBe("2026-11-05");
    expect(parseRecapPostedDate("05/11/2026 23:45:10")).toBe("2026-11-05");
    expect(parseRecapPostedDate("2026-11-05")).toBe("2026-11-05");
  });

  it("số serial của Excel lấy phần nguyên, kể cả giờ tối (không lệch qua UTC)", () => {
    // 46331 = 05/11/2026; .99 = 23:45
    expect(parseRecapPostedDate("46331")).toBe("2026-11-05");
    expect(parseRecapPostedDate("46331.99")).toBe("2026-11-05");
  });

  it("ngày không tồn tại, mm/dd ngược chiều, chữ lạ → null", () => {
    expect(parseRecapPostedDate("31/02/2026")).toBeNull();
    expect(parseRecapPostedDate("11/25/2026")).toBeNull();
    expect(parseRecapPostedDate("hôm qua")).toBeNull();
    expect(parseRecapPostedDate("12")).toBeNull();
    expect(parseRecapPostedDate("")).toBeNull();
  });
});

describe("recapFormToMeetingType", () => {
  it("bốn hình thức, không phân biệt hoa thường/dấu", () => {
    expect(recapFormToMeetingType("Mentoring")).toBe("1on1_primary");
    expect(recapFormToMeetingType("cross-MENTORING")).toBe("1on1_cross");
    expect(recapFormToMeetingType("Cross mentoring")).toBe("1on1_cross");
    expect(recapFormToMeetingType(" training ")).toBe("group");
    expect(recapFormToMeetingType("Khác")).toBe("unknown");
    expect(recapFormToMeetingType("khac")).toBe("unknown");
  });
  it("giá trị lạ → null", () => {
    expect(recapFormToMeetingType("Coffee chat")).toBeNull();
    expect(recapFormToMeetingType("")).toBeNull();
  });
});

describe("facebookLinkKey", () => {
  it("cùng bài dưới nhiều dạng link cho cùng khoá", () => {
    const a = facebookLinkKey("https://www.facebook.com/groups/g/posts/999/");
    expect(a).toBe("facebook.com/groups/g/posts/999");
    expect(facebookLinkKey("https://m.facebook.com/groups/g/posts/999/?mibextid=abc")).toBe(a);
    expect(facebookLinkKey("facebook.com/groups/g/posts/999#x")).toBe(a);
  });
  it("giữ tham số định danh bài", () => {
    expect(facebookLinkKey("https://facebook.com/permalink.php?story_fbid=1&id=2")).not.toBe(
      facebookLinkKey("https://facebook.com/permalink.php?story_fbid=3&id=2")
    );
  });
  it("không phải link → null", () => {
    expect(facebookLinkKey("không có")).toBeNull();
    expect(facebookLinkKey("https://example.test/x")).toBeNull();
    expect(facebookLinkKey("https://notfacebook.com/x")).toBeNull();
  });
});

describe("evaluateRecapUpload", () => {
  it("dòng hợp lệ: cặp lấy theo mã mentee (mã mới hoặc mã cũ), mentor lấy từ cặp", () => {
    const preview = evaluateRecapUpload([row({ excelRow: 2 }), row({ excelRow: 3, menteeCode: "old-02", mentorName: "Mentor Hai", menteeName: "Mentee Hai", postedAt: "20/11/2026" })], context);
    expect(preview.invalidCount).toBe(0);
    expect(preview.rows[0].record).toMatchObject({ matchId: "m1", mentorPersonId: "p-mentor1", menteePersonId: "p-mentee1", postedDate: "2026-11-15", meetingType: "1on1_primary", status: "submitted" });
    expect(preview.rows[1].record).toMatchObject({ matchId: "m2", mentorPersonId: "p-mentor2" });
  });

  it("dòng lỗi tự loại, có nguyên nhân, không có record", () => {
    const preview = evaluateRecapUpload(
      [
        row({ excelRow: 2, menteeCode: "" }),
        row({ excelRow: 3, postedAt: "32/11/2026" }),
        row({ excelRow: 4, form: "Gặp mặt" }),
        row({ excelRow: 5, menteeCode: "KHONG-CO" }),
        row({ excelRow: 6, menteeCode: "ME09" }),
        row({ excelRow: 7, link: "", content: "" })
      ],
      context
    );
    expect(preview.total).toBe(6);
    expect(preview.validCount).toBe(0);
    expect(preview.invalidCount).toBe(6);
    expect(preview.rows.every((item) => item.record === null)).toBe(true);
    expect(preview.rows[0].errors.join()).toContain("Thiếu Mã code Mentee");
    expect(preview.rows[1].errors.join()).toContain("sai định dạng");
    expect(preview.rows[2].errors.join()).toContain("không hợp lệ");
    expect(preview.rows[3].errors.join()).toContain("không có trong hệ thống");
    expect(preview.rows[4].errors.join()).toContain("không có cặp nào trong mùa");
    expect(preview.rows[5].errors).toEqual(["Thiếu Nội dung bài đăng", "Thiếu Link Facebook"]);
  });

  it("tên trong file lệch → cảnh báo, vẫn ghi với status needs_review", () => {
    const preview = evaluateRecapUpload([row({ excelRow: 2, mentorName: "Người Khác" })], context);
    expect(preview.validCount).toBe(1);
    expect(preview.rows[0].warnings.join()).toContain("Tên Mentor");
    expect(preview.rows[0].record?.status).toBe("needs_review");
  });

  it("mentee nhiều cặp: tên mentor chọn cặp; không chọn được thì lỗi", () => {
    const ok = evaluateRecapUpload([row({ excelRow: 2, menteeCode: "ME03", menteeName: "Mentee Ba", mentorName: "mentor hai" })], context);
    expect(ok.rows[0].record?.matchId).toBe("m3b");
    const bad = evaluateRecapUpload([row({ excelRow: 2, menteeCode: "ME03", mentorName: "Ai Đó" })], context);
    expect(bad.rows[0].record).toBeNull();
  });

  it("nghi trùng bài đã có: cùng link (dạng khác) HOẶC cùng cặp và cùng ngày; mặc định bỏ", () => {
    const preview = evaluateRecapUpload(
      [
        row({ excelRow: 2, menteeCode: "ME02", mentorName: "Mentor Hai", menteeName: "Mentee Hai", link: "https://www.facebook.com/groups/g/posts/999" }),
        row({ excelRow: 3, menteeCode: "ME02", mentorName: "Mentor Hai", menteeName: "Mentee Hai", postedAt: "10/11/2026", link: "https://facebook.com/x/1" }),
        row({ excelRow: 4, menteeCode: "ME02", mentorName: "Mentor Hai", menteeName: "Mentee Hai", postedAt: "11/11/2026", link: "https://facebook.com/x/2" })
      ],
      context
    );
    expect(preview.rows[0].duplicates).toEqual([expect.objectContaining({ kind: "db", recapId: "r-old", reason: "link" })]);
    expect(preview.rows[1].duplicates).toEqual([expect.objectContaining({ kind: "db", recapId: "r-old", reason: "pair_date" })]);
    // Cùng cặp, cùng tháng, khác ngày, khác link: KHÔNG trùng — không giới hạn số recap/tháng.
    expect(preview.rows[2].duplicates).toEqual([]);
    expect(preview.rows.map((item) => item.defaultKeep)).toEqual([false, false, true]);
    expect(preview.duplicateCount).toBe(2);
  });

  it("nghi trùng trong nội bộ file: cả hai dòng được đánh dấu, dòng đầu mặc định giữ", () => {
    const preview = evaluateRecapUpload(
      [row({ excelRow: 2, link: "https://facebook.com/a/1" }), row({ excelRow: 5, link: "https://m.facebook.com/a/1/" }), row({ excelRow: 6, postedAt: "16/11/2026", link: "https://facebook.com/a/2" })],
      context
    );
    expect(preview.rows[0].duplicates).toEqual([expect.objectContaining({ kind: "file", excelRow: 5, reason: "link" })]);
    expect(preview.rows[1].duplicates).toEqual([expect.objectContaining({ kind: "file", excelRow: 2 })]);
    expect(preview.rows[2].duplicates).toEqual([]);
    expect(preview.rows.map((item) => item.defaultKeep)).toEqual([true, false, true]);
  });

  it("một mentor xuất hiện nhiều lần là bình thường", () => {
    const preview = evaluateRecapUpload(
      [row({ excelRow: 2 }), row({ excelRow: 3, menteeCode: "ME03", menteeName: "Mentee Ba", postedAt: "15/11/2026" })],
      context
    );
    expect(preview.duplicateCount).toBe(0);
  });
});

describe("selectRowsToInsert", () => {
  const rows = [
    row({ excelRow: 2, link: "https://facebook.com/new/1" }),
    row({ excelRow: 3, menteeCode: "ME02", mentorName: "Mentor Hai", menteeName: "Mentee Hai", link: "https://facebook.com/groups/g/posts/999" }),
    row({ excelRow: 4, menteeCode: "" })
  ];

  it("dòng lỗi không bao giờ ghi, kể cả khi trình duyệt gửi 'giữ'", () => {
    const preview = evaluateRecapUpload(rows, context);
    const plan = selectRowsToInsert(preview, parseKeepDecisions(["4:", "2:", "3:r-old"]));
    expect(plan.insert.map((item) => item.excelRow)).toEqual([2, 3]);
  });

  it("dòng nghi trùng không được chọn giữ thì bỏ", () => {
    const preview = evaluateRecapUpload(rows, context);
    const plan = selectRowsToInsert(preview, []);
    expect(plan.insert.map((item) => item.excelRow)).toEqual([2]);
    expect(plan.skipped.map((item) => item.excelRow)).toEqual([3]);
  });

  it("bấm xác nhận lần hai: bài vừa ghi là trùng mới chưa ai thấy → không ghi lại", () => {
    const first = evaluateRecapUpload(rows, context);
    const decisions = parseKeepDecisions([keepDecisionValue(first.rows[1])]);
    expect(selectRowsToInsert(first, decisions).insert.map((item) => item.excelRow)).toEqual([2, 3]);

    const afterInsert: RecapUploadContext = {
      ...context,
      existingRecaps: [
        ...context.existingRecaps,
        { id: "r-new-2", matchId: "m1", mentorPersonId: "p-mentor1", menteePersonId: "p-mentee1", meetingDate: "2026-11-15", postedDate: "2026-11-15", recapUrl: "https://facebook.com/new/1" },
        { id: "r-new-3", matchId: "m2", mentorPersonId: "p-mentor2", menteePersonId: "p-mentee2", meetingDate: "2026-11-15", postedDate: "2026-11-15", recapUrl: "https://facebook.com/groups/g/posts/999" }
      ]
    };
    const second = evaluateRecapUpload(rows, afterInsert);
    expect(selectRowsToInsert(second, decisions).insert).toEqual([]);
  });

  it("chuỗi quyết định hỏng bị bỏ qua", () => {
    expect(parseKeepDecisions(["x", "3:a b", "7:r1,r2", 5])).toEqual([{ excelRow: 7, acknowledgedRecapIds: ["r1", "r2"] }]);
  });
});

describe("recapTableFingerprint", () => {
  it("đổi một ký tự thì đổi dấu", () => {
    expect(recapTableFingerprint("a\tb")).not.toBe(recapTableFingerprint("a\tc"));
    expect(recapTableFingerprint("a\tb")).toBe(recapTableFingerprint("a\tb"));
  });
});
