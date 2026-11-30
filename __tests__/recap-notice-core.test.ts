/** VAM00044 — phần thuần của mail thông báo recap: khoảng ngày, ngày tính, đếm, ô điền. */
import { describe, expect, it } from "vitest";
import { buildRecipientValues, resolveAudienceChoice } from "@/lib/bulk-mail-core";
import { renderTemplate, sampleValues } from "@/lib/email-templates-core";
import {
  countRecapsInRange,
  parseRecapRange,
  readRecapMergeValues,
  recapEffectiveDate,
  recapNoticeTemplateProblem,
  templateUsesRecapStats
} from "@/lib/bulk-mail-recap-notice-core";

const row = (over: Record<string, unknown> = {}) => ({
  menteePersonId: "m1", meetingDate: "2026-11-10", status: "submitted", capturedBy: null, createdAt: "2026-11-12T00:00:00Z", postedDate: null, ...over
});

describe("khoảng ngày", () => {
  it("nhận DD/MM/YYYY, tính cả hai đầu", () => {
    expect(parseRecapRange("01/11/2026", "01/11/2026")).toEqual({ ok: true, range: { from: "2026-11-01", to: "2026-11-01" } });
  });
  it.each([["", "30/11/2026"], ["01/11/2026", ""], ["31/02/2026", "30/11/2026"], ["02/11/2026", "01/11/2026"], ["2026-11-01", "2026-11-30"]])("từ chối %s – %s", (a, b) => {
    expect(parseRecapRange(a, b).ok).toBe(false);
  });
});

describe("ngày tính của một recap", () => {
  it("có ngày đăng thì theo ngày đăng, không phải ngày gặp", () => {
    expect(recapEffectiveDate(row({ postedDate: "2026-12-02" }))).toEqual({ date: "2026-12-02", fallback: false });
  });
  it("thiếu ngày đăng: ngày gặp, đánh dấu thay thế", () => {
    expect(recapEffectiveDate(row())).toEqual({ date: "2026-11-10", fallback: true });
  });
  const scan = (over = {}) => row({ capturedBy: "claude-quet-facebook", createdAt: "2026-11-19T15:00:00Z", ...over });
  it("đợt quét Facebook trước 01/12: gặp trước tháng 11 kẹp về 08/11; gặp trong tháng 11 giữ nguyên", () => {
    expect(recapEffectiveDate(scan({ meetingDate: "2026-10-30" })).date).toBe("2026-11-08");
    expect(recapEffectiveDate(scan({ meetingDate: "2026-11-10" })).date).toBe("2026-11-10");
  });
  it("mốc 01/12 theo giờ VN; dòng quét sau mốc và dòng nhập tay không bị kẹp", () => {
    expect(recapEffectiveDate(scan({ meetingDate: "2026-10-30", createdAt: "2026-11-30T16:59:00Z" })).date).toBe("2026-11-08");
    expect(recapEffectiveDate(scan({ meetingDate: "2026-10-30", createdAt: "2026-11-30T17:00:00Z" })).date).toBe("2026-10-30");
    expect(recapEffectiveDate(row({ meetingDate: "2026-10-30" })).date).toBe("2026-10-30");
  });
  it("không có ngày nào: null", () => {
    expect(recapEffectiveDate(row({ meetingDate: "" })).date).toBeNull();
  });
});

describe("đếm", () => {
  it("hai đầu tính, ngoài khoảng không; trạng thái khác không; dòng thiếu ngày đăng được đếm riêng", () => {
    const result = countRecapsInRange(
      [
        row({ postedDate: "2026-11-01" }),
        row({ postedDate: "2026-11-30", status: "needs_review" }),
        row({ postedDate: "2026-10-31" }),
        row({ postedDate: "2026-12-01" }),
        row({ postedDate: "2026-11-05", status: "rejected" }),
        row({ menteePersonId: "m2" }),
        row({ menteePersonId: "m2", meetingDate: "2026-12-05" }),
        row({ menteePersonId: "m2", meetingDate: "" }),
        row({ menteePersonId: null, postedDate: "2026-11-05" })
      ],
      { from: "2026-11-01", to: "2026-11-30" }
    );
    expect(Array.from(result.counts)).toEqual([["m1", 2], ["m2", 1]]);
    expect(result).toMatchObject({ fallbackInRange: 1, missingPosted: 3, noDate: 1, unlinked: 1 });
  });
});

