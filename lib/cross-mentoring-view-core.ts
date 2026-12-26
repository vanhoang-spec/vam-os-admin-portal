/**
 * lib/cross-mentoring-view-core.ts — màn hình Cross Mentoring (VAM00061 giai đoạn 3), phần thuần: hình dạng dữ liệu, bộ
 * lọc (mục 5 thẻ "Flow hệ thống" của đặc tả), sắp xếp, ô số liệu, cột Excel, câu lịch sử.
 */
import {
  CROSS_GROUP_STATUS_LABELS,
  CROSS_REGISTRATION_STATE_LABELS,
  crossMonthKey,
  type CrossGroupStatus,
  type CrossProfileState,
  type CrossRegistrationState
} from "@/lib/cross-mentoring-core";
import { foldLabel, type CustomFormAvailability } from "@/lib/custom-form-core";
import { formatDate, vietnamDateKey } from "@/lib/utils";

export const CROSS_PATH = "/operations/cross-mentoring";

export type CrossMenteeRow = {
  id: string;
  personId: string | null;
  code: string;
  name: string;
  email: string;
  phone: string;
  year: string;
  primaryMentorName: string;
  industry: string;
  position: string;
  topics: string[];
  topicOther: string;
  problem: string;
  goal: string;
  level: string;
  talked: string;
  format: string;
  submittedAt: string;
  state: CrossRegistrationState;
  profile: CrossProfileState;
  /** Nhóm đang giữ đăng ký này (kể cả nháp). */
  groupId: string | null;
  groupCode: string | null;
  /** Số nhóm Đã chốt / Đã gửi mail mà NGƯỜI này đang tham gia, tính cả các đăng ký khác của họ. */
  groupCount: number;
  /** Đăng ký Cross Mentor của Mentor chính đang ghép với mentee này, để cảnh báo trùng. */
  primaryMentorIds: string[];
};

export type CrossMentorRow = {
  id: string;
  personId: string | null;
  name: string;
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
  years: string;
  industries: string[];
  industryOther: string;
  expertise: string;
  topics: string;
  format: string;
  used: number;
  max: number;
  submittedAt: string;
  profile: CrossProfileState;
};

export type CrossGroupRow = {
  id: string;
  code: string;
  field: string;
  status: CrossGroupStatus;
  mailStarted: boolean;
  mentorId: string | null;
  mentorName: string;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  finalizedAt: string | null;
  sentAt: string | null;
  cancelledAt: string | null;
  cancelReason: string;
  overLimitReason: string;
  memberIds: string[];
  memberNames: string[];
};

export type CrossFormRow = {
  id: string;
  role: "mentee" | "mentor";
  title: string;
  status: "draft" | "published" | "closed";
  availability: CustomFormAvailability;
};

/** Lựa chọn của từng bộ lọc: lấy từ câu hỏi trên form, cộng giá trị cũ còn nằm trong đăng ký. */
export type CrossFilterOptions = {
  mentee: { industry: string[]; topics: string[]; level: string[]; format: string[]; year: string[]; talked: string[] };
  mentor: { industries: string[]; format: string[] };
};

export type CrossBoard = {
  groups: CrossGroupRow[];
  mentees: CrossMenteeRow[];
  mentors: CrossMentorRow[];
  forms: CrossFormRow[];
  fields: string[];
  options: CrossFilterOptions;
};

// ── Tìm và lọc ──────────────────────────────────────────────────────────────

/** Không phân biệt hoa thường, dấu; khớp một phần chữ. */
function matchesSearch(query: string, values: readonly string[]): boolean {
  const needle = foldLabel(query);
  return !needle || values.some((v) => foldLabel(v).includes(needle));
}

/** Trong một bộ lọc là HOẶC; không chọn gì = không lọc. */
const anyOf = (chosen: readonly string[], values: readonly string[]) => chosen.length === 0 || values.some((v) => chosen.includes(v));

const isFlexible = (format: string) => foldLabel(format) === "linh hoat";
/** Chọn Online hoặc Offline thì "Linh hoạt" cũng hiện. */
const matchesFormat = (chosen: readonly string[], format: string) => anyOf(chosen, [format]) || isFlexible(format);

