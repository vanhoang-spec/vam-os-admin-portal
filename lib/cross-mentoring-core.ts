/**
 * lib/cross-mentoring-core.ts — Cross Mentoring (VAM00061), phần thuần, không I/O.
 *
 * Luật nghiệp vụ được ÉP ở database (migration 20261222090000_cross_mentoring.sql, các hàm vam_cross_*).
 * File này chỉ để màn hình nói trước điều database sẽ quyết: nút nào hiện, thiếu gì để chốt, mentor còn chỗ không.
 * Đổi luật thì đổi cả hai nơi; __tests__/cross-mentoring-sql.test.ts so chữ và trạng thái của hai bên.
 */
import { vietnamDateKey } from "@/lib/utils";

/** Vượt mức này vẫn được, nhưng phải ghi lý do (Admin và Core Team như nhau). */
export const CROSS_GROUP_MAX = 4;
export const CROSS_LONG_WAIT_DAYS = 14;

/** Danh mục của mùa chưa ai sửa; trùng với vam_cross_default_fields() trong database. */
export const CROSS_DEFAULT_FIELDS = [
  "Marketing – Truyền thông",
  "Tài chính – Ngân hàng – Đầu tư",
  "Kế toán – Kiểm toán",
  "Data – BI – Phân tích",
  "Công nghệ – Sản phẩm",
  "Nhân sự",
  "Logistics – Supply Chain",
  "Kinh doanh – Bán hàng",
  "Chiến lược – Operations"
] as const;

export const CROSS_GROUP_STATUSES = ["draft", "finalized", "sent", "cancelled"] as const;
export type CrossGroupStatus = (typeof CROSS_GROUP_STATUSES)[number];
export const CROSS_GROUP_STATUS_LABELS: Record<CrossGroupStatus, string> = {
  draft: "Nháp",
  finalized: "Đã chốt",
  sent: "Đã gửi mail",
  cancelled: "Đã hủy"
};

const CODE_PREFIX = "UEHCRM";

export function crossGroupCode(codeNumber: number): string {
  return `${CODE_PREFIX}${String(codeNumber).padStart(4, "0")}`;
}

// ── Thao tác theo trạng thái ────────────────────────────────────────────────

export type CrossGroupAction = "edit_members" | "edit_field" | "edit_mentor" | "finalize" | "send_mail" | "delete" | "cancel";

/**
 * `mailStarted`: đã có ít nhất một thư đi hoặc có thể đã đi. Gửi được một phần thì nhóm vẫn "Đã chốt" nhưng mã đã tới tay người nhận,
 * nên không xóa được nữa mà chuyển sang hủy, và khóa Mentor / lĩnh vực như nhóm đã gửi. Vẫn gửi lại cho người lỗi.
 */
export function crossGroupActions(status: CrossGroupStatus, mailStarted = false): CrossGroupAction[] {
  if (status === "draft") return ["edit_members", "edit_field", "edit_mentor", "finalize", "delete"];
  if (status === "finalized") {
    return mailStarted
      ? ["edit_members", "send_mail", "cancel"]
      : ["edit_members", "edit_field", "edit_mentor", "send_mail", "delete"];
  }
  // Nhóm đã đủ thư vẫn gửi được: người mới thêm vào, báo lại cho Mentor, hoặc ai đó không tìm thấy thư.
  if (status === "sent") return ["edit_members", "send_mail", "cancel"];
  return [];
}

/** Các điều kiện còn thiếu để chốt; rỗng = chốt được. */
export function crossFinalizeProblems(group: {
  memberCount: number;
  hasMentor: boolean;
  field: string | null | undefined;
  overLimitReason?: string | null;
}): string[] {
  const problems: string[] = [];
  if (group.memberCount < 1) problems.push("chưa có mentee");
  else if (group.memberCount > CROSS_GROUP_MAX && !group.overLimitReason?.trim()) {
    problems.push(`quá ${CROSS_GROUP_MAX} mentee mà chưa ghi lý do (đang có ${group.memberCount})`);
  }
  if (!group.hasMentor) problems.push("chưa có Mentor");
  if (!group.field?.trim()) problems.push("chưa chọn lĩnh vực");
  return problems;
}

// ── Đăng ký của mentee ──────────────────────────────────────────────────────

