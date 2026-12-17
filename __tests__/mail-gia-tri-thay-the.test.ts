import { describe, expect, it } from "vitest";
import {
  applyFallbacks,
  extractPlaceholders,
  fallbackKeys,
  renderTemplate,
  renderTemplateHtml,
  validateTemplate
} from "@/lib/email-templates-core";
import { validateAutomationContent } from "@/lib/email-automation-core";
import { kiemTruocNguoiNhan } from "@/lib/mail-kiem-truoc-core";

const kind = "general_announcement" as const;
const base = { ten_nguoi_nhan: "Nguyễn Văn A", mua: "UEHM-S12" };

describe("VAM00057 · giá trị thay thế {{ô|…}}", () => {
  it("có dữ liệu thì điền dữ liệu, bỏ qua giá trị thay thế", () => {
    const out = renderTemplate({ kind, subject: "S", body: "Kính gửi {{xung_ho|Anh/Chị}} {{ten_nguoi_nhan}}", values: { ...base, xung_ho: "Chị" } });
    expect(out).toEqual({ ok: true, subject: "S", body: "Kính gửi Chị Nguyễn Văn A" });
  });

  it("thiếu dữ liệu thì dùng đúng chữ admin đặt, không tự đoán", () => {
    const out = renderTemplate({ kind, subject: "S", body: "Kính gửi {{xung_ho|Anh/Chị}} {{ten_nguoi_nhan}}", values: { ...base, xung_ho: "" } });
    expect(out.ok && out.body).toBe("Kính gửi Anh/Chị Nguyễn Văn A");
  });

  it("{{ô|}} thiếu dữ liệu thì xoá gọn cùng khoảng trắng thừa", () => {
    const out = renderTemplate({ kind, subject: "Mã {{vai_tro|}}: {{mua}}", body: "Chào {{vai_tro|}} {{ten_nguoi_nhan}}.", values: { ...base, vai_tro: "" } });
    expect(out).toEqual({ ok: true, subject: "Mã: UEHM-S12", body: "Chào Nguyễn Văn A." });
  });

  it("ô không có giá trị thay thế vẫn chặn thư như cũ", () => {
    const out = renderTemplate({ kind, subject: "S", body: "Chào {{vai_tro}} {{ten_nguoi_nhan}}", values: { ...base, vai_tro: "" } });
    expect(out.ok).toBe(false);
    expect(!out.ok && out.missing).toEqual(["vai_tro"]);
  });

  it("ô bắt buộc không được chọn để trống: {{ten_nguoi_nhan|}} vẫn chặn", () => {
    const out = renderTemplate({ kind, subject: "S", body: "Chào {{ten_nguoi_nhan|}},", values: { ...base, ten_nguoi_nhan: "" } });
    expect(!out.ok && out.missing).toEqual(["ten_nguoi_nhan"]);
    const named = renderTemplate({ kind, subject: "S", body: "Chào {{ten_nguoi_nhan|bạn}},", values: { ...base, ten_nguoi_nhan: "" } });
    expect(named.ok && named.body).toBe("Chào bạn,");
  });

  it("mẫu không dùng | đi qua nguyên vẹn", () => {
    const text = "Chào {{ten_nguoi_nhan}}, mùa {{mua}}";
    expect(applyFallbacks(kind, text, {})).toBe(text);
  });

  it("thân HTML: giá trị người nhận vẫn escape, chữ thay thế giữ như trong mẫu", () => {
    const a = renderTemplateHtml({ kind, html: "<p>{{xung_ho|Anh/Chị}} {{ten_nguoi_nhan}}</p>", values: { ...base, ten_nguoi_nhan: "<b>x</b>", xung_ho: "" } });
    expect(a.ok && a.html).toBe("<p>Anh/Chị &lt;b&gt;x&lt;/b&gt;</p>");
  });

  it("ô có giá trị thay thế vẫn được nhận ra là ô; ô lạ vẫn là lỗi", () => {
    expect(extractPlaceholders("{{xung_ho|Anh/Chị}} {{mua}}")).toEqual(["xung_ho", "mua"]);
    expect(fallbackKeys("{{xung_ho|Anh/Chị}} {{mua}} {{vai_tro|}}")).toEqual(["xung_ho", "vai_tro"]);
    expect(validateTemplate({ kind, name: "n", subject: "s {{mua}}", body: "Chào {{ten_nguoi_nhan}} {{xung_ho|Anh/Chị}}" }).ok).toBe(true);
    const bad = validateTemplate({ kind, name: "n", subject: "s", body: "{{gioi_tinh|Bạn}}" });
    expect(bad.ok).toBe(false);
  });
});

describe("VAM00057 · thư tự động không nhận giá trị thay thế", () => {
  it("chặn {{ô|…}} lúc lưu", () => {
    const body = "Chào {{ten_nguoi_nhan}} {{mua}} {{link_dat_lich}} {{han_chot}}";
    expect(validateAutomationContent({ slotId: "interview_slot_invite", subject: "Mời", body }).ok).toBe(true);
    const withFallback = validateAutomationContent({ slotId: "interview_slot_invite", subject: "Mời", body: body.replace("{{mua}}", "{{mua|S12}}") });
    expect(withFallback.ok).toBe(false);
  });
});

describe("VAM00057 · kiểm tra trước khi gửi", () => {
  const rows = [
    { key: "people:1", fullName: "Đủ", values: { ...base, xung_ho: "Anh", vai_tro: "mentor" } },
    { key: "people:2", fullName: "Thiếu xưng hô", values: { ...base, xung_ho: "", vai_tro: "mentor" } },
    { key: "people:3", fullName: "Thiếu vai trò", values: { ...base, xung_ho: "Chị", vai_tro: "" } }
  ];

  it("kể ra người bị chặn và người dùng giá trị thay thế, người bị chặn lên trước", () => {
    const out = kiemTruocNguoiNhan({ kind, subject: "S", body: "{{xung_ho|Anh/Chị}} {{ten_nguoi_nhan}} — {{vai_tro}}", bodyHtml: null, rows });
    expect(out.tong).toBe(3);
    expect(out.biChan).toBe(1);
    expect(out.dungThayThe).toBe(1);
    expect(out.dong).toEqual([
      { key: "people:3", fullName: "Thiếu vai trò", thieu: ["vai_tro"], thayThe: [] },
      { key: "people:2", fullName: "Thiếu xưng hô", thieu: [], thayThe: ["xung_ho"] }
    ]);
  });

  it("kiểm cả thân HTML của mẫu thiết kế", () => {
    const out = kiemTruocNguoiNhan({ kind, subject: "S", body: "Chào {{ten_nguoi_nhan}}", bodyHtml: "<p>{{vai_tro}}</p>", rows });
    expect(out.biChan).toBe(1);
    expect(out.dong[0].thieu).toEqual(["vai_tro"]);
  });
});
