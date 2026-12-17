/**
 * lib/mail-anh-xa-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * VAM00057 đợt 2 — dữ liệu thêm từ file Excel người nhận, và đối chiếu người nhận với Database.
 *
 * (1) ÁNH XẠ CỘT → Ô ĐIỀN. Admin chọn cột nào của file là xưng hô, giới tính, tên tổ chức, tên Event…
 *     Danh mục ô vẫn là danh sách ĐÓNG (lib/email-templates-core.ts): cột tùy ý chỉ được gán vào một
 *     trong các ô khai báo ở COT_ANH_XA, không mở thư cho tên cột bất kỳ. Giá trị đi cùng dòng của người
 *     ngoài trong ô "Email ngoài VAM" dưới dạng `#ô=giá trị` (cùng một bộ đọc cho xem trước và gửi), và
 *     được chốt vào lô (`email_batch_recipients.merge_values.tu_file`) để "Gửi tiếp" dùng lại.
 *     Số điện thoại chỉ dùng để đối chiếu: không phải ô điền, không chốt vào lô.
 *
 * (2) ĐỐI CHIẾU VỚI DATABASE theo email, số điện thoại, họ tên. CHỈ email khớp đúng một hồ sơ, và SĐT /
 *     họ tên (nếu file có) không mâu thuẫn, mới là "khớp chắc": khi đó dữ liệu hồ sơ được ưu tiên. Mọi
 *     trường hợp khác (email trùng nhiều hồ sơ, SĐT/họ tên khác, chỉ khớp SĐT hoặc họ tên mà email khác)
 *     là CẢNH BÁO, không tự liên kết. Không có hồ sơ: dùng dữ liệu file.
 *
 * Không suy đoán giới tính / xưng hô: chỉ dùng giá trị có trong hồ sơ hoặc trong file.
 * Thuần, không I/O.
 */

import { foldPersonName } from "@/lib/bulk-mail-core";

export type CotAnhXa = {
  key: string;
  label: string;
  /** Tiêu đề cột (đã bỏ dấu, chữ thường) tự nhận ra khi đọc file. */
  headers: string[];
  /** false: chỉ dùng để đối chiếu (SĐT), không phải ô điền, không chốt vào lô. */
  oDien: boolean;
};

export const COT_SO_DIEN_THOAI = "so_dien_thoai";

export const COT_ANH_XA: CotAnhXa[] = [
  { key: "xung_ho", label: "Xưng hô (Anh/Chị)", headers: ["xung ho", "cach goi", "cach xung ho", "anh chi", "danh xung", "salutation"], oDien: true },
  { key: "gioi_tinh", label: "Giới tính", headers: ["gioi tinh", "gender", "phai"], oDien: true },
  {
    key: "ten_to_chuc",
    label: "Tên tổ chức",
    headers: ["ten to chuc", "to chuc", "don vi", "ten don vi", "cong ty", "ten cong ty", "organization", "company"],
    oDien: true
  },
  { key: "ten_su_kien", label: "Tên Event", headers: ["ten event", "event", "ten su kien", "su kien"], oDien: true },
  { key: "cot_them_1", label: "Cột thêm 1", headers: [], oDien: true },
  { key: "cot_them_2", label: "Cột thêm 2", headers: [], oDien: true },
  { key: "cot_them_3", label: "Cột thêm 3", headers: [], oDien: true },
  {
    key: COT_SO_DIEN_THOAI,
    label: "Số điện thoại (chỉ để đối chiếu, không đưa vào thư)",
    headers: ["so dien thoai", "sdt", "dien thoai", "phone", "so dt", "di dong", "mobile"],
    oDien: false
  }
];

const BY_KEY = new Map(COT_ANH_XA.map((cot) => [cot.key, cot]));
/** Các ô điền lấy được từ file — đúng các khoá được phép trong `merge_values.tu_file`. */
export const O_DIEN_TU_FILE = COT_ANH_XA.filter((cot) => cot.oDien).map((cot) => cot.key);
const O_DIEN_SET = new Set(O_DIEN_TU_FILE);

export const GIA_TRI_TU_FILE_MAX = 120;

