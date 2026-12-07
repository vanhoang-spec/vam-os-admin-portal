/**
 * VAM00043 phần 2: logic thuần cho trang "Tất cả recap" (/operations/recaps).
 * Chỉ lọc để hiển thị, không đổi dữ liệu. Nhóm hình thức theo đúng chuẩn hoá ở lib/normalizers.ts
 * (rỗng coi là 1on1_primary; giá trị không chuẩn hoá được xếp vào "Khác").
 */
import { parseVietnamDateInput } from "./event-datetime";
import { normalizeMeetingType } from "./normalizers";

export const MEETING_GROUPS = ["mentoring", "cross", "training", "khac"] as const;
export type MeetingGroup = (typeof MEETING_GROUPS)[number];
export const MEETING_GROUP_LABELS: Record<MeetingGroup, string> = {
  mentoring: "Mentoring",
  cross: "Cross-mentoring",
  training: "Training",
  khac: "Khác"
};

export type RecapListRow = {
  id: string;
  meeting_date: string | null;
  meeting_month: string | null;
  meeting_type: string | null;
  status: string | null;
  /** VAM00049: ngày ghi nhận `YYYY-MM-DD` (ngày đăng, thiếu thì ngày gặp). */
  recorded_date: string | null;
  /** Chuỗi gộp các cột hiển thị để tìm kiếm. */
  searchText: string;
};

export type RecapListFilter = { q: string; from: string; to: string; statuses: string[]; groups: MeetingGroup[] };

export function meetingGroupOf(value: unknown): MeetingGroup {
  let type: string;
  try {
    type = normalizeMeetingType(value);
  } catch {
    return "khac";
  }
  if (type === "1on1_primary") return "mentoring";
  if (type === "1on1_cross") return "cross";
  if (type === "group") return "training";
  return "khac";
}

export function foldText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function statusKey(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

export function filterRecapList<T extends RecapListRow>(rows: T[], filter: RecapListFilter) {
  const q = foldText(filter.q);
  const statuses = new Set(filter.statuses);
  const groups = new Set(filter.groups);
  const groupCounts: Record<MeetingGroup, number> = { mentoring: 0, cross: 0, training: 0, khac: 0 };
  const result: T[] = [];
  for (const row of rows) {
    if (q && !foldText(row.searchText).includes(q)) continue;
    // Có điều kiện thời gian thì dòng không có ngày nào bị loại.
    if ((filter.from || filter.to) && !row.recorded_date) continue;
    if (filter.from && String(row.recorded_date) < filter.from) continue;
    if (filter.to && String(row.recorded_date) > filter.to) continue;
    if (statuses.size && !statuses.has(statusKey(row.status))) continue;
    // VAM00048: recap đã xoá (xoá mềm) chỉ hiện khi admin chủ động lọc trạng thái "deleted".
    if (!statuses.has("deleted") && statusKey(row.status) === "deleted") continue;
    const group = meetingGroupOf(row.meeting_type);
    groupCounts[group] += 1;
    if (groups.size && !groups.has(group)) continue;
    result.push(row);
  }
  return { rows: result, groupCounts };
}

export function paginate<T>(items: T[], page: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  return { items: items.slice((current - 1) * pageSize, current * pageSize), page: current, pageCount };
}

type Raw = string | string[] | undefined;
const list = (value: Raw) => (Array.isArray(value) ? value : value ? [value] : []).map((v) => v.trim()).filter(Boolean);

export function parseRecapListParams(params: Record<string, Raw> | undefined) {
  const p = params ?? {};
  const first = (value: Raw) => (Array.isArray(value) ? value[0] : value) ?? "";
  const fromText = first(p.from).trim();
  const toText = first(p.to).trim();
  const from = parseVietnamDateInput(fromText);
  const to = parseVietnamDateInput(toText);
  let dateError = "";
  if ((fromText && !from) || (toText && !to)) dateError = "Nhập ngày theo dạng DD/MM/YYYY.";
  else if (from && to && from > to) dateError = "Từ ngày phải trước hoặc trùng Đến ngày.";
  return {
    q: first(p.q).trim(),
    fromText,
    toText,
    // Nhập sai thì không áp điều kiện thời gian, và trang nói ra lỗi.
    from: dateError ? "" : (from ?? ""),
    to: dateError ? "" : (to ?? ""),
    dateError,
    groups: list(p.group).filter((g): g is MeetingGroup => (MEETING_GROUPS as readonly string[]).includes(g)),
    statuses: list(p.status).map(statusKey),
    page: Math.max(1, Number.parseInt(first(p.page), 10) || 1)
  };
}
