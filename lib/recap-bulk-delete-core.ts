/**
 * VAM00048: phần thuần của "Xoá recap đã chọn" ở trang Tất cả recap. Không I/O.
 *
 * "Xoá" ở đây là XOÁ MỀM: đổi `status` sang `deleted` (giá trị có sẵn trong CHECK của bảng, đã dùng ở
 * nút xoá từng recap của Admin Correction). Dòng vẫn còn trong database nên khôi phục được, và mọi
 * thống kê recap vốn đã bỏ qua `deleted`. Xoá cứng thì không lấy lại được, và recap không có bảng con
 * nào trỏ vào nên xoá mềm không để lại dữ liệu mồ côi.
 */

/** Một lượt tối đa: đủ cho "chọn tất cả" vài trang, đủ nhỏ để một lần bấm nhầm không quét cả mùa. */
export const BULK_DELETE_MAX = 500;

/** Thứ admin đã nhìn thấy và xác nhận: id + dấu thời gian sửa cuối lúc đó. */
export type ConfirmedRecap = { id: string; updatedAt: string | null };

export type CurrentRecap = { id: string; status: string | null; updatedAt: string | null; seasonId: string | null };

export type BulkDeleteCheck = {
  /** Còn khớp đúng bản admin đã xác nhận: được xoá. */
  ready: CurrentRecap[];
  /** Không còn trong database. */
  missing: string[];
  /** Đã bị xoá từ trước. */
  alreadyDeleted: string[];
  /** Bị sửa sau lúc admin xác nhận: không tự xoá. */
  changed: string[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Danh sách gửi từ trình duyệt là thứ người gửi tự đặt được: lọc id lạ, bỏ trùng, chặn trần. */
export function parseConfirmedRecaps(raw: unknown): { ok: true; items: ConfirmedRecap[] } | { ok: false; message: string } {
  if (!Array.isArray(raw)) return { ok: false, message: "Danh sách recap không hợp lệ." };
  const seen = new Set<string>();
  const items: ConfirmedRecap[] = [];
  for (const entry of raw) {
    const id = String((entry as { id?: unknown })?.id ?? "").trim();
    if (!UUID.test(id)) return { ok: false, message: "Danh sách recap có mã không hợp lệ." };
    if (seen.has(id)) continue;
    seen.add(id);
    const updatedAt = (entry as { updatedAt?: unknown })?.updatedAt;
    items.push({ id, updatedAt: updatedAt == null || updatedAt === "" ? null : String(updatedAt) });
  }
  if (!items.length) return { ok: false, message: "Chưa chọn recap nào." };
  if (items.length > BULK_DELETE_MAX) return { ok: false, message: `Mỗi lượt xoá tối đa ${BULK_DELETE_MAX} recap.` };
  return { ok: true, items };
}

function sameInstant(a: string | null, b: string | null) {
  if (!a || !b) return a === b;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return Number.isFinite(ta) && Number.isFinite(tb) ? ta === tb : a === b;
}

/** So danh sách đã xác nhận với dữ liệu đọc lại ngay trước khi xoá. */
export function checkBeforeDelete(confirmed: ConfirmedRecap[], current: CurrentRecap[]): BulkDeleteCheck {
  const byId = new Map(current.map((row) => [row.id, row]));
  const result: BulkDeleteCheck = { ready: [], missing: [], alreadyDeleted: [], changed: [] };
  for (const item of confirmed) {
    const row = byId.get(item.id);
    if (!row) result.missing.push(item.id);
    else if (row.status === "deleted") result.alreadyDeleted.push(item.id);
    else if (!sameInstant(row.updatedAt, item.updatedAt)) result.changed.push(item.id);
    else result.ready.push(row);
  }
  return result;
}

export type BulkDeleteSummary = {
  requested: number;
  deleted: number;
  failed: number;
  skipped: number;
};

/** Câu báo kết quả. Chỉ nói "đã xoá toàn bộ" khi đúng là không sót dòng nào. */
export function bulkDeleteMessage(s: BulkDeleteSummary): string {
  if (s.deleted === s.requested) return `Đã xoá ${s.deleted} recap đã chọn.`;
  const parts = [`Đã xoá ${s.deleted}/${s.requested} recap.`];
  if (s.skipped) parts.push(`${s.skipped} recap không xoá vì đã bị xoá, không còn, hoặc vừa bị sửa sau lúc xác nhận — tải lại trang để kiểm tra.`);
  if (s.failed) parts.push(`${s.failed} recap xoá không thành công, dữ liệu giữ nguyên.`);
  return parts.join(" ");
}