/** Tên ô form chọn cột cho một ô điền. */
export const tenOChonCot = (key: string) => `map_${key}`;
/** Có mặt khi người bấm đã tự chọn cột (không dùng gợi ý tự động nữa). */
export const O_DA_CHON_COT = "map_da_chon";

const foldHeader = (value: string) => foldPersonName(String(value ?? "").replace(/[-_.:*/()]+/g, " "));

/**
 * Làm sạch một giá trị lấy từ file: bỏ ký tự điều khiển, thẻ, ô điền lồng, đường link; gộp khoảng trắng;
 * cắt ở GIA_TRI_TU_FILE_MAX. Có link thì bỏ cả giá trị (không gửi link lạ trong thư).
 */
export function lamSachGiaTri(value: unknown): string {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[{}<>|#=]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/https?:|www\.|:\/\//i.test(text)) return "";
  return text.slice(0, GIA_TRI_TU_FILE_MAX).trim();
}

/** SĐT để so: chỉ chữ số, bỏ mã 84 / số 0 đầu, lấy 9 số cuối. Quá ngắn thì coi như không có. */
export function chuanHoaSoDienThoai(value: unknown): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length >= 11) digits = digits.slice(2);
  digits = digits.replace(/^0+/, "");
  return digits.length >= 9 ? digits.slice(-9) : "";
}

/** Gợi ý cột cho từng ô theo tiêu đề; bỏ qua cột email / họ tên. */
export function goiYAnhXa(header: string[], boQua: number[]): Record<string, number> {
  const folded = header.map(foldHeader);
  const taken = new Set(boQua.filter((index) => index >= 0));
  const out: Record<string, number> = {};
  for (const cot of COT_ANH_XA) {
    const index = folded.findIndex((cell, i) => !taken.has(i) && cot.headers.includes(cell));
    if (index >= 0) {
      out[cot.key] = index;
      taken.add(index);
    }
  }
  return out;
}

/**
 * Đọc lựa chọn cột của người bấm từ form. Trả về null khi chưa có lựa chọn (dùng gợi ý).
 * Cột ngoài bảng, cột email / họ tên, hay một cột gán cho hai ô đều bị bỏ.
 */
export function docAnhXaTuForm(
  form: { get(name: string): unknown },
  soCot: number,
  boQua: number[]
): Record<string, number> | null {
  if (!form.get(O_DA_CHON_COT)) return null;
  const taken = new Set(boQua.filter((index) => index >= 0));
  const out: Record<string, number> = {};
  for (const cot of COT_ANH_XA) {
    const raw = String(form.get(tenOChonCot(cot.key)) ?? "").trim();
    if (!/^\d{1,3}$/.test(raw)) continue;
    const index = Number(raw);
    if (index >= soCot || taken.has(index)) continue;
    out[cot.key] = index;
    taken.add(index);
  }
  return out;
}

export type TruongTuFile = { fields: Record<string, string>; phone: string };

/** Lấy giá trị các ô đã ánh xạ của một dòng file. */
export function layTruongTuDong(cells: string[], anhXa: Record<string, number>): TruongTuFile {
  const fields: Record<string, string> = {};
  let phone = "";
  for (const [key, index] of Object.entries(anhXa)) {
    const raw = cells[index] ?? "";
    if (key === COT_SO_DIEN_THOAI) {
      phone = chuanHoaSoDienThoai(raw);
      continue;
    }
    if (!O_DIEN_SET.has(key)) continue;
    const value = lamSachGiaTri(raw);
    if (value) fields[key] = value;
  }
  return { fields, phone };
}

const PHAN_TRUONG = /^#([a-z0-9_]{1,40})=(.*)$/;

/**
 * Tách phần `#ô=giá trị` khỏi một dòng của ô "Email ngoài VAM". Phần không phải ô đã biết thì để lại
 * trong dòng (đọc như trước). Dòng không có `#…=` ra đúng như cũ.
 */
