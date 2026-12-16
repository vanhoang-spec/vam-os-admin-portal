/**
 * VAM00053 đợt 1: phân tích nhu cầu mentee bằng AI — phần THUẦN (không DB, không mạng).
 *
 * Đợt 1 chỉ quét HỒ SƠ mentee (recap để đợt 2). Hồ sơ đã gắn nhãn thì không quét lại.
 * Trước khi gửi AI: chỉ lấy vài trường mô tả ngành / mối quan tâm, rồi lọc email, SĐT,
 * MSSV, URL; không gửi họ tên, mã mentee hay id thật (AI chỉ thấy mã tạm p1, p2…).
 */
import { createHash } from "node:crypto";

export const NEED_CATEGORIES = [
  { id: 1, label: "Sales" },
  { id: 2, label: "Marketing / Truyền thông / Thiết kế" },
  { id: 3, label: "Kế toán - Kiểm toán" },
  { id: 4, label: "Nhân sự & Phát triển bản thân" },
  { id: 5, label: "Data / Công nghệ / AI" },
  { id: 6, label: "Logistics / Supply Chain" },
  { id: 7, label: "Du lịch / Khách sạn / Sự kiện" },
  { id: 8, label: "Ngân hàng / Bảo hiểm / Tài chính" },
  { id: 9, label: "Thể thao / Sức khoẻ" },
  { id: 10, label: "Khởi nghiệp" }
] as const;

/** Nhãn 0 = "Chưa đủ cơ sở phân loại" — không ép vào nhóm nào. */
export const UNCLASSIFIED = 0;
export const UNCLASSIFIED_LABEL = "Chưa đủ cơ sở phân loại";

/** Trần mỗi lần bấm Quét: số hồ sơ mới, hồ sơ mỗi lời gọi, ký tự mỗi hồ sơ, token ước tính. */
export const SCAN_LIMITS = {
  maxProfilesPerScan: 120,
  profilesPerCall: 30,
  maxCharsPerProfile: 600,
  maxPromptTokensPerScan: 60_000
} as const;

export const PROFILE_SOURCE = "mentee_profile";

export type MenteeProfileRow = {
  id: string;
  person_id: string | null;
  university: string | null;
  school_raw: string | null;
  major: string | null;
  year_of_study: string | null;
  career_interest: string | null;
  target_industry: string | null;
};

export type NeedLabel = { person_id: string | null; category: number; needs: string[] };

/** Lọc thông tin định danh còn sót trong chữ tự do. */
export function scrubPii(text: string, extraNames: string[] = []): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/(\+?84|0)[\s.-]?\d{2,3}([\s.-]?\d{3}){2}\b/g, "[sđt]")
    .replace(/\b\d{8,13}\b/g, "[số]");
  for (const name of extraNames) {
    const n = name.trim();
    if (n.length < 2) continue;
    out = out.split(n).join("[tên]");
  }
  return out;
}

/** Văn bản gửi AI cho một hồ sơ: chỉ các trường ngành / mối quan tâm, đã lọc PII và cắt độ dài. */
export function profileToText(p: MenteeProfileRow, extraNames: string[] = []): string {
  const parts: [string, string | null][] = [
    ["Trường", p.university ?? p.school_raw],
    ["Ngành học", p.major],
    ["Năm học", p.year_of_study],
    ["Định hướng nghề", p.career_interest],
    ["Ngành mục tiêu", p.target_industry]
  ];
  const text = parts
    .filter(([, v]) => v && v.trim())
    .map(([k, v]) => `${k}: ${v!.trim()}`)
    .join("; ");
  return scrubPii(text, extraNames).slice(0, SCAN_LIMITS.maxCharsPerProfile);
}

