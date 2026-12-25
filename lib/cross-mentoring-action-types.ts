/** Kiểu dùng chung giữa server action Cross Mentoring và màn hình (file "use server" chỉ được export hàm async). */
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
