// Phần thuần của hai thẻ nạp recap trên /operations/monthly.

/** Lịch chạy mỗi thứ Bảy: quá một tuần + 26 giờ mà không có lần chạy nào là đã lỡ một kỳ. */
export const RECAP_SYNC_STALE_HOURS = 7 * 24 + 26;

export type RecapSyncRun = {
  ran_at: string;
  posts_read: number;
  inserted: number;
  needs_review: number;
  duplicate: number;
  pending: number;
  skipped_existing: number;
  skipped_deleted: number;
  error_code: string | null;
};

export type RecapSyncPending = {
  id: string;
  mentee_code: string;
  reason: string;
  suggestion: string | null;
  recap_url: string;
  meeting_date: string;
};

export function recapSyncHealth(run: RecapSyncRun | null, now: Date) {
  if (!run) return { tone: "none" as const, message: "Chưa có lần nạp nào." };
  if (run.error_code) return { tone: "bad" as const, message: `Lần nạp gần nhất bị lỗi (${run.error_code}).` };
  const hours = (now.getTime() - new Date(run.ran_at).getTime()) / 3_600_000;
  if (!(hours <= RECAP_SYNC_STALE_HOURS)) return { tone: "bad" as const, message: "Hơn một tuần chưa có lần nạp nào." };
  return { tone: "ok" as const, message: "Đang chạy bình thường." };
}

const REASONS: Record<string, string> = {
  khong_co_cap: "Không tìm thấy cặp",
  nhieu_cap: "Khớp nhiều cặp",
  diem_thap: "Thông tin trong bài lệch với cặp",
  da_sua: "Bài đã bị sửa sau khi nạp"
};
export function pendingReasonLabel(reason: string) {
  return REASONS[reason] ?? reason;
}

/** Link từ file quét là dữ liệu ngoài: chỉ cho bấm khi là https tới Facebook. */
export function safeFacebookUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)facebook\.com$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

const RESULTS: Record<string, string> = {
  DA_GHEP: "Đã ghép. Recap vào danh sách ở trạng thái cần xem xét.",
  BO_QUA: "Đã bỏ qua bài này.",
  DA_XU_LY: "Bài này đã được xử lý trước đó.",
  KHONG_CO_CAP: "Không có cặp nào của mùa này với mã mentee đó (tính tới ngày gặp).",
  NHIEU_CAP: "Mã mentee này có nhiều cặp, chưa ghép tự động được.",
  DA_CO: "Bài này đã có recap cho mentee đó, hoặc đã từng bị xoá."
};
export function ghepResultMessage(code: string) {
  return RESULTS[code] ?? "Chưa thực hiện được. Tải lại trang rồi thử lại.";
}
