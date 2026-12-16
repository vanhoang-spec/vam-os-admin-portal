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
export const RECAP_STAT_PLACEHOLDERS = ["so_recap", "tu_ngay", "den_ngay", "tong_hop_recap"] as const;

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
  /** `recap_url` — chỉ thư tổng hợp cho mentor dùng. */
  url?: string | null;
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

/** Một recap trong khoảng: ngày tính (ngày đăng, thiếu thì ngày thay thế) và link bài nếu đọc được. */
export type RecapItem = { date: string; url: string | null };

/** Link bài chỉ nhận http(s): cột `recap_url` là chữ nhập tay, và nó sẽ thành một link trong thư. */
export function safeRecapUrl(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? text : null;
  } catch {
    return null;
  }
}

export function countRecapsInRange(rows: RecapNoticeRow[], range: RecapRange) {
  const { byMentee, ...rest } = collectRecapsInRange(rows, range);
  const counts = new Map<string, number>();
  for (const [mentee, items] of Array.from(byMentee)) counts.set(mentee, items.length);
  return { counts, ...rest };
}

/**
 * Recap trong khoảng của từng mentee, đủ ngày và link. Một cửa cho cả thư mentee (đếm) lẫn thư mentor
 * (liệt kê): hai lá cùng nói về một mentee thì phải cùng một con số. Recap đã xoá mềm (`deleted`) và
 * mọi trạng thái khác ngoài submitted / needs_review không được tính.
 */
export function collectRecapsInRange(rows: RecapNoticeRow[], range: RecapRange) {
  const byMentee = new Map<string, RecapItem[]>();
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
    const items = byMentee.get(row.menteePersonId) ?? [];
    items.push({ date, url: safeRecapUrl(row.url) });
    byMentee.set(row.menteePersonId, items);
  }
  for (const items of Array.from(byMentee.values())) items.sort((a, b) => a.date.localeCompare(b.date) || String(a.url).localeCompare(String(b.url)));
  return { byMentee, fallbackInRange, missingPosted, noDate, unlinked };
}

type TemplateText = { subject: string; body: string; bodyHtml?: string | null };

export function templateUsesRecapStats(template: TemplateText): boolean {
  const used = extractPlaceholders(`${template.subject}\n${template.body}\n${template.bodyHtml ?? ""}`);
  return RECAP_STAT_PLACEHOLDERS.some((key) => used.includes(key));
}

/** Câu chặn khi một mẫu có ô số liệu recap bị đem gửi bằng đường không có số liệu. */
export const RECAP_STATS_ELSEWHERE_MESSAGE =
  "Mẫu thư này dùng ô số liệu recap ({{so_recap}}, {{tu_ngay}}, {{den_ngay}}, {{tong_hop_recap}}), chỉ gửi được từ nút “Gửi Email” ở trang Tất cả recap.";

function templateParts(template: TemplateText) {
  return [template.body, ...(template.bodyHtml?.trim() ? [template.bodyHtml] : [])];
}

function missingKeys(template: TemplateText, keys: string[]) {
  const parts = templateParts(template);
  return keys.filter((key) => parts.some((part) => !extractPlaceholders(part).includes(key)));
}

/** Mẫu dùng cho thông báo recap phải có phần cá nhân ở CẢ bản chữ lẫn bản HTML; null là đạt. */
export function recapNoticeTemplateProblem(template: TemplateText): string | null {
  const missing = missingKeys(template, ["ten_nguoi_nhan", "so_recap"]);
  if (missing.length) {
    return `Nội dung mẫu thư chưa có ô ${missing.map((key) => `{{${key}}}`).join(", ")}. Sửa mẫu ở trang Mail rồi thử lại.`;
  }
  // Thư mentee không có bảng tổng hợp để điền: để lọt thì mọi lá bị chặn lúc gửi, giữa chừng một lô.
  if (extractPlaceholders(`${template.subject}\n${templateParts(template).join("\n")}`).includes("tong_hop_recap")) {
    return "Mẫu thư cho mentee không dùng được ô {{tong_hop_recap}} (chỉ dành cho thư gửi mentor). Chọn mẫu khác hoặc bỏ ô đó.";
  }
  return null;
}

