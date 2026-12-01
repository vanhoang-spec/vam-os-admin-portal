/**
 * lib/bulk-mail-recap-notice-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Phần thuần của mail thông báo recap (VAM00044): khoảng ngày admin chọn, recap nào rơi vào khoảng,
 * và các ô điền chỉ lô này mới có số liệu. Không I/O.
 */

import { FACEBOOK_SCAN_SOURCE, isFirstFacebookScan } from "@/lib/bulk-mail-recap-core";
import { parseVietnamDateInput } from "@/lib/event-datetime";
import { extractPlaceholders } from "@/lib/email-templates-core";

export const RECAP_NOTICE_AUDIENCE = "mentee_recap_notice" as const;

/** Ô điền lấy từ số liệu chốt của lô thông báo recap; mọi lô khác không có gì để điền vào. */
export const RECAP_STAT_PLACEHOLDERS = ["so_recap", "tu_ngay", "den_ngay"] as const;

/** Khoảng ngày `YYYY-MM-DD`, tính cả hai đầu. */
export type RecapRange = { from: string; to: string };
/** Số liệu của một người nhận, chốt vào lô. */
export type RecapStats = RecapRange & { count: number };

export type RecapNoticeStats = {
  /** Tổng recap được tính cho những người sẽ nhận thư. */
  recaps: number;
  /** Số người nhận có 0 recap trong khoảng. */
  zero: number;
  /** Recap trong khoảng phải dùng ngày thay thế vì thiếu ngày đăng. */
  fallbackInRange: number;
  /** Recap thiếu ngày đăng của cả mùa (kể cả ngoài khoảng). */
  missingPosted: number;
  noDate: number;
  unlinked: number;
};

export function parseRecapRange(from: unknown, to: unknown): { ok: true; range: RecapRange } | { ok: false; message: string } {
  const start = parseVietnamDateInput(from);
  const end = parseVietnamDateInput(to);
  if (!start || !end) return { ok: false, message: "Nhập ngày bắt đầu và ngày kết thúc theo dạng DD/MM/YYYY." };
  if (start > end) return { ok: false, message: "Ngày bắt đầu phải trước hoặc trùng ngày kết thúc." };
  return { ok: true, range: { from: start, to: end } };
}

export type RecapNoticeRow = {
  menteePersonId: string | null;
  meetingDate: string | null;
  status: string;
  capturedBy: string | null;
  createdAt: string | null;
  postedDate: string | null;
};

/** 212 bài của đợt quét đầu đều đăng 8–19/11/2026: buổi gặp trước tháng 11 tính từ ngày đầu của đợt. */
const FIRST_SCAN_FIRST_DAY = "2026-11-08";
const FIRST_SCAN_LAST_DAY = "2026-11-30";
const DAY = /^\d{4}-\d{2}-\d{2}/;

/**
 * Ngày để xếp một recap vào khoảng: ngày đăng; thiếu thì NGÀY GẶP, có đánh dấu để màn hình nói ra.
 * Cùng tinh thần `recapPostedMonth`: bài của đợt quét Facebook đầu luôn thuộc tháng 11/2026.
 */
export function recapEffectiveDate(row: RecapNoticeRow): { date: string | null; fallback: boolean } {
  const posted = String(row.postedDate ?? "").trim();
  if (DAY.test(posted)) return { date: posted.slice(0, 10), fallback: false };
  const met = String(row.meetingDate ?? "").trim();
  if (!DAY.test(met)) return { date: null, fallback: true };
  const day = met.slice(0, 10);
  if (row.capturedBy === FACEBOOK_SCAN_SOURCE && isFirstFacebookScan(row)) {
    if (day < "2026-11-01") return { date: FIRST_SCAN_FIRST_DAY, fallback: true };
    if (day > FIRST_SCAN_LAST_DAY) return { date: FIRST_SCAN_LAST_DAY, fallback: true };
  }
  return { date: day, fallback: true };
}

export function countRecapsInRange(rows: RecapNoticeRow[], range: RecapRange) {
  const counts = new Map<string, number>();
  let fallbackInRange = 0;
  let missingPosted = 0;
  let noDate = 0;
  let unlinked = 0;
  for (const row of rows) {
    if (row.status !== "submitted" && row.status !== "needs_review") continue;
    const { date, fallback } = recapEffectiveDate(row);
    if (fallback) missingPosted += 1;
    if (!date) {
      noDate += 1;
      continue;
    }
    if (date < range.from || date > range.to) continue;
    if (!row.menteePersonId) {
      unlinked += 1;
      continue;
    }
    if (fallback) fallbackInRange += 1;
    counts.set(row.menteePersonId, (counts.get(row.menteePersonId) ?? 0) + 1);
  }
  return { counts, fallbackInRange, missingPosted, noDate, unlinked };
}

type TemplateText = { subject: string; body: string; bodyHtml?: string | null };

export function templateUsesRecapStats(template: TemplateText): boolean {
  const used = extractPlaceholders(`${template.subject}\n${template.body}\n${template.bodyHtml ?? ""}`);
  return RECAP_STAT_PLACEHOLDERS.some((key) => used.includes(key));
}

/** Câu chặn khi một mẫu có ô số liệu recap bị đem gửi bằng đường không có số liệu. */
export const RECAP_STATS_ELSEWHERE_MESSAGE =
  "Mẫu thư này dùng ô số liệu recap ({{so_recap}}, {{tu_ngay}}, {{den_ngay}}), chỉ gửi được từ nút “Gửi Email” ở trang Tất cả recap.";

/** Mẫu dùng cho thông báo recap phải có phần cá nhân ở CẢ bản chữ lẫn bản HTML; null là đạt. */
export function recapNoticeTemplateProblem(template: TemplateText): string | null {
  const parts = [template.body, ...(template.bodyHtml?.trim() ? [template.bodyHtml] : [])];
  const missing = ["ten_nguoi_nhan", "so_recap"].filter((key) => parts.some((part) => !extractPlaceholders(part).includes(key)));
  if (!missing.length) return null;
  return `Nội dung mẫu thư chưa có ô ${missing.map((key) => `{{${key}}}`).join(", ")}. Sửa mẫu ở trang Mail rồi thử lại.`;
}

/** Dạng ghi vào `email_batch_recipients.merge_values`. */
export function toRecapMergeValues(stats: RecapStats) {
  return { so_recap: stats.count, tu_ngay: stats.from, den_ngay: stats.to };
}

/** Đọc lại số liệu chốt. Hỏng thì null — tuyệt đối không suy thành 0. */
export function readRecapMergeValues(raw: unknown): RecapStats | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { so_recap: count, tu_ngay: from, den_ngay: to } = raw as Record<string, unknown>;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return null;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (typeof from !== "string" || typeof to !== "string" || !day.test(from) || !day.test(to)) return null;
  return { count, from, to };
}