describe("ô điền", () => {
  const recipient = { personId: "m1", fullName: "An", email: "an@x.org", role: "mentee" as const };
  const values = (recapStats?: { count: number; from: string; to: string }) =>
    buildRecipientValues({ kind: "general_announcement", seasonCode: "S12", recipient: { ...recipient, ...(recapStats ? { recapStats } : {}) } });
  const tpl = { kind: "general_announcement" as const, subject: "Recap", body: "{{ten_nguoi_nhan}}: {{so_recap}} ({{tu_ngay}} - {{den_ngay}})" };

  it("0 recap vẫn ra thư với số 0", () => {
    expect(renderTemplate({ ...tpl, values: values({ count: 0, from: "2026-11-01", to: "2026-11-30" }) })).toEqual({
      ok: true, subject: "Recap", body: "An: 0 (01/11/2026 - 30/11/2026)"
    });
  });
  it("lô không có số liệu: chặn, không để trống, không ra 0", () => {
    expect(renderTemplate({ ...tpl, values: values() })).toMatchObject({ ok: false, missing: ["so_recap", "tu_ngay", "den_ngay"] });
  });
  it("thư cũ không dùng ô mới đi như trước; có giá trị mẫu để xem trước", () => {
    expect(renderTemplate({ ...tpl, body: "Chào {{ten_nguoi_nhan}}", values: values() }).ok).toBe(true);
    expect(sampleValues("general_announcement").so_recap).toBeTruthy();
  });
  it("nhận ra mẫu dùng số liệu ở tiêu đề, chữ hoặc HTML", () => {
    const base = { subject: "a", body: "b", bodyHtml: null };
    expect(templateUsesRecapStats(base)).toBe(false);
    expect(templateUsesRecapStats({ ...base, subject: "{{ so_recap }}" })).toBe(true);
    expect(templateUsesRecapStats({ ...base, body: "{{tu_ngay}}" })).toBe(true);
    expect(templateUsesRecapStats({ ...base, bodyHtml: "<p>{{den_ngay}}</p>" })).toBe(true);
  });
  it("mẫu thông báo recap phải có tên và số recap, kể cả trong HTML", () => {
    expect(recapNoticeTemplateProblem({ subject: "", body: "{{ten_nguoi_nhan}} {{so_recap}}", bodyHtml: null })).toBeNull();
    expect(recapNoticeTemplateProblem({ subject: "", body: "{{ten_nguoi_nhan}}", bodyHtml: null })).toContain("{{so_recap}}");
    expect(recapNoticeTemplateProblem({ subject: "{{ten_nguoi_nhan}} {{so_recap}}", body: "x", bodyHtml: null })).toBeTruthy();
    expect(recapNoticeTemplateProblem({ subject: "", body: "{{ten_nguoi_nhan}} {{so_recap}}", bodyHtml: "<p>{{so_recap}}</p>" })).toContain("{{ten_nguoi_nhan}}");
  });
});

describe("số liệu chốt", () => {
  it("đọc lại đúng; dạng hỏng là null chứ không thành 0", () => {
    expect(readRecapMergeValues({ so_recap: 0, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" })).toEqual({ count: 0, from: "2026-11-01", to: "2026-11-30" });
    for (const bad of [null, undefined, {}, [], { so_recap: null, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" }, { so_recap: -1, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" }, { so_recap: 1.5, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" }, { so_recap: 1, tu_ngay: "x", den_ngay: "2026-11-30" }])
      expect(readRecapMergeValues(bad)).toBeNull();
  });
  it("nhóm này không mở được từ form gửi chung", () => {
    expect(resolveAudienceChoice({ audience: "mentee_recap_notice" }).ok).toBe(false);
  });
});