export function tachTruongKhoiDong(line: string): { line: string; fields: Record<string, string>; phone: string } {
  if (!line.includes("#")) return { line, fields: {}, phone: "" };
  const fields: Record<string, string> = {};
  let phone = "";
  const rest: string[] = [];
  for (const part of line.split("\t")) {
    const match = PHAN_TRUONG.exec(part.trim());
    const cot = match ? BY_KEY.get(match[1]) : undefined;
    if (!match || !cot) {
      rest.push(part);
      continue;
    }
    if (cot.key === COT_SO_DIEN_THOAI) {
      phone = chuanHoaSoDienThoai(match[2]);
      continue;
    }
    const value = lamSachGiaTri(match[2]);
    if (value) fields[cot.key] = value;
  }
  return { line: rest.join("\t"), fields, phone };
}

/** Viết các ô của một người thành phần đuôi của dòng: `\t#ô=giá trị…`. */
export function vietTruong(fields: Record<string, string> | undefined, phone: string | undefined): string {
  const parts: string[] = [];
  for (const key of O_DIEN_TU_FILE) {
    const value = fields?.[key];
    if (value) parts.push(`#${key}=${value}`);
  }
  if (phone) parts.push(`#${COT_SO_DIEN_THOAI}=${phone}`);
  return parts.length ? `\t${parts.join("\t")}` : "";
}

// ─────────────────────────────────────────────────────────────────────────────
// Đối chiếu với Database
// ─────────────────────────────────────────────────────────────────────────────

export type HoSoDoiChieu = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  memberCode: string | null;
  gender: string | null;
};

export type TrangThaiDoiChieu = "khop" | "canh_bao" | "khong_co";

export type KetQuaDoiChieu = {
  trangThai: TrangThaiDoiChieu;
  /** Lý do cảnh báo, để admin kiểm. Không chứa email / SĐT của hồ sơ. */
  lyDo: string | null;
  /** Chỉ có khi khớp chắc. */
  hoSo: HoSoDoiChieu | null;
};

export type NguoiCanDoiChieu = { email: string; name: string; phone?: string };

/**
 * Đối chiếu từng người ngoài với danh bạ. Trả về theo email (đã chuẩn hoá) của người ngoài.
 * Khớp chắc = email khớp ĐÚNG MỘT hồ sơ, và nếu file có SĐT / họ tên thì không mâu thuẫn với hồ sơ.
 */
