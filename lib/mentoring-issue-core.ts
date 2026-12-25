/**
 * Báo ban tổ chức — Mentoring issue: phần THUẦN (không I/O), kiểm được không cần bản giả database.
 *
 *   - kiemIssueMoi: kiểm lại MỌI thứ form công khai gửi lên. Người điền là bên thứ ba, tự đặt được mọi
 *     giá trị (kể cả mã vấn đề, đường dẫn bản thu) — ô đã lọc trên màn hình không phải một phép kiểm.
 *   - loaiAmThanhTuByteDau: loại tệp quyết bằng byte đầu, không tin MIME trình duyệt gửi.
 */
import {
  MENTORING_ISSUE_OPTIONS,
  NOI_DUNG_KHAC,
  isMentoringIssueCode,
  type MentoringIssueRole
} from "@/lib/mentoring-issue-options";

export const TEN_TOI_THIEU = 2;
export const TEN_TOI_DA = 120;
export const CHU_TOI_DA = 2000;
export const GHI_CHU_TOI_DA = 4000;
/** Trần một bản thu (trùng file_size_limit của kho). ~3 phút ở 32 kbps chỉ ~0,7 MB; Safari có thể to hơn. */
export const AM_THANH_TOI_DA_BYTE = 5 * 1024 * 1024;
export const THU_AM_TOI_DA_GIAY = 180;
/**
 * MỌI ngưỡng tần suất của hai trang công khai, đếm trong một giờ trượt. Một chỗ duy nhất: sửa ở đây là
 * đủ, cả máy chủ lẫn test đọc từ đây.
 *
 * Vì sao theo IP là 30 chứ không 5: mentor/mentee hay gửi từ Wi-Fi trường UEH hoặc mạng di động — hàng
 * chục người dùng CHUNG một IP công cộng. Khi BTC gửi link hàng loạt, nhiều người bấm trong cùng một giờ;
 * trần 5 chặn nhầm người thật chưa gửi lần nào. 30 báo cáo / 30 link thu âm mỗi giờ cho một IP đủ cho cả
 * một phòng dùng chung mạng (mỗi báo cáo xin tối đa 2 link: Nội dung khác + Đề xuất).
 *
 * Vì sao vẫn chặn được kẻ spam: một IP gửi liên tục chỉ ghi được 30 dòng / giờ; kẻ đổi IP liên tục đụng
 * trần CHUNG — 300 báo cáo / giờ (gấp nhiều lần lượt báo thật của cả một mùa trong một giờ) và 200 link
 * thu âm / giờ (≤ 200 tệp × 5 MB = 1 GB / giờ là trần xấu nhất của kho, và tệp mồ côi bị dọn sau 3 giờ).
 * Chạm trần chung thì mọi người đều phải chờ — đó là cái giá cố ý để database không bị làm đầy.
 */
export const TAN_SUAT = {
  baoCaoMoiIp: 30,
  linkThuAmMoiIp: 30,
  baoCaoToanBo: 300,
  linkThuAmToanBo: 200
} as const;
/** Câu báo khi chạm trần: trung tính — người nhận có thể chưa gửi lần nào (dùng chung IP với cả trường). */
export const LOI_NHIEU_LUOT = "Hệ thống đang nhận nhiều lượt gửi — bạn thử lại sau ít phút nhé.";

/**
 * IP người gửi, chỉ để băm giới hạn tần suất. Chỉ tin phần tử CUỐI của x-forwarded-for: Caddy ngoài cùng trên
 * VPS (không khai trusted_proxies) bỏ giá trị người gửi tự đặt và ghi IP kết nối thật vào đó. Không đọc
 * x-vercel-forwarded-for / x-real-ip: Caddy chuyển nguyên chúng từ người gửi. Đặt thêm proxy (Cloudflare...) trước
 * Caddy thì phải khai trusted_proxies, nếu không mọi người chung một IP.
 */
export function ipTuTieuDe(h: { get(name: string): string | null }): string | null {
  return h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || null;
}

export const KHO_AM_THANH = "mentoring-issue-audio";

export type TrangThaiIssue = "moi" | "dang_xu_ly" | "da_xu_ly";
export const TRANG_THAI_ISSUE: readonly TrangThaiIssue[] = ["moi", "dang_xu_ly", "da_xu_ly"];
export const TRANG_THAI_ISSUE_NHAN: Record<TrangThaiIssue, string> = {
  moi: "Mới",
  dang_xu_ly: "Đang xử lý",
  da_xu_ly: "Đã xử lý"
};
/** Trạng thái còn nợ việc — hiện trong "Công việc của tôi". */
export const TRANG_THAI_CON_VIEC: readonly TrangThaiIssue[] = ["moi", "dang_xu_ly"];

