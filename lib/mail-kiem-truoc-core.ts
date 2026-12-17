/**
 * lib/mail-kiem-truoc-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Kiểm tra trước khi gửi (VAM00057 đợt 1): điền mẫu cho TỪNG người nhận, đúng như lúc gửi
 * (`renderTemplate` / `renderTemplateHtml`), rồi kể ra người nào thiếu dữ liệu ô nào và người nào
 * đang dùng giá trị thay thế. Thuần: không đọc, không ghi, không gửi gì.
 */
import {
  extractPlaceholders,
  fallbackKeys,
  renderTemplate,
  renderTemplateHtml,
  type TemplateKind
} from "@/lib/email-templates-core";

/** Số dòng chi tiết tối đa trả về màn hình; con số tổng luôn đúng. */
export const KIEM_TRUOC_MAX_DONG = 200;

export type KiemTruocNguoiNhan = {
  key: string;
  fullName: string;
  values: Record<string, string>;
};

export type KiemTruocDong = {
  key: string;
  fullName: string;
  /** Ô thiếu dữ liệu và KHÔNG có giá trị thay thế: thư của người này sẽ bị chặn. */
  thieu: string[];
  /** Ô thiếu dữ liệu nhưng đã có giá trị thay thế / để trống do người soạn đặt: thư vẫn đi. */
  thayThe: string[];
};

export type KiemTruocKetQua = {
  tong: number;
  /** Số người sẽ bị chặn vì thiếu dữ liệu. */
  biChan: number;
  /** Số người dùng ít nhất một giá trị thay thế. */
  dungThayThe: number;
  /** Các ô mẫu thư đang dùng. */
  oDung: string[];
  /** Chỉ người có vấn đề (bị chặn hoặc dùng thay thế), tối đa KIEM_TRUOC_MAX_DONG dòng. */
  dong: KiemTruocDong[];
};

function trong(values: Record<string, string>, key: string): boolean {
  const value = values[key];
  return value === null || value === undefined || String(value).trim() === "";
}

export function kiemTruocNguoiNhan(input: {
  kind: TemplateKind;
  subject: string;
  body: string;
  /** HTML mẫu thiết kế ĐÃ LỌC, hoặc null với mẫu văn bản thuần. */
  bodyHtml: string | null;
  rows: KiemTruocNguoiNhan[];
}): KiemTruocKetQua {
  const allText = `${input.subject}\n${input.body}\n${input.bodyHtml ?? ""}`;
  const oDung = extractPlaceholders(allText);
  const coThayThe = new Set(fallbackKeys(allText));
  const dong: KiemTruocDong[] = [];
  let biChan = 0;
  let dungThayThe = 0;

  for (const row of input.rows) {
    const text = renderTemplate({ kind: input.kind, subject: input.subject, body: input.body, values: row.values });
    const html = input.bodyHtml ? renderTemplateHtml({ kind: input.kind, html: input.bodyHtml, values: row.values }) : null;
    const thieu: string[] = [];
    for (const result of [text, html]) {
      if (result && !result.ok) for (const key of result.missing) if (!thieu.includes(key)) thieu.push(key);
    }
    const thayThe = oDung.filter((key) => coThayThe.has(key) && trong(row.values, key) && !thieu.includes(key));
    if (thieu.length) biChan += 1;
    if (thayThe.length) dungThayThe += 1;
    if ((thieu.length || thayThe.length) && dong.length < KIEM_TRUOC_MAX_DONG) {
      dong.push({ key: row.key, fullName: row.fullName, thieu, thayThe });
    }
  }

  // Người bị chặn lên trước: đó là việc phải xử lý trước khi gửi.
  dong.sort((a, b) => Number(b.thieu.length > 0) - Number(a.thieu.length > 0));
  return { tong: input.rows.length, biChan, dungThayThe, oDung, dong };
}

/** Trạng thái của nút "Kiểm tra trước khi gửi" (app/actions/mail-kiem-truoc.ts). */
export type KiemTruocState = {
  ok: boolean;
  message: string | null;
  ketQua: KiemTruocKetQua | null;
  xemTruoc: { key: string; fullName: string; subject: string; html: string } | null;
  xemTruocLoi: string | null;
  /** Danh sách tùy chỉnh: người chưa đối chiếu chắc với Database, và ánh xạ bị tắt (VAM00057 đợt 2). */
  canhBao?: string[];
};

export const initialKiemTruocState: KiemTruocState = {
  ok: false,
  message: null,
  ketQua: null,
  xemTruoc: null,
  xemTruocLoi: null
};