export function doiChieuNguoiNgoai(nguoi: NguoiCanDoiChieu[], hoSo: HoSoDoiChieu[]): Map<string, KetQuaDoiChieu> {
  const byEmail = new Map<string, HoSoDoiChieu[]>();
  const byPhone = new Map<string, HoSoDoiChieu[]>();
  const byName = new Map<string, HoSoDoiChieu[]>();
  const push = (map: Map<string, HoSoDoiChieu[]>, key: string, row: HoSoDoiChieu) => {
    if (key) map.set(key, (map.get(key) ?? []).concat(row));
  };
  for (const row of hoSo) {
    push(byEmail, String(row.email ?? "").trim().toLowerCase(), row);
    push(byPhone, chuanHoaSoDienThoai(row.phone), row);
    push(byName, foldPersonName(row.fullName), row);
  }

  const out = new Map<string, KetQuaDoiChieu>();
  for (const person of nguoi) {
    const email = person.email.trim().toLowerCase();
    const phone = chuanHoaSoDienThoai(person.phone);
    const name = foldPersonName(person.name);
    const theoEmail = byEmail.get(email) ?? [];

    if (theoEmail.length > 1) {
      out.set(email, { trangThai: "canh_bao", lyDo: `Email trùng ${theoEmail.length} hồ sơ — không tự liên kết.`, hoSo: null });
      continue;
    }
    if (theoEmail.length === 1) {
      const found = theoEmail[0];
      const foundPhone = chuanHoaSoDienThoai(found.phone);
      const foundName = foldPersonName(found.fullName);
      if (phone && foundPhone && phone !== foundPhone) {
        out.set(email, { trangThai: "canh_bao", lyDo: `Email khớp hồ sơ “${found.fullName}” nhưng số điện thoại khác — không tự liên kết.`, hoSo: null });
        continue;
      }
      if (name && foundName && name !== foundName) {
        out.set(email, { trangThai: "canh_bao", lyDo: `Email khớp hồ sơ “${found.fullName}” nhưng họ tên trong file khác — không tự liên kết.`, hoSo: null });
        continue;
      }
      out.set(email, { trangThai: "khop", lyDo: null, hoSo: found });
      continue;
    }

    const theoPhone = phone ? byPhone.get(phone) ?? [] : [];
    const theoTen = name ? byName.get(name) ?? [] : [];
    if (theoPhone.length) {
      out.set(email, {
        trangThai: "canh_bao",
        lyDo: `Số điện thoại trùng ${theoPhone.length === 1 ? `hồ sơ “${theoPhone[0].fullName}”` : `${theoPhone.length} hồ sơ`} nhưng email khác — không tự liên kết, dùng dữ liệu file.`,
        hoSo: null
      });
      continue;
    }
    if (theoTen.length) {
      out.set(email, {
        trangThai: "canh_bao",
        lyDo: `Họ tên trùng ${theoTen.length} hồ sơ nhưng email khác — không tự liên kết, dùng dữ liệu file.`,
        hoSo: null
      });
      continue;
    }
    out.set(email, { trangThai: "khong_co", lyDo: null, hoSo: null });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Giá trị chốt vào lô custom: email_batch_recipients.merge_values
// ─────────────────────────────────────────────────────────────────────────────

export type GiaTriLoTuyChinh = { tu_file?: Record<string, string>; ho_so?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Dựng `merge_values` cho một dòng lô custom; null khi không có gì để chốt (ghi như trước). */
export function giaTriLoTuyChinh(input: { fileValues?: Record<string, string>; hoSoId?: string }): GiaTriLoTuyChinh | null {
  const tuFile: Record<string, string> = {};
  for (const key of O_DIEN_TU_FILE) {
    const value = lamSachGiaTri(input.fileValues?.[key]);
    if (value) tuFile[key] = value;
  }
  const out: GiaTriLoTuyChinh = {};
  if (Object.keys(tuFile).length) out.tu_file = tuFile;
  if (input.hoSoId && UUID.test(input.hoSoId)) out.ho_so = input.hoSoId;
  return Object.keys(out).length ? out : null;
}

/**
 * Đọc lại `merge_values` của một dòng lô custom. null/undefined là dòng không có dữ liệu thêm (hợp lệ).
 * Sai dạng thì `ok: false` — danh sách chốt hỏng, không gửi thư thiếu.
 */
export function docGiaTriLoTuyChinh(
  value: unknown
): { ok: true; fileValues: Record<string, string>; hoSoId: string | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, fileValues: {}, hoSoId: null };
  if (typeof value !== "object" || Array.isArray(value)) return { ok: false };
  const row = value as Record<string, unknown>;
  for (const key of Object.keys(row)) if (key !== "tu_file" && key !== "ho_so") return { ok: false };
  const fileValues: Record<string, string> = {};
  if (row.tu_file !== undefined) {
    if (!row.tu_file || typeof row.tu_file !== "object" || Array.isArray(row.tu_file)) return { ok: false };
    for (const [key, raw] of Object.entries(row.tu_file as Record<string, unknown>)) {
      if (!O_DIEN_SET.has(key) || typeof raw !== "string") return { ok: false };
      fileValues[key] = raw;
    }
  }
  let hoSoId: string | null = null;
  if (row.ho_so !== undefined) {
    if (typeof row.ho_so !== "string" || !UUID.test(row.ho_so)) return { ok: false };
    hoSoId = row.ho_so;
  }
  return { ok: true, fileValues, hoSoId };
}

/** Chữ giới tính từ hồ sơ: chỉ nam / nữ; giá trị khác (khác, không tiết lộ, trống) là chuỗi rỗng. */
export function chuGioiTinh(gender: string | null | undefined): string {
  const value = String(gender ?? "").normalize("NFC").trim().toLowerCase();
  if (value === "female" || value === "nữ" || value === "nu") return "Nữ";
  if (value === "male" || value === "nam") return "Nam";
  return "";
}

/** Các ô từ file của một người, viết cho bảng xem trước: "Tên tổ chức: ABC". */
export function moTaTuFile(values: Record<string, string>): string[] {
  return COT_ANH_XA.filter((cot) => cot.oDien && values[cot.key]).map((cot) => `${cot.label}: ${values[cot.key]}`);
}
