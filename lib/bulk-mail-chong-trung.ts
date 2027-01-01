import { createHash } from "crypto";

/**
 * Chống mở hai lô giống hệt nhau (VAM00068).
 *
 * Khoá lô (`email_batch_claim_run`) chỉ giữ cho MỘT lô không chạy hai lần cùng lúc. Hai yêu cầu
 * "Bắt đầu gửi" tới gần như đồng thời thì mỗi yêu cầu mở một lô riêng, khoá không thấy nhau, và mỗi
 * người nhận hai lá. Khoá của nút trên màn hình cũng không đủ: hai yêu cầu có thể tới từ hai cửa sổ.
 *
 * Cách chặn: id của lô được tính từ chính nội dung lượt gửi + khung thời gian. Hai yêu cầu giống hệt
 * tính ra cùng id, và khoá chính của `email_batches` chỉ cho một yêu cầu mở lô. Khung liền trước cũng
 * được tra, nên một lượt gửi bị chặn lặp lại trong 5–10 phút; sau đó gửi lại có chủ ý vẫn được.
 */
export const KHUNG_CHONG_TRUNG_MS = 5 * 60 * 1000;

/** Lô đóng vì lỗi (chưa lá nào đi) không chặn lượt thử lại: mỗi lượt thử lại dùng id kế tiếp. */
export const SO_LAN_THU_LAI = 5;

/** Dấu của một lượt gửi. Thứ tự người nhận không quan trọng; mọi thứ làm lá thư khác đi thì có. */
export function dauLuotGui(input: { chung: unknown[]; nguoiNhan: unknown[] }): string {
  const nguoiNhan = input.nguoiNhan.map((row) => JSON.stringify(row)).sort();
  return createHash("sha256").update(JSON.stringify([input.chung, nguoiNhan])).digest("hex");
}

function idLo(dau: string, khung: number, lan: number): string {
  const hex = createHash("sha256").update(`${dau}|${khung}|${lan}`).digest("hex");
  // Đóng dạng UUID v8 (id tự tính) để cột uuid nhận và nhìn vào biết không phải id ngẫu nhiên.
  const bien = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${bien}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Các id lượt gửi này có thể mang: khung hiện tại (để mở lô) và khung liền trước (để tra). */
export function idLoCuaLuotGui(dau: string, now: number): { hienTai: string[]; truoc: string[] } {
  const khung = Math.floor(now / KHUNG_CHONG_TRUNG_MS);
  const lan = Array.from({ length: SO_LAN_THU_LAI }, (_, index) => index);
  return { hienTai: lan.map((n) => idLo(dau, khung, n)), truoc: lan.map((n) => idLo(dau, khung - 1, n)) };
}

export const LO_TRUNG_MESSAGE =
  "Lượt gửi này trùng với một lô vừa mở (cùng mẫu thư, cùng danh sách), nên không mở thêm lô để tránh gửi hai lần. Xem lô đó ở lịch sử gửi; còn người chưa nhận thì bấm “Gửi tiếp”. Nếu thật sự muốn gửi lại, chờ 10 phút rồi gửi.";