export function laTrangThaiIssue(value: unknown): value is TrangThaiIssue {
  return typeof value === "string" && (TRANG_THAI_ISSUE as readonly string[]).includes(value);
}

export function laVaiIssue(value: unknown): value is MentoringIssueRole {
  return value === "mentor" || value === "mentee";
}

/**
 * Đường dẫn bản thu trong kho: <băm IP 16 hex>/<uuid>. Máy chủ tự đặt khi cấp link tải lên; ở đây chỉ
 * kiểm hình dạng để không ai gửi kèm một đường dẫn lạ (thư mục khác, "..", kho khác).
 */
const DUONG_DAN_AM_THANH = /^[0-9a-f]{16}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function laDuongDanAmThanh(value: unknown): value is string {
  return typeof value === "string" && DUONG_DAN_AM_THANH.test(value);
}

export type LoaiAmThanh = "webm" | "ogg" | "mp4" | "wav";

/** MIME gốc (bỏ tham số codecs) mà kho nhận — trình duyệt gửi kèm khi tải lên. */
export const MIME_AM_THANH_KHO = ["audio/webm", "audio/ogg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav"] as const;

/** "audio/webm;codecs=opus" → "audio/webm". Loại ngoài danh sách kho → null (không tải lên). */
export function mimeGocAmThanh(value: unknown): string | null {
  const base = String(value ?? "").split(";")[0].trim().toLowerCase();
  return (MIME_AM_THANH_KHO as readonly string[]).includes(base) ? base : null;
}

function bytesEqual(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (bytes.length < offset + expected.length) return false;
  return expected.every((value, index) => bytes[offset + index] === value);
}

/**
 * Loại bản thu theo byte đầu:
 *   webm (EBML)  1A 45 DF A3            — Chrome/Android: audio/webm;codecs=opus
 *   ogg          "OggS"                 — Firefox
 *   mp4          "ftyp" ở byte 4..7     — iOS Safari: audio/mp4
 *   wav          "RIFF" … "WAVE" ở 8..11
 * Không khớp → null, dù trình duyệt khai MIME gì.
 */
export function loaiAmThanhTuByteDau(bytes: Uint8Array): LoaiAmThanh | null {
  if (bytesEqual(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3])) return "webm";
  if (bytesEqual(bytes, 0, [0x4f, 0x67, 0x67, 0x53])) return "ogg";
  if (bytesEqual(bytes, 4, [0x66, 0x74, 0x79, 0x70])) return "mp4";
  if (bytesEqual(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && bytesEqual(bytes, 8, [0x57, 0x41, 0x56, 0x45])) return "wav";
  return null;
}

/** Gộp khoảng trắng, bỏ ký tự điều khiển (trừ xuống dòng ở ô dài). */
function sach(value: unknown, giuXuongDong: boolean): string {
  const raw = typeof value === "string" ? value : "";
  let out = "";
  for (const ch of raw.normalize("NFC")) {
    const code = ch.charCodeAt(0);
    if (code === 10 && giuXuongDong) out += ch;
    else if (code < 32 || code === 127) out += " ";
    else out += ch;
  }
  return giuXuongDong ? out.replace(/[ \t]+/g, " ").trim() : out.replace(/\s+/g, " ").trim();
}

export type IssueMoi = {
  vai: MentoringIssueRole;
  tenNguoiBao: string;
  tenDoiPhuong: string;
  vanDe: string[];
  noiDungKhac: string | null;
  noiDungKhacAmThanh: string | null;
  deXuat: string | null;
  deXuatAmThanh: string | null;
};

export type KetQuaKiem<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

/**
 * Kiểm một báo cáo gửi từ form công khai. Trả lỗi theo từng ô (để form tô đỏ đúng ô).
 * Vai do trình duyệt gửi lên cùng lệnh gửi (trang nào gửi vai đó), nên người gửi tự đặt được: ở đây chỉ
 * kiểm hình dạng. Vai KHÔNG phải ranh giới quyền — ai cũng mở được cả hai trang công khai.
 */