export function contentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Ước token thô cho tiếng Việt (~3 ký tự / token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/** Chọn hồ sơ CHƯA gắn nhãn, theo trần số hồ sơ, bỏ hồ sơ trống. */
export function pickNewProfiles(
  profiles: MenteeProfileRow[],
  labeledIds: Set<string>
): { picked: { row: MenteeProfileRow; text: string }[]; remaining: number } {
  const fresh = profiles
    .filter((p) => !labeledIds.has(p.id))
    .map((row) => ({ row, text: profileToText(row) }));
  const picked = fresh.slice(0, SCAN_LIMITS.maxProfilesPerScan);
  return { picked, remaining: fresh.length - picked.length };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function labelPrompt(batch: { alias: string; text: string }[]) {
  const cats = NEED_CATEGORIES.map((c) => `${c.id}. ${c.label}`).join("\n");
  return [
    {
      role: "system" as const,
      content:
        "Bạn phân loại hồ sơ sinh viên tham gia chương trình mentoring vào đúng MỘT nhóm chuyên ngành mà họ quan tâm nhất.\n" +
        `Danh sách nhóm:\n${cats}\n` +
        "Nếu hồ sơ không đủ thông tin để xếp nhóm thì trả nhom = 0. KHÔNG suy diễn, KHÔNG ép vào nhóm.\n" +
        "nhu_cau: tối đa 3 cụm từ ngắn (≤ 12 từ) nêu nhu cầu / mối quan tâm có THẬT trong hồ sơ; không có thì để [].\n" +
        'Trả JSON: {"items":[{"id":"p1","nhom":2,"nhu_cau":["..."]}]}'
    },
    { role: "user" as const, content: batch.map((b) => `${b.alias}: ${b.text || "(trống)"}`).join("\n") }
  ];
}

/** Đọc nhãn AI trả về — không tin thẳng: id lạ bỏ, nhóm ngoài 0–10 thành 0. */
export function parseLabels(raw: unknown, aliases: Set<string>): Map<string, { category: number; needs: string[] }> {
  const out = new Map<string, { category: number; needs: string[] }>();
  const items = (raw as { items?: unknown })?.items;
  if (!Array.isArray(items)) return out;
  for (const item of items) {
    const it = item as { id?: unknown; nhom?: unknown; nhu_cau?: unknown };
    if (typeof it.id !== "string" || !aliases.has(it.id)) continue;
    const n = Number(it.nhom);
    const category = Number.isInteger(n) && n >= 1 && n <= 10 ? n : UNCLASSIFIED;
    const needs = Array.isArray(it.nhu_cau)
      ? it.nhu_cau.filter((s): s is string => typeof s === "string" && s.trim() !== "").map((s) => scrubPii(s.trim()).slice(0, 120)).slice(0, 3)
      : [];
    out.set(it.id, { category, needs });
  }
  return out;
}

export type CategoryResult = {
  category: number;
  label: string;
  rank: number | null;
  count: number;
  rate: number;
  needs: { text: string; count: number }[];
  topics: string[];
};

export type ScanSummary = { totalMentees: number; categories: CategoryResult[] };

/**
 * Gom nhãn thành bảng xếp hạng. Đếm theo NGƯỜI (person_id distinct) nên một mentee
 * có hồ sơ ở nhiều mùa không bị tính trùng; nhãn của hồ sơ đã xoá không có trong labels nên tự loại.
 */
export function aggregate(labels: NeedLabel[], totalMentees: number): ScanSummary {
  const people = new Map<number, Set<string>>();
  const needs = new Map<number, Map<string, number>>();
  labels.forEach((l, i) => {
    const who = l.person_id ?? `__khong_ro_${i}`;
    if (!people.has(l.category)) people.set(l.category, new Set());
    people.get(l.category)!.add(who);
    const m = needs.get(l.category) ?? new Map<string, number>();
    for (const n of l.needs) {
      const key = n.toLowerCase();
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    needs.set(l.category, m);
  });
  const make = (category: number, label: string): CategoryResult => {
    const count = people.get(category)?.size ?? 0;
    const needList = Array.from((needs.get(category) ?? new Map<string, number>()).entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([text, c]) => ({ text, count: c }));
    return { category, label, rank: null, count, rate: totalMentees > 0 ? count / totalMentees : 0, needs: needList, topics: [] };
  };
  const ranked = NEED_CATEGORIES.map((c) => make(c.id, c.label)).sort((a, b) => b.count - a.count || a.category - b.category);
  ranked.forEach((r, i) => (r.rank = i + 1));
  return { totalMentees, categories: [...ranked, make(UNCLASSIFIED, UNCLASSIFIED_LABEL)] };
}

/** Lời gọi tổng hợp: chỉ gửi số liệu đã gom (không có hồ sơ). */
export function topicPrompt(summary: ScanSummary) {
  const lines = summary.categories
    .filter((c) => c.category !== UNCLASSIFIED && c.count > 0)
    .map((c) => `Nhóm ${c.category} (${c.label}): ${c.count} mentee; nhu cầu: ${c.needs.map((n) => `${n.text} (${n.count})`).join("; ") || "chưa có"}`);
  return [
    {
      role: "system" as const,
      content:
        "Bạn giúp Ban tổ chức chương trình mentoring chọn chủ đề Content để mời chuyên gia chia sẻ.\n" +
        "Với mỗi nhóm, đề xuất tối đa 3 chủ đề cụ thể, CHỈ dựa trên nhu cầu đã liệt kê. Nhóm không có nhu cầu cụ thể thì trả mảng rỗng, không tự tạo nhu cầu.\n" +
        'Trả JSON: {"groups":[{"nhom":2,"chu_de":["..."]}]}'
    },
    { role: "user" as const, content: lines.join("\n") }
  ];
}

export function applyTopics(summary: ScanSummary, raw: unknown): ScanSummary {
  const groups = (raw as { groups?: unknown })?.groups;
  const map = new Map<number, string[]>();
  if (Array.isArray(groups)) {
    for (const g of groups) {
      const x = g as { nhom?: unknown; chu_de?: unknown };
      const n = Number(x.nhom);
      if (!Array.isArray(x.chu_de)) continue;
      map.set(n, x.chu_de.filter((s): s is string => typeof s === "string" && s.trim() !== "").map((s) => s.trim().slice(0, 160)).slice(0, 3));
    }
  }
  return {
    ...summary,
    categories: summary.categories.map((c) =>
      c.category !== UNCLASSIFIED && c.count > 0 && c.needs.length > 0 ? { ...c, topics: map.get(c.category) ?? [] } : c
    )
  };
}
