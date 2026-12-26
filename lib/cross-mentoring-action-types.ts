/** Kiểu dùng chung giữa server action Cross Mentoring và màn hình (file "use server" chỉ được export hàm async). */
import type { CrossMailGroup, CrossMailRole, CrossMailTexts } from "@/lib/cross-mail-core";

export type CrossActionResult = { ok: boolean; message: string; needsQuotaConfirm?: boolean };

export type CrossSaveInput = {
  seasonId: string;
  /** null = tạo nhóm mới. */
  groupId: string | null;
  add: string[];
  remove: string[];
  removeReason: string;
  overLimitReason: string;
  /** Vắng mặt = người dùng không đổi mục này; null / "" = xóa trống. */
  field?: string;
  mentorId?: string | null;
  confirmOverQuota: boolean;
  finalize: boolean;
};

export type CrossAnswer = { label: string; value: string };
export type CrossRead<T> = { ok: true; data: T } | { ok: false; message: string };

// ── Gửi mail (giai đoạn 4) ──────────────────────────────────────────────────

export type CrossMailDraft = {
  texts: CrossMailTexts;
  /** 0 = đang dùng mẫu mặc định. */
  versions: Record<CrossMailRole, number>;
  groups: CrossMailGroup[];
  /** Số thư còn gửi được trong 24 giờ; null = không đếm được. */
  room: number | null;
};

export type CrossMailSendInput = {
  seasonId: string;
  groupId: string;
  version: string;
  texts: CrossMailTexts;
  /** `expectedSent`: lá thư đã gửi gần nhất mà người bấm đang nhìn thấy. */
  recipients: Array<{ role: CrossMailRole; registrationId: string; expectedSent: string | null }>;
};

export type CrossMailSendResult = {
  ok: boolean;
  message: string;
  sent: number;
  failed: Array<{ role: CrossMailRole; name: string; reason: string; uncertain: boolean }>;
  /** Lỗi chung (hạn mức, tắt gửi thư, mẫu chưa xong): gửi tiếp nhóm khác cũng hỏng. */
  stop: boolean;
};