export type CrossRegistrationState = "waiting" | "long_waiting" | "grouped";
export const CROSS_REGISTRATION_STATE_LABELS: Record<CrossRegistrationState, string> = {
  waiting: "Chờ gom",
  long_waiting: "Chờ lâu",
  grouped: "Đã vào nhóm"
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Trạng thái suy ra từ nhóm đang giữ đăng ký, không lưu riêng: lưu riêng thì có ngày hai nơi nói khác nhau.
 * Đang ở nhóm NHÁP vẫn là Chờ gom (đặc tả: chuyển "Đã vào nhóm" khi Chốt), dù không thêm được vào nhóm khác nữa.
 */
export function crossRegistrationState(
  registration: { submittedAt: string; groupStatus: CrossGroupStatus | null },
  nowMs: number
): CrossRegistrationState {
  if (registration.groupStatus && registration.groupStatus !== "draft") return "grouped";
  const waited = nowMs - Date.parse(registration.submittedAt);
  return waited > CROSS_LONG_WAIT_DAYS * DAY_MS ? "long_waiting" : "waiting";
}

export type CrossProfileState = "linked" | "none" | "deleted";
export const CROSS_PROFILE_STATE_LABELS: Record<CrossProfileState, string> = {
  linked: "Có hồ sơ",
  none: "Chưa có hồ sơ",
  deleted: "Hồ sơ đã xóa"
};

export function crossProfileState(registration: { personId: string | null; hadProfile: boolean }): CrossProfileState {
  if (registration.personId) return "linked";
  return registration.hadProfile ? "deleted" : "none";
}

/** Chọn được cho nhóm mới: chưa nằm nhóm nào (kể cả nháp) và hồ sơ chưa bị xoá khỏi hệ thống. */
export function canPickCrossRegistration(registration: {
  groupStatus: CrossGroupStatus | null;
  personId: string | null;
  hadProfile: boolean;
}): boolean {
  return registration.groupStatus === null && !(registration.hadProfile && !registration.personId);
}

// ── Hạn mức của mentor ──────────────────────────────────────────────────────

/** Tháng theo giờ Việt Nam, dạng ngày đầu tháng — cùng dạng với cột cross_groups.counted_month. */
export function crossMonthKey(at: unknown): string | null {
  const day = vietnamDateKey(at);
  return day ? `${day.slice(0, 7)}-01` : null;
}

export type CrossQuota = { used: number; max: number; full: boolean; label: string };

export function crossQuota(used: number, max: number): CrossQuota {
  return { used, max, full: used >= max, label: `${used}/${max}` };
}

export function crossQuotaFullMessage(quota: Pick<CrossQuota, "label">): string {
  return `Mentor này đã nhận đủ ${quota.label} nhóm trong tháng.`;
}

// ── Gợi ý lĩnh vực ──────────────────────────────────────────────────────────

/**
 * Ngành các thành viên chọn, nhiều người chọn nhất lên trước; bằng nhau thì theo thứ tự thành viên. Chỉ là gợi ý,
 * người gom nhóm chọn lĩnh vực cuối cùng.
 */
export function suggestCrossFields(members: ReadonlyArray<{ industry: string | null }>): string[] {
  const counts = new Map<string, number>();
  for (const member of members) {
    const industry = member.industry?.trim();
    if (industry) counts.set(industry, (counts.get(industry) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([industry]) => industry);
}

// ── Lỗi từ database ─────────────────────────────────────────────────────────

export type CrossRpcError = { code: string; message: string; needsQuotaConfirm: boolean; needsOverLimitReason: boolean };

const FALLBACK_ERROR = "Không lưu được thay đổi. Vui lòng tải lại trang rồi thử lại.";

/** Chỉ hiện chữ của lỗi mang tiền tố CROSS_*; lỗi khác có thể lộ tên bảng / ràng buộc nên trả câu chung. */
export function parseCrossRpcError(error: { message?: string | null } | null | undefined): CrossRpcError {
  const match = /^(CROSS_[A-Z_]+): ([^]+)$/.exec(error?.message ?? "");
  if (!match) return { code: "UNKNOWN", message: FALLBACK_ERROR, needsQuotaConfirm: false, needsOverLimitReason: false };
  return {
    code: match[1],
    message: match[2],
    needsQuotaConfirm: match[1] === "CROSS_QUOTA_CONFIRM",
    needsOverLimitReason: match[1] === "CROSS_OVER_LIMIT_REASON"
  };
}