/** Mẫu thư tổng hợp gửi mentor (VAM00056): cần tên người nhận và khối tổng hợp ở CẢ bản chữ lẫn HTML. */
export function mentorRecapTemplateProblem(template: TemplateText): string | null {
  const missing = missingKeys(template, ["ten_nguoi_nhan", "tong_hop_recap"]);
  if (!missing.length) return null;
  return `Mẫu thư cho mentor chưa có ô ${missing.map((key) => `{{${key}}}`).join(", ")}. Sửa mẫu ở trang Mail rồi thử lại.`;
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

// ─────────────────────────────────────────────────────────────────────────────
// Thư tổng hợp recap cho mentor + lọc đối tượng / tình trạng recap (VAM00056)
// ─────────────────────────────────────────────────────────────────────────────

export const RECAP_NOTICE_TARGETS = ["mentee", "mentor", "both"] as const;
export type RecapNoticeTarget = (typeof RECAP_NOTICE_TARGETS)[number];
export const RECAP_NOTICE_FILTERS = ["all", "has", "none"] as const;
export type RecapNoticeFilter = (typeof RECAP_NOTICE_FILTERS)[number];

/**
 * Đối tượng nhận và tình trạng recap, đọc lại từ form ở máy chủ. Ô trống là cách gọi cũ (chỉ mentee,
 * tất cả) — giữ nguyên luồng VAM00044. Giá trị lạ thì từ chối, không đoán.
 */
export function parseRecapNoticeChoice(
  target: unknown,
  filter: unknown
): { ok: true; target: RecapNoticeTarget; filter: RecapNoticeFilter } | { ok: false; message: string } {
  const t = String(target ?? "").trim() || "mentee";
  const f = String(filter ?? "").trim() || "all";
  if (!(RECAP_NOTICE_TARGETS as readonly string[]).includes(t)) return { ok: false, message: "Đối tượng nhận thư không hợp lệ." };
  if (!(RECAP_NOTICE_FILTERS as readonly string[]).includes(f)) return { ok: false, message: "Bộ lọc tình trạng recap không hợp lệ." };
  return { ok: true, target: t as RecapNoticeTarget, filter: f as RecapNoticeFilter };
}

export const includesMentee = (target: RecapNoticeTarget) => target !== "mentor";
export const includesMentor = (target: RecapNoticeTarget) => target !== "mentee";

/**
 * "Đã có recap": ít nhất một recap trong khoảng. Với mentor, con số là tổng recap của các mentee đang
 * liên kết, nên "có" nghĩa là ít nhất một mentee có recap — đúng quy tắc của phiếu.
 */
export function filterByRecapStatus<T extends { recapStats?: RecapStats }>(rows: T[], filter: RecapNoticeFilter): T[] {
  if (filter === "all") return rows;
  return rows.filter((row) => ((row.recapStats?.count ?? 0) > 0) === (filter === "has"));
}

/** Một mentee trong thư của mentor. */
export type MentorRecapEntry = { name: string; recaps: RecapItem[] };

export type RecapMatchLink = { mentorPersonId: string | null; menteePersonId: string | null; status: string | null };

/**
 * Gom mentee theo mentor từ các cặp ĐANG hoạt động của mùa. Chỉ cặp `active`: cặp đã dừng không còn là
 * "mentee đang được hướng dẫn", và mentor không được thấy recap của mentee không còn liên kết với mình.
 * Mentee trùng (hai dòng cặp cùng mentor) chỉ hiện một lần. Sắp theo tên để thư đọc được.
 */
export function groupMenteesByMentor(input: {
  matches: readonly RecapMatchLink[];
  menteeNames: ReadonlyMap<string, string>;
  recapsByMentee: ReadonlyMap<string, RecapItem[]>;
}): Map<string, MentorRecapEntry[]> {
  const menteesOf = new Map<string, Set<string>>();
  for (const match of input.matches) {
    if (match.status !== "active") continue;
    const mentor = String(match.mentorPersonId ?? "").trim();
    const mentee = String(match.menteePersonId ?? "").trim();
    if (!mentor || !mentee) continue;
    const set = menteesOf.get(mentor) ?? new Set<string>();
    set.add(mentee);
    menteesOf.set(mentor, set);
  }
  const grouped = new Map<string, MentorRecapEntry[]>();
  for (const [mentor, mentees] of Array.from(menteesOf)) {
    const entries = Array.from(mentees)
      .map((id) => ({
        id,
        name: String(input.menteeNames.get(id) ?? "").trim() || "(chưa có tên)",
        recaps: (input.recapsByMentee.get(id) ?? []).map((item) => ({ ...item }))
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi") || a.id.localeCompare(b.id))
      .map(({ name, recaps }) => ({ name, recaps }));
    grouped.set(mentor, entries);
  }
  return grouped;
}

export const mentorRecapTotal = (entries: readonly MentorRecapEntry[]) => entries.reduce((sum, entry) => sum + entry.recaps.length, 0);

const viDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

/** Khối chữ điền vào ô {{tong_hop_recap}}: mỗi mentee một đoạn, mỗi recap một dòng ngày + link. */
export function formatMentorRecapText(entries: readonly MentorRecapEntry[]): string {
  return entries
    .map((entry) =>
      [`${entry.name} – ${entry.recaps.length} Recap`, ...entry.recaps.map((item) => `Ngày ${viDate(item.date)}: ${item.url ?? "(chưa có link bài)"}`)].join("\n")
    )
    .join("\n\n");
}

/** Dạng chốt vào `merge_values` của dòng mentor: số liệu chung (ràng buộc database đòi) + bảng tổng hợp. */
export function toMentorRecapMergeValues(stats: RecapStats, entries: readonly MentorRecapEntry[]) {
  return {
    ...toRecapMergeValues(stats),
    tong_hop_recap: entries.map((entry) => ({ ten: entry.name, bai: entry.recaps.map((item) => ({ ngay: item.date, link: item.url })) }))
  };
}

/** Đọc lại bảng tổng hợp đã chốt. Hỏng ở bất kỳ chỗ nào thì null — không gửi thư thiếu mentee. */
export function readMentorRecapMergeValues(raw: unknown): MentorRecapEntry[] | null {
  const stats = readRecapMergeValues(raw);
  if (!stats) return null;
  const list = (raw as Record<string, unknown>).tong_hop_recap;
  if (!Array.isArray(list) || !list.length) return null;
  const entries: MentorRecapEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") return null;
    const { ten, bai } = item as Record<string, unknown>;
    if (typeof ten !== "string" || !ten.trim() || !Array.isArray(bai)) return null;
    const recaps: RecapItem[] = [];
    for (const post of bai) {
      if (!post || typeof post !== "object") return null;
      const { ngay, link } = post as Record<string, unknown>;
      if (typeof ngay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return null;
      if (link !== null && typeof link !== "string") return null;
      recaps.push({ date: ngay, url: link === null ? null : safeRecapUrl(link) });
    }
    entries.push({ name: ten.trim(), recaps });
  }
  // Tổng phải khớp số đã chốt: lệch nghĩa là dòng bị sửa tay nửa vời.
  if (mentorRecapTotal(entries) !== stats.count) return null;
  return entries;
}

/**
 * Chọn "Cả Mentee và Mentor": một địa chỉ chỉ nhận MỘT lá. Người vừa là mentee vừa là mentor đang
 * hướng dẫn giữ thư mentee (luồng VAM00044 giữ nguyên) và được kể ra trước khi bấm gửi.
 */
export function dropCrossDuplicates<T extends { email: string; fullName: string }>(mentees: readonly T[], mentors: readonly T[]) {
  const taken = new Set(mentees.map((row) => row.email));
  const kept: T[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  for (const row of mentors) {
    if (taken.has(row.email) || seen.has(row.email)) {
      dropped.push(row.fullName);
      continue;
    }
    seen.add(row.email);
    kept.push(row);
  }
  return { mentors: kept, dropped };
}

/**
 * Chữ ký của một bản xem trước: màn hình và máy chủ dựng bằng CÙNG một hàm. Lượt chỉ-mentee-tất-cả
 * giữ đúng dạng cũ (mẫu|từ|đến), mọi lựa chọn khác thêm phần đuôi.
 */
export function recapNoticeSignature(input: {
  templateId: string;
  mentorTemplateId: string;
  from: string;
  to: string;
  target: RecapNoticeTarget;
  filter: RecapNoticeFilter;
}): string {
  const base = [includesMentee(input.target) ? input.templateId : "", input.from, input.to];
  if (input.target === "mentee" && input.filter === "all") return [input.templateId, input.from, input.to].join("|");
  return [...base, input.target, input.filter, includesMentor(input.target) ? input.mentorTemplateId : ""].join("|");
}