export type CrossMenteeFilter = {
  search: string;
  industry: string[];
  topics: string[];
  level: string[];
  format: string[];
  year: string[];
  talked: string[];
  state: CrossRegistrationState[];
};
export const EMPTY_MENTEE_FILTER: CrossMenteeFilter = { search: "", industry: [], topics: [], level: [], format: [], year: [], talked: [], state: [] };

const STATE_ORDER: Record<CrossRegistrationState, number> = { long_waiting: 0, waiting: 1, grouped: 2 };

/** Chờ lâu lên đầu, trong mỗi nhãn thì ai gửi trước lên trước. */
export function filterCrossMentees(rows: readonly CrossMenteeRow[], filter: CrossMenteeFilter): CrossMenteeRow[] {
  return rows
    .filter(
      (r) =>
        matchesSearch(filter.search, [r.name, r.code, r.email]) &&
        anyOf(filter.industry, [r.industry]) &&
        anyOf(filter.topics, r.topics) &&
        anyOf(filter.level, [r.level]) &&
        matchesFormat(filter.format, r.format) &&
        anyOf(filter.year, [r.year]) &&
        anyOf(filter.talked, [r.talked]) &&
        anyOf(filter.state, [r.state])
    )
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || Date.parse(a.submittedAt) - Date.parse(b.submittedAt));
}

export type CrossMentorFilter = {
  search: string;
  industries: string[];
  topic: string;
  format: string[];
  max: "" | "1" | "2";
  room: "" | "open" | "full";
};
export const EMPTY_MENTOR_FILTER: CrossMentorFilter = { search: "", industries: [], topic: "", format: [], max: "", room: "" };

export const isCrossMentorFull = (mentor: Pick<CrossMentorRow, "used" | "max">) => mentor.used >= mentor.max;
const isOther = (option: string) => foldLabel(option) === "khac";

const words = (value: string) => ` ${foldLabel(value).split(/[^a-z0-9]+/).filter(Boolean).join(" ")} `;

/**
 * Mức liên quan của mentor với lĩnh vực nhóm: 2 = chọn đúng ngành đó; 1 = ngành tự ghi, chuyên sâu hoặc chủ đề có nhắc
 * tới một phần tên ngành ("Marketing – Truyền thông" → "marketing"); 0 = không thấy. Chỉ để xếp thứ tự, không loại ai.
 */
export function crossMentorRelevance(mentor: Pick<CrossMentorRow, "industries" | "industryOther" | "expertise" | "topics">, field: string): 0 | 1 | 2 {
  if (!field.trim()) return 0;
  if (mentor.industries.some((i) => foldLabel(i) === foldLabel(field))) return 2;
  const text = words([mentor.industryOther, mentor.expertise, mentor.topics].join(" . "));
  return field.split(/[–-]/).map(words).some((part) => part.trim() && text.includes(part)) ? 1 : 0;
}

/** Liên quan lĩnh vực nhóm → còn nhiều chỗ → tên A–Z. Ngoài cửa sổ nhóm thì `field` rỗng. */
export function filterCrossMentors(rows: readonly CrossMentorRow[], filter: CrossMentorFilter, field = ""): CrossMentorRow[] {
  const other = filter.industries.some(isOther);
  return rows
    .filter(
      (r) =>
        // Chọn "Khác" thì ô tìm soi cả câu ghi rõ ngành.
        matchesSearch(filter.search, [r.name, r.company, r.jobTitle, ...(other ? [r.industryOther] : [])]) &&
        (anyOf(filter.industries, r.industries) || (other && r.industryOther !== "")) &&
        matchesSearch(filter.topic, [r.expertise, r.topics]) &&
        matchesFormat(filter.format, r.format) &&
        (filter.max === "" || String(r.max) === filter.max) &&
        (filter.room === "" || isCrossMentorFull(r) === (filter.room === "full"))
    )
    .map((row) => ({ row, relevance: crossMentorRelevance(row, field) }))
    .sort((a, b) => b.relevance - a.relevance || b.row.max - b.row.used - (a.row.max - a.row.used) || a.row.name.localeCompare(b.row.name, "vi"))
    .map(({ row }) => row);
}

