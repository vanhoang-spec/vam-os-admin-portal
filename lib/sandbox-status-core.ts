/**
 * Khu thử chỉ BẬT khi đủ mọi lớp. Lớp code (header, bộ lọc đọc, chuyển thư) nằm sẵn trong bản
 * build; lớp DB đọc từ vam_sandbox_status(): cần version >= 2 (migration người thử + seed), không
 * còn bảng nào thiếu trigger, các bảng lõi có khu thử, và đã có mentor thử. Thiếu một thứ → tắt.
 */
export const SANDBOX_REQUIRED_TABLES = ["people", "matches", "person_season_memberships", "outbound_emails", "admin_audit_log"] as const;

export type SandboxStatus = {
  ready: boolean;
  /** Lý do chưa bật, tiếng Việt, để hiện cho Admin. */
  reason: string | null;
  mentorPersonId: string | null;
  capableCount: number;
};

export function evaluateSandboxStatus(raw: unknown): SandboxStatus {
  const value = (raw ?? null) as { version?: unknown; capable?: unknown; unguarded?: unknown; mentor_person_id?: unknown } | null;
  const off = (reason: string, mentorPersonId: string | null = null, capableCount = 0): SandboxStatus => ({
    ready: false,
    reason,
    mentorPersonId,
    capableCount
  });
  if (!value || typeof value !== "object") return off("Chưa áp migration khu thử.");
  if (typeof value.version !== "number" || value.version < 2) return off("Chưa áp migration người thử (version 2).");
  const capable = Array.isArray(value.capable) ? value.capable.map(String) : [];
  const unguarded = Array.isArray(value.unguarded) ? value.unguarded.map(String) : [];
  const mentor = typeof value.mentor_person_id === "string" && value.mentor_person_id ? value.mentor_person_id : null;
  if (unguarded.length > 0) return off(`Còn bảng chưa gắn khu thử: ${unguarded.join(", ")}.`, mentor, capable.length);
  const missing = SANDBOX_REQUIRED_TABLES.filter((table) => !capable.includes(table));
  if (missing.length > 0) return off(`Bảng lõi chưa có khu thử: ${missing.join(", ")}.`, mentor, capable.length);
  if (!mentor) return off("Chưa có dữ liệu thử — bấm “Đặt lại dữ liệu thử”.", null, capable.length);
  return { ready: true, reason: null, mentorPersonId: mentor, capableCount: capable.length };
}
