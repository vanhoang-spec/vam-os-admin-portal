/**
 * VAM00054 đợt 2 — form mentee BỔ SUNG tuỳ chỉnh độc lập + đồng bộ MỘT CHIỀU form chính → bổ sung.
 *
 * Form bổ sung lưu trong chính các bảng câu hỏi / chữ / lựa chọn với role = "mentee_bo_sung".
 * Bảng `application_form_variant_sync` giữ MỐC: giá trị của form chính lúc sao / đồng bộ lần cuối
 * (và id câu hỏi tương ứng bên bổ sung). So ba bên (chính hiện tại · mốc · bổ sung hiện tại):
 *   - chính == mốc            → form chính không đổi mục này, bỏ qua;
 *   - bổ sung == chính        → đã giống, chỉ dời mốc;
 *   - bổ sung == mốc          → bổ sung chưa tuỳ chỉnh riêng → áp (mặc định chọn);
 *   - còn lại                 → XUNG ĐỘT: bổ sung đã tuỳ chỉnh riêng → mặc định GIỮ, admin tick từng mục để đè.
 * Câu hỏi thêm riêng ở form bổ sung (không có mốc) không bao giờ bị đụng.
 * Phần thuần, không I/O.
 */

export const SUPPLEMENTARY_FORM_ROLE = "mentee_bo_sung" as const;

/** Giá trị chuẩn hoá của một mục; null = không có (chữ / lựa chọn mặc định, hoặc câu hỏi đã xoá). */
export type SyncValue = Record<string, unknown> | unknown[] | null;

export type SyncItem = {
  /** w:<field_key> · o:<field_key> · q:<id câu hỏi form chính> */
  key: string;
  title: string;
  main: SyncValue;
  variant: SyncValue;
  /** undefined = chưa có mốc (mục mới xuất hiện ở form chính sau lần đồng bộ trước). */
  base: SyncValue | undefined;
};

export type SyncStatus = "auto" | "conflict" | "same";

export type SyncPlanEntry = SyncItem & { status: SyncStatus; summary: string };

export function stableJson(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
}

export function sameValue(a: unknown, b: unknown) {
  return stableJson(a) === stableJson(b);
}

function describe(item: SyncItem): string {
  const kind = item.key.slice(0, 2);
  if (kind === "q:") {
    if (item.main === null) return "Câu hỏi đã xoá ở form chính";
    if (item.variant === null && item.base === undefined) return "Câu hỏi mới ở form chính";
    return "Câu hỏi đã sửa ở form chính";
  }
  if (kind === "o:") return item.main === null ? "Lựa chọn trả về mặc định ở form chính" : "Lựa chọn trả lời đã sửa ở form chính";
  return item.main === null ? "Câu chữ trả về mặc định ở form chính" : "Câu chữ đã sửa ở form chính";
}

/** Danh sách thay đổi cần xét. Mục không đổi ở form chính không có trong kết quả. */
export function computeSyncPlan(items: readonly SyncItem[]): SyncPlanEntry[] {
  const out: SyncPlanEntry[] = [];
  for (const item of items) {
    const base = item.base === undefined ? null : item.base;
    if (item.base !== undefined && sameValue(item.main, base)) continue;
    if (item.base === undefined && item.main === null && item.variant === null) continue;
    let status: SyncStatus;
    if (sameValue(item.variant, item.main)) status = "same";
    else if (sameValue(item.variant, base)) status = "auto";
    else status = "conflict";
    out.push({ ...item, status, summary: describe(item) });
  }
  return out;
}

/**
 * Mục nào được ghi đè sang form bổ sung: mọi mục "auto"; mục "conflict" chỉ khi admin tick.
 * Mục "same" không cần ghi (chỉ dời mốc).
 */
export function selectOverwrites(plan: readonly SyncPlanEntry[], ticked: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const entry of plan) {
    if (entry.status === "auto" || (entry.status === "conflict" && ticked.has(entry.key))) out.add(entry.key);
  }
  return out;
}

/** Chuẩn hoá một câu hỏi để so (bỏ id, thứ tự giữ vì đổi thứ tự cũng là thay đổi). */
export function questionValue(q: {
  label: string;
  description: string;
  fieldType: string;
  options: readonly string[];
  required: boolean;
  sortOrder: number;
  anchorField: string | null;
}): Record<string, unknown> {
  return {
    label: q.label,
    description: q.description,
    fieldType: q.fieldType,
    options: [...q.options],
    required: q.required,
    sortOrder: q.sortOrder,
    anchorField: q.anchorField
  };
}

export function wordingValue(row: { label?: unknown; description?: unknown } | undefined): SyncValue {
  if (!row) return null;
  const label = typeof row.label === "string" && row.label ? row.label : null;
  const description = typeof row.description === "string" && row.description ? row.description : null;
  if (label === null && description === null) return null;
  return { label, description };
}

export function optionsValue(raw: unknown): SyncValue {
  return Array.isArray(raw) ? raw : null;
}