export type CrossGroupFilter = { search: string; status: CrossGroupStatus[]; field: string[]; creator: string; from: string; to: string };
/** Mặc định ẩn Đã hủy. */
export const DEFAULT_GROUP_FILTER: CrossGroupFilter = { search: "", status: ["draft", "finalized", "sent"], field: [], creator: "", from: "", to: "" };

export type CrossGroupSortKey = "code" | "field" | "members" | "mentor" | "creator" | "createdAt" | "status";
export type CrossGroupSort = { key: CrossGroupSortKey; desc: boolean };
export const DEFAULT_GROUP_SORT: CrossGroupSort = { key: "createdAt", desc: true };

const STATUS_ORDER: Record<CrossGroupStatus, number> = { draft: 0, finalized: 1, sent: 2, cancelled: 3 };
const compareText = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true });
const GROUP_COMPARE: Record<CrossGroupSortKey, (a: CrossGroupRow, b: CrossGroupRow) => number> = {
  code: (a, b) => compareText(a.code, b.code),
  field: (a, b) => compareText(a.field, b.field),
  members: (a, b) => a.memberIds.length - b.memberIds.length,
  mentor: (a, b) => compareText(a.mentorName, b.mentorName),
  creator: (a, b) => compareText(a.createdByName, b.createdByName),
  createdAt: (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  status: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
};

export function filterCrossGroups(rows: readonly CrossGroupRow[], filter: CrossGroupFilter, sort: CrossGroupSort = DEFAULT_GROUP_SORT): CrossGroupRow[] {
  const compare = GROUP_COMPARE[sort.key];
  return rows
    .filter((r) => {
      // Ngày theo giờ Việt Nam, cùng dạng YYYY-MM-DD với ô chọn ngày nên so chữ là đủ.
      const day = vietnamDateKey(r.createdAt) ?? "";
      return (
        matchesSearch(filter.search, [r.code, r.mentorName, ...r.memberNames]) &&
        anyOf(filter.status, [r.status]) &&
        anyOf(filter.field, [r.field]) &&
        (!filter.creator || r.createdById === filter.creator) &&
        (!filter.from || day >= filter.from) &&
        (!filter.to || day <= filter.to)
      );
    })
    .sort((a, b) => (sort.desc ? -compare(a, b) : compare(a, b)) || compareText(b.code, a.code));
}

/** Khoảng ngày của tháng hiện tại (giờ Việt Nam) cho nút "Tháng này". */
export function crossThisMonth(nowMs: number): { from: string; to: string } {
  const from = crossMonthKey(new Date(nowMs)) ?? "";
  const [year, month] = from.split("-").map(Number);
  return { from, to: `${from.slice(0, 8)}${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}` };
}

/** Danh sách lựa chọn không trùng, giữ thứ tự gặp trước; bỏ ô trống. */
export function uniqueOptions(...lists: ReadonlyArray<readonly string[]>): string[] {
  return Array.from(new Set(lists.flat().filter((v) => v.trim() !== "")));
}

// ── Ô số liệu ───────────────────────────────────────────────────────────────

export function crossStats(board: Pick<CrossBoard, "groups" | "mentees" | "mentors">, nowMs: number) {
  const month = crossMonthKey(new Date(nowMs));
  const longWaiting = board.mentees.filter((m) => m.state === "long_waiting").length;
  // Một người đăng ký bằng hai email vẫn là một mentor: hạn mức cũng gộp theo hồ sơ.
  const open = board.mentors.filter((m) => m.profile !== "deleted" && !isCrossMentorFull(m));
  return {
    groupsThisMonth: board.groups.filter((g) => crossMonthKey(g.createdAt) === month).length,
    waiting: board.mentees.filter((m) => m.state !== "grouped").length,
    longWaiting,
    openMentors: new Set(open.map((m) => m.personId ?? m.id)).size
  };
}

// ── Cửa sổ nhóm ─────────────────────────────────────────────────────────────

/** Vì sao không thêm được đăng ký này vào nhóm đang mở; null = thêm được. `groupId` rỗng khi tạo nhóm mới. */
export function crossPickProblem(row: CrossMenteeRow, members: readonly CrossMenteeRow[], groupId: string | null): string | null {
  if (row.groupId && row.groupId !== groupId) return `Đang ở nhóm ${row.groupCode}`;
  if (row.profile === "deleted") return "Hồ sơ đã xóa khỏi hệ thống";
  const same = members.some((m) => m.id !== row.id && (m.email === row.email || (m.personId !== null && m.personId === row.personId)));
  return same ? "Bạn này đã có trong nhóm bằng đăng ký khác" : null;
}

export const isPrimaryMentorOf = (mentorId: string | null, mentee: Pick<CrossMenteeRow, "primaryMentorIds">) =>
  mentorId !== null && mentee.primaryMentorIds.includes(mentorId);

// ── Xuất Excel ──────────────────────────────────────────────────────────────

export const CROSS_EXPORT_HEADERS = ["Mã nhóm", "Lĩnh vực", "Số mentee", "Danh sách mentee", "Mentor", "Người tạo", "Ngày tạo", "Trạng thái"];
export const CROSS_EXPORT_WIDTHS = [14, 32, 11, 44, 28, 26, 14, 16];

export function crossExportRow(g: CrossGroupRow): Array<string | number> {
  return [g.code, g.field, g.memberIds.length, g.memberNames.join("\n"), g.mentorName, g.createdByName, formatDate(g.createdAt), CROSS_GROUP_STATUS_LABELS[g.status]];
}

// ── Lịch sử ─────────────────────────────────────────────────────────────────

export type CrossLogEntry = { id: string; at: string; actor: string; title: string; details: string[]; note: string };

const LOG_TITLES: Record<string, string> = {
  create: "Tạo nhóm",
  change_members: "Đổi thành viên",
  over_limit: "Nhóm vượt 4 mentee",
  set_field: "Đổi lĩnh vực",
  assign_mentor: "Đổi Mentor",
  quota_override: "Gán Mentor vượt giới hạn tháng",
  finalize: "Chốt nhóm",
  cancel: "Hủy nhóm",
  delete: "Xóa nhóm",
  mail_sent: "Gửi mail",
  mail_failed: "Gửi mail bị lỗi",
  mail_complete: "Đã gửi đủ mail cho cả nhóm"
};

type Snapshot = { field?: string | null; mentor_name?: string | null; members?: Array<{ registration_id: string; full_name: string }> } | null;

/** Một dòng cross_group_logs → câu đọc được. `before` / `after` là ảnh chụp nhóm do vam_cross_group_json ghi. */
export function crossLogEntry(row: Record<string, unknown>): CrossLogEntry {
  const action = String(row.action ?? "");
  const before = (row.before ?? null) as Snapshot;
  const after = (row.after ?? null) as Snapshot;
  const details: string[] = [];
  const names = (from: Snapshot, other: Snapshot) => {
    const known = new Set((other?.members ?? []).map((m) => m.registration_id));
    return (from?.members ?? []).filter((m) => !known.has(m.registration_id)).map((m) => m.full_name);
  };
  if (action === "create" || action === "change_members") {
    const added = names(after, before);
    const removed = names(before, after);
    if (added.length) details.push(`Thêm: ${added.join(", ")}`);
    if (removed.length) details.push(`Bỏ: ${removed.join(", ")}`);
  }
  if (action === "create" && after?.field) details.push(`Lĩnh vực: ${after.field}`);
  if (action === "set_field") details.push(`${before?.field || "(trống)"} → ${after?.field || "(trống)"}`);
  if (action === "assign_mentor") details.push(`${before?.mentor_name || "(chưa có)"} → ${after?.mentor_name || "(chưa có)"}`);
  if (action === "finalize") details.push(`${after?.members?.length ?? 0} mentee · Mentor ${after?.mentor_name ?? ""} · ${after?.field ?? ""}`);
  // Ghi chú của dòng mail là người nhận (và lỗi), không phải lời ai gõ.
  const mail = action === "mail_sent" || action === "mail_failed";
  if (mail) details.push(String(row.note ?? ""));
  return {
    id: String(row.id ?? ""),
    at: String(row.created_at ?? ""),
    actor: String(row.actor_name ?? "") || "Không rõ",
    title: LOG_TITLES[action] ?? action,
    details,
    note: mail ? "" : String(row.note ?? "")
  };
}

export const crossStateLabel = (state: CrossRegistrationState) => CROSS_REGISTRATION_STATE_LABELS[state];
