/** VAM00057 đợt 2 — ánh xạ cột Excel → ô điền, đối chiếu với Database, giá trị chốt vào lô custom. */
import { describe, expect, it } from "vitest";
import { buildRecipientValues, type BulkRecipient } from "@/lib/bulk-mail-core";
import {
  appendExternalRecipients,
  externalEntriesToText,
  parseExternalRecipientTable,
  parseExternalRecipientText
} from "@/lib/bulk-mail-external-core";
import {
  docGiaTriLoTuyChinh,
  doiChieuNguoiNgoai,
  giaTriLoTuyChinh,
  type HoSoDoiChieu
} from "@/lib/mail-anh-xa-core";
import { renderTemplate } from "@/lib/email-templates-core";

const TAB = "\t";
const table = (rows: string[][]) => rows.map((cells, index) => [String(index + 1), ...cells].join(TAB)).join("\n");
const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
const ok = <T extends { ok: boolean }>(value: T) => {
  if (!value.ok) throw new Error("không ok");
  return value as Extract<T, { ok: true }>;
};

const FILE = table([
  ["Email", "Họ tên", "Giới tính", "Tổ chức", "SĐT", "Ghi chú"],
  ["a@congty.vn", "Nguyễn Văn A", "Nam", "Công ty ABC", "0901 234 567", "VIP"],
  ["b@congty.vn", "Trần Thị B", "", "Trường XYZ", "", ""]
]);

describe("đọc file có cột thêm", () => {
  it("gợi ý ánh xạ theo tiêu đề, giữ SĐT để đối chiếu, và đi qua chữ của ô email ngoài nguyên vẹn", () => {
    const parsed = ok(parseExternalRecipientTable(FILE));
    expect(parsed.mapping).toEqual({ gioi_tinh: 2, ten_to_chuc: 3, so_dien_thoai: 4 });
    expect(parsed.entries[0]).toEqual({
      email: "a@congty.vn",
      name: "Nguyễn Văn A",
      fields: { gioi_tinh: "Nam", ten_to_chuc: "Công ty ABC" },
      phone: "901234567"
    });
    const again = ok(parseExternalRecipientText(externalEntriesToText(parsed.entries)));
    expect(again.entries).toEqual(parsed.entries);
  });

  it("người bấm chọn cột tùy ý; cột email / họ tên / trùng không gán được", () => {
    const parsed = ok(
      parseExternalRecipientTable(FILE, form({ map_da_chon: "1", map_cot_them_1: "5", map_ten_su_kien: "0", map_cot_them_2: "5" }))
    );
    expect(parsed.mapping).toEqual({ cot_them_1: 5 });
    expect(parsed.entries[0].fields).toEqual({ cot_them_1: "VIP" });
  });

  it("dòng gõ tay không có #… đọc đúng như cũ; giá trị có link / thẻ bị bỏ", () => {
    expect(ok(parseExternalRecipientText("a@x.vn, Nguyễn Văn A")).entries).toEqual([{ email: "a@x.vn", name: "Nguyễn Văn A" }]);
    const line = ["a@x.vn", "Tên", "#ten_to_chuc=http://lừa.vn", "#xung_ho=<b>Chị</b>", "#la=1"].join(TAB);
    expect(ok(parseExternalRecipientText(line)).entries[0].fields).toEqual({ xung_ho: "b Chị /b" });
  });
});

const P = (id: string, fullName: string, email: string | null, phone: string | null, extra: Partial<HoSoDoiChieu> = {}): HoSoDoiChieu => ({
  id,
  fullName,
  email,
  phone,
  memberCode: null,
  gender: null,
  ...extra
});

