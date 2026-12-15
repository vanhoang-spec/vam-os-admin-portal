/**
 * Báo ban tổ chức — Mentoring issue: danh sách vấn đề của HAI form công khai.
 *
 * Đây là chỗ DUY NHẤT định nghĩa các mục. Sửa chữ thì sửa `mentor` / `mentee`; KHÔNG đổi `ma` của mục
 * đã có — mã được lưu vào database (mentoring_issue_reports.van_de), đổi mã là làm các báo cáo cũ mất
 * nhãn. Thêm mục: thêm một dòng với mã mới (chữ thường, gạch dưới), không cần migration.
 *
 * "Nội dung khác" luôn đứng CUỐI và là mục duy nhất bung ô chi tiết (gõ chữ hoặc thu âm).
 */

export type MentoringIssueRole = "mentor" | "mentee";

export type MentoringIssueOption = {
  /** Mã ổn định, lưu vào database. */
  ma: string;
  /** Lời hiện trên form mentor (mentor báo về mentee). */
  mentor: string;
  /** Lời hiện trên form mentee (mentee báo về mentor). */
  mentee: string;
  /** Nhãn ngắn cho danh sách nội bộ. */
  tomTat: string;
};

export const NOI_DUNG_KHAC = "noi_dung_khac";

export const MENTORING_ISSUE_OPTIONS: readonly MentoringIssueOption[] = Object.freeze([
  {
    ma: "chua_lien_he",
    mentor: "Mentee chưa liên hệ cho tới giờ này.",
    mentee: "Mentor chưa liên hệ với tôi cho tới giờ này.",
    tomTat: "Chưa liên hệ"
  },
  {
    ma: "qua_ban",
    mentor: "Mentee đã liên hệ rồi nhưng quá bận, không thu xếp được buổi gặp đầu tiên.",
    mentee: "Mentor đã liên hệ rồi nhưng quá bận, chưa thu xếp được buổi gặp đầu tiên.",
    tomTat: "Quá bận, chưa gặp"
  },
  {
    ma: "im_lang_sau_dien_thoai",
    mentor: "Tôi đã liên hệ với mentee qua điện thoại, nhưng sau đó mentee im lặng và không liên hệ lại để hẹn buổi gặp đầu tiên.",
    mentee: "Tôi đã liên hệ với mentor qua điện thoại, nhưng sau đó mentor im lặng và không liên hệ lại để hẹn buổi gặp đầu tiên.",
    tomTat: "Im lặng sau cuộc gọi"
  },
  {
    ma: "zalo_chua_chap_nhan",
    mentor: "Tôi có gửi kết bạn qua Zalo nhưng mentee chưa chấp nhận.",
    mentee: "Tôi có gửi kết bạn qua Zalo nhưng mentor chưa chấp nhận.",
    tomTat: "Zalo chưa chấp nhận"
  },
  {
    ma: "tin_nhan_chua_tra_loi",
    mentor: "Tôi có nhắn tin qua điện thoại nhưng mentee chưa trả lời.",
    mentee: "Tôi có nhắn tin qua điện thoại nhưng mentor chưa trả lời.",
    tomTat: "Tin nhắn chưa trả lời"
  },
  {
    ma: "nhieu_lan_huy",
    mentor: "Mentee đã hẹn lịch gặp rồi nhưng nhiều lần huỷ, và buổi gặp đầu tiên vẫn chưa thực hiện được.",
    mentee: "Mentor đã hẹn lịch gặp rồi nhưng nhiều lần huỷ, và buổi gặp đầu tiên vẫn chưa thực hiện được.",
    tomTat: "Nhiều lần huỷ hẹn"
  },
  {
    ma: NOI_DUNG_KHAC,
    mentor: "Nội dung khác",
    mentee: "Nội dung khác",
    tomTat: "Nội dung khác"
  }
]);

const BY_CODE = new Map(MENTORING_ISSUE_OPTIONS.map((option) => [option.ma, option]));

export function isMentoringIssueCode(value: unknown): boolean {
  return typeof value === "string" && BY_CODE.has(value);
}

/** Nhãn ngắn cho một mã; mã lạ (mục đã bỏ khỏi danh sách) hiện nguyên mã thay vì biến mất. */
export function mentoringIssueShortLabel(code: string): string {
  return BY_CODE.get(code)?.tomTat ?? code;
}

/** Lời đầy đủ theo vai người điền. */
export function mentoringIssueLabel(code: string, role: MentoringIssueRole): string {
  const option = BY_CODE.get(code);
  return option ? option[role] : code;
}

/** Chữ của từng form công khai. Một thành phần dùng chung, chỉ đổi vai. */
export const MENTORING_ISSUE_FORM_TEXT: Record<
  MentoringIssueRole,
  { title: string; reporterLabel: string; counterpartLabel: string; suggestionLabel: string; counterpartRole: MentoringIssueRole }
> = {
  mentor: {
    title: "Báo ban tổ chức — vấn đề với mentee",
    reporterLabel: "Họ tên mentor (người điền)",
    counterpartLabel: "Họ tên mentee",
    suggestionLabel: "Đề xuất của mentor",
    counterpartRole: "mentee"
  },
  mentee: {
    title: "Báo ban tổ chức — vấn đề với mentor",
    reporterLabel: "Họ tên mentee (người điền)",
    counterpartLabel: "Họ tên mentor",
    suggestionLabel: "Đề xuất của mentee",
    counterpartRole: "mentor"
  }
};