export function kiemIssueMoi(vai: unknown, input: Record<string, unknown>): KetQuaKiem<IssueMoi> {
  const errors: Record<string, string> = {};
  if (!laVaiIssue(vai)) return { ok: false, errors: { form: "Không xác định được form." } };

  const tenNguoiBao = sach(input.tenNguoiBao, false);
  const tenDoiPhuong = sach(input.tenDoiPhuong, false);
  if (tenNguoiBao.length < TEN_TOI_THIEU) errors.tenNguoiBao = "Vui lòng nhập họ tên của bạn.";
  else if (tenNguoiBao.length > TEN_TOI_DA) errors.tenNguoiBao = `Họ tên tối đa ${TEN_TOI_DA} ký tự.`;
  if (tenDoiPhuong.length < TEN_TOI_THIEU) errors.tenDoiPhuong = vai === "mentor" ? "Vui lòng nhập họ tên mentee." : "Vui lòng nhập họ tên mentor.";
  else if (tenDoiPhuong.length > TEN_TOI_DA) errors.tenDoiPhuong = `Họ tên tối đa ${TEN_TOI_DA} ký tự.`;

  const raw = Array.isArray(input.vanDe) ? input.vanDe : [];
  const chon = new Set<string>();
  let maLa = false;
  for (const value of raw) {
    if (isMentoringIssueCode(value)) chon.add(value as string);
    else maLa = true;
  }
  // Giữ thứ tự của danh sách hằng, không theo thứ tự trình duyệt gửi.
  const vanDe = MENTORING_ISSUE_OPTIONS.map((o) => o.ma).filter((ma) => chon.has(ma));
  if (maLa) errors.vanDe = "Có mục vấn đề không hợp lệ — bạn tải lại trang rồi chọn lại nhé.";
  else if (vanDe.length === 0) errors.vanDe = "Vui lòng chọn ít nhất một vấn đề.";

  const coKhac = vanDe.includes(NOI_DUNG_KHAC);
  const noiDungKhac = coKhac ? sach(input.noiDungKhac, true) : "";
  const deXuat = sach(input.deXuat, true);
  if (noiDungKhac.length > CHU_TOI_DA) errors.noiDungKhac = `Nội dung tối đa ${CHU_TOI_DA} ký tự.`;
  if (deXuat.length > CHU_TOI_DA) errors.deXuat = `Đề xuất tối đa ${CHU_TOI_DA} ký tự.`;

  const amThanh = (value: unknown, field: string): string | null => {
    if (value === null || value === undefined || value === "") return null;
    if (!laDuongDanAmThanh(value)) {
      errors[field] = "Bản thu âm không hợp lệ — bạn xoá rồi thu lại nhé.";
      return null;
    }
    return value;
  };
  const noiDungKhacAmThanh = coKhac ? amThanh(input.noiDungKhacAmThanh, "noiDungKhac") : null;
  const deXuatAmThanh = amThanh(input.deXuatAmThanh, "deXuat");
  if (noiDungKhacAmThanh && noiDungKhacAmThanh === deXuatAmThanh) errors.deXuat = "Hai ô không dùng chung một bản thu.";
  if (coKhac && !noiDungKhac && !noiDungKhacAmThanh && !errors.noiDungKhac) {
    errors.noiDungKhac = "Bạn đã chọn “Nội dung khác”: vui lòng gõ nội dung hoặc thu âm.";
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      vai,
      tenNguoiBao,
      tenDoiPhuong,
      vanDe,
      noiDungKhac: noiDungKhac || null,
      noiDungKhacAmThanh,
      deXuat: deXuat || null,
      deXuatAmThanh
    }
  };
}

/** Ghi chú nội bộ: bỏ ký tự điều khiển, giữ xuống dòng, tối đa GHI_CHU_TOI_DA. Quá dài → null (từ chối). */
export function kiemGhiChu(value: unknown): string | null | undefined {
  const text = sach(value, true);
  if (text.length > GHI_CHU_TOI_DA) return undefined;
  return text || null;
}

/** Tên mentor / mentee của một báo cáo, theo vai người điền. */
export function tenTheoVai(row: { vai_nguoi_bao: string; ten_nguoi_bao: string; ten_doi_phuong: string }): { mentor: string; mentee: string } {
  return row.vai_nguoi_bao === "mentor"
    ? { mentor: row.ten_nguoi_bao, mentee: row.ten_doi_phuong }
    : { mentor: row.ten_doi_phuong, mentee: row.ten_nguoi_bao };
}