describe("đối chiếu với Database", () => {
  const people = [
    P("00000000-0000-4000-8000-000000000001", "Nguyễn Văn A", "a@congty.vn", "0901234567", { memberCode: "UEHR0001", gender: "male" }),
    P("00000000-0000-4000-8000-000000000002", "Lê C", "trung@x.vn", null),
    P("00000000-0000-4000-8000-000000000003", "Lê D", "trung@x.vn", null),
    P("00000000-0000-4000-8000-000000000004", "Phạm E", "e@khac.vn", "0912000111")
  ];
  it("chỉ email khớp đúng một hồ sơ và không mâu thuẫn mới là khớp chắc", () => {
    const result = doiChieuNguoiNgoai(
      [
        { email: "a@congty.vn", name: "nguyen van a", phone: "+84 901 234 567" },
        { email: "trung@x.vn", name: "" },
        { email: "a@congty.vn".replace("a@", "a@"), name: "Người Khác" },
        { email: "moi@x.vn", name: "", phone: "0912000111" },
        { email: "ten@x.vn", name: "Phạm E" },
        { email: "la@x.vn", name: "Ai Đó" }
      ],
      people
    );
    // Map theo email: dòng thứ ba ghi đè dòng đầu, nên kiểm riêng.
    expect(result.get("trung@x.vn")?.trangThai).toBe("canh_bao");
    expect(result.get("moi@x.vn")?.trangThai).toBe("canh_bao");
    expect(result.get("ten@x.vn")?.trangThai).toBe("canh_bao");
    expect(result.get("la@x.vn")).toEqual({ trangThai: "khong_co", lyDo: null, hoSo: null });
    expect(result.get("a@congty.vn")?.trangThai).toBe("canh_bao");
    expect(doiChieuNguoiNgoai([{ email: "a@congty.vn", name: "Nguyễn Văn A", phone: "84901234567" }], people).get("a@congty.vn")?.trangThai).toBe("khop");
    expect(doiChieuNguoiNgoai([{ email: "a@congty.vn", name: "", phone: "0999999999" }], people).get("a@congty.vn")?.trangThai).toBe("canh_bao");
  });

  it("lời cảnh báo không lộ email / SĐT của hồ sơ", () => {
    const reason = doiChieuNguoiNgoai([{ email: "moi@x.vn", name: "", phone: "0912000111" }], people).get("moi@x.vn")?.lyDo ?? "";
    expect(reason).not.toMatch(/e@khac|0912/);
  });

  it("khớp chắc thì ưu tiên hồ sơ; cảnh báo thì chỉ dữ liệu file; chưa bật ánh xạ thì như trước", () => {
    const entries = ok(parseExternalRecipientTable(FILE)).entries;
    const doiChieu = doiChieuNguoiNgoai(entries, people);
    const on = appendExternalRecipients({ sendable: [], unreachable: [] }, entries, { doiChieu, anhXa: true }).partition.sendable;
    expect(on[0]).toMatchObject({ hoSoId: people[0].id, fullName: "Nguyễn Văn A", memberCode: "UEHR0001", gender: "male" });
    expect(on[1].hoSoId).toBeUndefined();
    expect(on[1].fileValues).toEqual({ ten_to_chuc: "Trường XYZ" });

    const off = appendExternalRecipients({ sendable: [], unreachable: [] }, entries, { doiChieu, anhXa: false }).partition.sendable;
    expect(off[0]).toEqual({
      personId: "",
      fullName: "Nguyễn Văn A",
      email: "a@congty.vn",
      role: "external",
      relationTable: "external"
    });
  });
});

describe("điền thư", () => {
  const base: BulkRecipient = { personId: "x", fullName: "Trần Thị B", email: "b@x.vn", role: "external", relationTable: "external" };
  const values = (row: BulkRecipient) => buildRecipientValues({ kind: "general_announcement", recipient: row, seasonCode: "S12" });

  it("ô từ file điền được; hồ sơ thắng file về giới tính; không suy đoán xưng hô", () => {
    const row = { ...base, gender: "female", fileValues: { gioi_tinh: "Nam", ten_to_chuc: "ABC", xung_ho: "Cô" } };
    expect(values(row)).toMatchObject({ gioi_tinh: "Nữ", ten_to_chuc: "ABC", xung_ho: "Cô" });
    expect(values(base)).toMatchObject({ gioi_tinh: "", xung_ho: "", ten_to_chuc: "" });
    expect(values({ ...base, role: "mentor", gender: "male", fileValues: { xung_ho: "Chị" } }).xung_ho).toBe("Anh");
  });

  it("ô thiếu thì thư bị chặn, trừ khi có giá trị thay thế", () => {
    const v = values(base);
    expect(renderTemplate({ kind: "general_announcement", subject: "Chào", body: "Gửi {{ten_to_chuc}}", values: v }).ok).toBe(false);
    expect(renderTemplate({ kind: "general_announcement", subject: "Chào", body: "Gửi {{ten_to_chuc|Quý đơn vị}}", values: v })).toMatchObject({
      ok: true,
      body: "Gửi Quý đơn vị"
    });
  });
});

describe("giá trị chốt vào lô custom", () => {
  it("không có gì thêm thì null (ghi như trước); đọc lại đúng; sai dạng thì báo hỏng", () => {
    expect(giaTriLoTuyChinh({})).toBeNull();
    const id = "00000000-0000-4000-8000-000000000001";
    const frozen = giaTriLoTuyChinh({ fileValues: { ten_to_chuc: "ABC", so_dien_thoai: "0901" }, hoSoId: id });
    expect(frozen).toEqual({ tu_file: { ten_to_chuc: "ABC" }, ho_so: id });
    expect(docGiaTriLoTuyChinh(frozen)).toEqual({ ok: true, fileValues: { ten_to_chuc: "ABC" }, hoSoId: id });
    expect(docGiaTriLoTuyChinh(null)).toEqual({ ok: true, fileValues: {}, hoSoId: null });
    for (const bad of [[], { so_recap: 1 }, { tu_file: { la: "x" } }, { ho_so: "x" }, { tu_file: { ten_to_chuc: 1 } }]) {
      expect(docGiaTriLoTuyChinh(bad).ok).toBe(false);
    }
  });
});
