/**
 * Mẫu nội dung của từng lá thư hệ thống tự gửi.
 *
 * Dựng bằng CHÍNH các hàm đang gửi thư thật trong `lib/email-core.ts`, không chép
 * lại câu chữ: một bản chép sẽ nói sai ngay lần đầu ai đó sửa một câu trong hàm
 * dựng thư, và không có gì phát hiện ra cái sai đó — người đọc mẫu vẫn tin rằng
 * người nhận đã đọc đúng những dòng này.
 *
 * Mọi dữ liệu trong mẫu là dữ liệu bịa, ghi rõ "(ví dụ)": tên, email, đường dẫn,
 * mã vé đều không thuộc về ai. Sổ thư (`/operations/emails`) mới là nơi có người
 * nhận thật, và nó có cổng quyền riêng.
 *
 * Bốn lá thư sau ghép cặp và thư thông báo do Core Team tự soạn KHÔNG có mẫu ở
 * đây: thân thư của chúng đến từ mẫu thư đã duyệt trong mục "Mẫu thư", nên mẫu
 * duy nhất đúng là chính bản thảo đang nằm ở đó.
 */
import {
  buildApplicationConfirmationEmail,
  buildCrossInviteEmail,
  buildCrossNotSelectedEmail,
  buildCrossScheduledEmail,
  buildCrossSelectedEmail,
  buildEventRegistrationConfirmationEmail,
  buildEventReminderEmail,
  buildEventSurveyEmail,
  buildEventScheduleChangeEmail,
  buildInterviewInviteEmail,
  buildInterviewRoundInviteEmail,
  buildInterviewScheduleEmail,
  buildInterviewSlotCancelledEmail,
  buildInterviewSlotInviteEmail,
  buildMatchingRound2InviteEmail,
  buildBaoLoiHoiLaiEmail,
  buildDropCaseAssignedEmail,
  buildCustomFormMentorSubmissionEmail,
  buildCustomFormReceiptEmail,
  buildMatchingRound2ReminderEmail,
  buildMatchResultMenteeEmail,
  buildMatchResultMentorEmail,
  buildMenteeExemptionConfirmEmail,
  buildMentorConfirmationLinkEmail,
  buildMenteeSessionConfirmedEmail,
  buildMenteeSessionInviteEmail,
  buildParticipantInviteEmail,
  buildRecapPeriodReminderEmail,
  buildReviewBatchAssignedEmail,
  buildReviewerInviteEmail,
  buildStaffInviteEmail,
  type EmailKind
} from "@/lib/email-core";
import { QUESTION_PROMPT, impressionQuestion, trackingNotice } from "@/lib/event-survey-core";
import { round2DeadlineLabel, round2OpensLabel, round2WaveNote } from "@/lib/matching-round2-dispatch-core";
import { round2GuidePdfUrl } from "@/lib/matching-round2-link-core";
import { HANDBOOKS } from "@/lib/handbook";
import { CROSS_MAIL_DEFAULTS, renderCrossMail, type CrossMailGroup, type CrossMailRole } from "@/lib/cross-mail-core";

const ORIGIN = "https://os.alumni-mentoring.edu.vn";
const SEASON = "UEH Mentoring Mùa 12";
const MENTOR = "Trần Thị B (ví dụ)";
const MENTEE = "Nguyễn Văn A (ví dụ)";
const SAMPLE_EMAIL = "nguoinhan.vidu@example.com";
/** Đường dẫn trong mẫu là ví dụ và không mở được; link thật mang mã riêng của từng người. */
const SAMPLE_LINK = `${ORIGIN}/reset-password?ma=vi-du-khong-mo-duoc`;

export type EmailSampleGroup =
  | "Nộp đơn và tuyển chọn"
  | "Tài khoản đăng nhập"
  | "Sự kiện"
  | "Cross-mentoring"
  | "Vận hành nội bộ"
  | "Thư dùng mẫu do ban tổ chức soạn";

export const EMAIL_SAMPLE_GROUPS: readonly EmailSampleGroup[] = [
  "Nộp đơn và tuyển chọn",
  "Tài khoản đăng nhập",
  "Sự kiện",
  "Cross-mentoring",
  "Vận hành nội bộ",
  "Thư dùng mẫu do ban tổ chức soạn"
] as const;

export type EmailSample = {
  /** Trùng đúng giá trị cột `kind` trong sổ thư, để đối chiếu được với một dòng đã gửi. */
  kind: EmailKind;
  group: EmailSampleGroup;
  title: string;
  /** Ai nhận lá thư này. */
  audience: string;
  /** Thư đi vào lúc nào — thao tác nào trên app làm nó đi. */
  trigger: string;
  /** Thư có mẫu dựng sẵn; null nghĩa là thân thư đến từ mẫu thư đã duyệt. */
  body: { subject: string; text: string; html: string } | null;
  /** Ghi chú riêng của lá thư, ví dụ phần thay đổi theo dữ liệu thật. */
  note?: string;
};

function built(message: { subject: string; text: string; html: string }) {
  return { subject: message.subject, text: message.text, html: message.html };
}

const TEMPLATE_NOTE =
  'Thân thư lấy từ mẫu thư đã duyệt trong tab "Mẫu thư", nên nội dung đúng là bản thảo đang nằm ở đó.';

/** Nhóm bịa để dựng hai mẫu mail ghép nhóm Cross Mentoring bằng chính bộ dựng thư đang chạy. */
const CROSS_GROUP: CrossMailGroup = {
  id: "vi-du", code: "UEHCRM0001", field: "Nhân sự", status: "finalized", version: "", seasonLabel: "Mùa 12", recipients: [],
  mentor: { id: "mentor", name: MENTOR, email: SAMPLE_EMAIL, phone: "", hasProfile: true, gender: "female", company: "Công ty ví dụ", jobTitle: "Trưởng phòng Nhân sự", years: "8", expertise: "Tuyển dụng" },
  mentees: [
    { id: "mentee", name: MENTEE, email: SAMPLE_EMAIL, phone: "", hasProfile: true, year: "Năm 3", industry: "Nhân sự", position: "Thực tập sinh tuyển dụng", topics: ["CV và phỏng vấn"], problem: "Chưa biết trình bày kinh nghiệm hoạt động đội nhóm trong CV.", goal: "Có một bản CV ứng tuyển được.", format: "Online" }
  ]
};
const crossSample = (role: CrossMailRole) =>
  renderCrossMail({ text: CROSS_MAIL_DEFAULTS[role], group: CROSS_GROUP, recipient: { role, name: role === "mentor" ? MENTOR : MENTEE }, profileUrl: () => `${ORIGIN}/ho-so/ma-vi-du` });
const CROSS_SAMPLE_NOTE = "Mẫu mặc định. Admin sửa ở Vận hành → Cross Mentoring → Mẫu mail, và người gửi sửa riêng được cho từng lần gửi, nên thư thật có thể khác.";

export const EMAIL_SAMPLES: readonly EmailSample[] = [
  {
    kind: "mentee_application_confirmation",
    group: "Nộp đơn và tuyển chọn",
    title: "Xác nhận đã nhận đơn mentee",
    audience: "Bạn vừa nộp đơn mentee",
    trigger: "Ngay sau khi bấm gửi đơn ở form đăng ký mentee.",
    body: built(
      buildApplicationConfirmationEmail({ applicantName: MENTEE, role: "mentee", seasonLabel: SEASON })
    )
  },
  {
    kind: "mentor_application_confirmation",
    group: "Nộp đơn và tuyển chọn",
    title: "Xác nhận đã nhận đơn mentor",
    audience: "Anh/chị vừa nộp đơn mentor",
    trigger: "Ngay sau khi bấm gửi đơn ở form đăng ký mentor.",
    body: built(
      buildApplicationConfirmationEmail({ applicantName: MENTOR, role: "mentor", seasonLabel: SEASON })
    )
  },
  {
    kind: "mentor_confirmation_link",
    group: "Nộp đơn và tuyển chọn",
    title: "Link xác nhận tiếp tục mùa mới cho mentor cũ",
    audience: "Mentor các mùa trước",
    trigger: "Khi ban tổ chức gửi lời mời gia hạn ở mục Gia hạn mentor.",
    note: "Mỗi mentor nhận một đường dẫn riêng; mở link của người khác không dùng được.",
    body: built(
      buildMentorConfirmationLinkEmail({
        mentorName: MENTOR,
        seasonLabel: SEASON,
        confirmUrl: `${ORIGIN}/renew/ma-vi-du`,
        deadlineLabel: "25/09/2026"
      })
    )
  },
  {
    kind: "interview_round_invite",
    group: "Nộp đơn và tuyển chọn",
    title: "Mời vào vòng phỏng vấn",
    audience: "Ứng viên đã qua vòng hồ sơ",
    trigger: 'Khi ban tổ chức chọn "Mời phỏng vấn" cho một hoặc nhiều hồ sơ.',
    body: built(buildInterviewRoundInviteEmail({ candidateName: MENTOR, seasonLabel: SEASON }))
  },
  {
    kind: "interview_slot_invite",
    group: "Nộp đơn và tuyển chọn",
    title: "Mời mentor mới tự chọn giờ trao đổi với core team",
    audience: "Mentor đã nộp đơn, chưa trao đổi và chưa đặt lịch",
    trigger:
      "Khi có interviewer đăng giờ rảnh đầu tiên; nhắc lại sau mỗi 3 ngày nếu chưa chọn, tối đa 3 lần (lần 3 CC hộp thư ban tổ chức).",
    note: "Mỗi mentor nhận một đường dẫn riêng; mở link của người khác không đặt được.",
    body: built(
      buildInterviewSlotInviteEmail({
        candidateName: MENTOR,
        seasonLabel: SEASON,
        bookingUrl: `${ORIGIN}/dat-lich/ma-vi-du`,
        reminderNumber: 0,
        windowEndLabel: "11/10/2026",
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "interview_scheduled",
    group: "Nộp đơn và tuyển chọn",
    title: "Xác nhận buổi hẹn cho mentor vừa đặt lịch",
    audience: "Mentor vừa chọn xong một khung giờ trao đổi",
    trigger: "Ngay khi mentor bấm giữ một khung giờ trên trang đặt lịch.",
    body: built(
      buildInterviewInviteEmail({
        candidateName: MENTOR,
        seasonLabel: SEASON,
        slotLabel: "Thứ Năm 24/09/2026, 19:30–20:30 (giờ Việt Nam)",
        interviewerName: MENTEE,
        interviewerEmail: SAMPLE_EMAIL,
        interviewerPhone: "0900000000",
        manageUrl: `${ORIGIN}/dat-lich/ma-vi-du`,
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "interview_scheduled",
    group: "Nộp đơn và tuyển chọn",
    title: "Báo interviewer có mentor vừa đặt lịch",
    audience: "Người phỏng vấn của khung giờ vừa được đặt — và bản CC về hộp thư ban tổ chức",
    trigger: "Ngay khi mentor bấm giữ một khung giờ trên trang đặt lịch.",
    note: 'Cùng loại "interview_scheduled" trong sổ thư với lá thư gửi ứng viên, nhưng là hai nội dung khác nhau.',
    body: built(
      buildInterviewScheduleEmail({
        interviewerName: MENTEE,
        seasonLabel: SEASON,
        slotLabel: "Thứ Năm 24/09/2026, 19:30–20:30 (giờ Việt Nam)",
        candidateName: MENTOR,
        candidateEmail: SAMPLE_EMAIL,
        candidatePhone: "0900000000",
        applicationLink: `${ORIGIN}/reviews/ma-vi-du`,
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "interview_slot_cancelled",
    group: "Nộp đơn và tuyển chọn",
    title: "Báo huỷ một buổi phỏng vấn",
    audience: "Cả interviewer lẫn mentor của buổi bị huỷ (mỗi bên một bản)",
    trigger:
      "Khi mentor tự huỷ (còn hơn 24 giờ trước buổi hẹn) hoặc ban tổ chức huỷ trên trang Lịch phỏng vấn.",
    body: built(
      buildInterviewSlotCancelledEmail({
        audience: "candidate",
        recipientName: MENTOR,
        otherPartyName: MENTEE,
        slotLabel: "Thứ Năm 24/09/2026, 19:30–20:30 (giờ Việt Nam)",
        cancelledByLabel: "ban tổ chức huỷ",
        rebookUrl: `${ORIGIN}/dat-lich/ma-vi-du`,
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "mentee_session_invite",
    group: "Nộp đơn và tuyển chọn",
    title: "Mời mentee chọn ca phỏng vấn trực tiếp",
    audience: "Mentee đã được mời vào vòng phỏng vấn, chưa chọn ca",
    trigger: 'Khi ban tổ chức bấm "Gửi thư mời chọn ca" ở mục Ca phỏng vấn mentee.',
    note: "Mỗi mentee nhận một đường dẫn riêng. Ngày phỏng vấn và hạn chọn ca hệ thống tự đọc từ các ca đang mở.",
    body: built(
      buildMenteeSessionInviteEmail({
        candidateName: MENTEE,
        seasonLabel: SEASON,
        interviewDaysLabel: "Thứ Bảy 03/10/2026 và Chủ nhật 04/10/2026",
        bookingUrl: `${ORIGIN}/dat-ca/ma-vi-du`,
        deadlineLabel: "23:59 ngày 30/09/2026",
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "mentee_session_confirmed",
    group: "Nộp đơn và tuyển chọn",
    title: "Xác nhận ca phỏng vấn của mentee",
    audience: "Mentee vừa chọn hoặc vừa đổi ca phỏng vấn",
    trigger: "Ngay khi mentee bấm chọn ca, hoặc đổi sang ca khác, trên trang đặt ca.",
    note: "Ca chưa có địa điểm thì dòng địa điểm là câu hẹn báo sau, không để trống.",
    body: built(
      buildMenteeSessionConfirmedEmail({
        candidateName: MENTEE,
        sessionLabel: "Thứ Bảy 03/10/2026, 08:00 – 08:30 (giờ Việt Nam)",
        venueLabel: "Phòng ví dụ, Cơ sở UEH (ví dụ)",
        manageUrl: `${ORIGIN}/dat-ca/ma-vi-du`,
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "matching_round2_invite",
    group: "Nộp đơn và tuyển chọn",
    title: "Mời mentor chọn mentee — Ghép cặp Vòng 2",
    audience: "Mentor còn chỗ nhận mentee, đã có nhóm ngành",
    trigger: 'Khi ban tổ chức bấm "Gửi link chọn mentee" ở mục Vòng 2 · Báo cáo.',
    note: "Mỗi mentor một đường dẫn riêng. Đợt sau chỉ gửi cho mentor lúc đó vẫn còn chỗ, với câu mở đầu báo có thêm hồ sơ.",
    body: built(
      buildMatchingRound2InviteEmail({
        mentorName: MENTOR,
        seasonLabel: SEASON,
        // Câu mở đầu và giờ đi qua đúng các hàm của đợt gửi thật; giờ là lịch BTC chốt 14/10/2026.
        waveNote: round2WaveNote(1),
        groupLabel: "4. Marketing - Kinh doanh",
        slotsLabel: "2",
        pickUrl: `${ORIGIN}/chon-mentee/ma-vi-du`,
        opensLabel: round2OpensLabel("2026-10-15T03:00:00Z"),
        deadlineLabel: round2DeadlineLabel("2026-10-18T16:59:00Z"),
        hotlineZalo: "0919144638",
        guidePdfUrl: round2GuidePdfUrl(ORIGIN)
      })
    )
  },
  {
    kind: "matching_round2_reminder",
    group: "Nộp đơn và tuyển chọn",
    title: "Nhắc mentor chưa chọn mentee — Ghép cặp Vòng 2",
    audience: "Mentor còn chỗ, đã nhận thư mời Vòng 2 nhưng chưa có cặp Vòng 2 nào",
    trigger: 'Khi ban tổ chức bấm "Gửi thư nhắc" ở mục Vòng 2 · Báo cáo (chỉ khi vòng đang mở).',
    note: "Dùng lại đúng đường dẫn riêng đã gửi ở thư mời. Danh sách người nhận tính lúc bấm gửi; mỗi mentor chỉ được nhắc một lần trong 18 giờ.",
    body: built(
      buildMatchingRound2ReminderEmail({
        mentorName: MENTOR,
        seasonLabel: SEASON,
        slotsLabel: "2",
        waitingMentees: 41,
        pickUrl: `${ORIGIN}/chon-mentee/ma-vi-du`,
        deadlineLabel: round2DeadlineLabel("2026-10-18T16:59:00Z"),
        hotlineZalo: "0919144638",
        guidePdfUrl: round2GuidePdfUrl(ORIGIN)
      })
    )
  },
  {
    kind: "mentee_mentor_intro",
    group: "Nộp đơn và tuyển chọn",
    title: "Kết quả Matching — gửi mentee",
    audience: "Mentee đang có cặp ở mùa 12 (trừ mentee của các mentor trong danh sách giữ lại)",
    trigger: 'Khi ban tổ chức bấm "Gửi thư kết quả" ở mục Ghép cặp → Kết quả ghép cặp.',
    note: "Chữ nguyên văn mẫu MENTEE trong Doc của BTC. Link hồ sơ Mentor là riêng của từng người; mở được khi cặp còn hoạt động.",
    body: built(
      buildMatchResultMenteeEmail({
        menteeName: MENTEE,
        mentorName: MENTOR,
        mentorProfileUrl: `${ORIGIN}/ho-so/ma-vi-du`,
        handbookUrl: `${ORIGIN}${HANDBOOKS.mentee.path}`,
        kickoffRegisterUrl: null
      })
    )
  },
  {
    kind: "mentor_mentee_package",
    group: "Nộp đơn và tuyển chọn",
    title: "Kết quả Matching — gửi mentor",
    audience: "Mentor đang có cặp ở mùa 12 (trừ các mentor trong danh sách giữ lại)",
    trigger: 'Khi ban tổ chức bấm "Gửi thư kết quả" ở mục Ghép cặp → Kết quả ghép cặp; mentor và các mentee của họ đi cùng một lần bấm.',
    note: "Chữ nguyên văn mẫu MENTOR trong Doc của BTC. Một dòng link hồ sơ cho mỗi mentee.",
    body: built(
      buildMatchResultMentorEmail({
        mentorName: MENTOR,
        mentees: [
          { name: MENTEE, profileUrl: `${ORIGIN}/ho-so/ma-vi-du-1` },
          { name: "Lê Thị C (ví dụ)", profileUrl: `${ORIGIN}/ho-so/ma-vi-du-2` }
        ],
        handbookUrl: `${ORIGIN}${HANDBOOKS.mentor.path}`,
        kickoffRegisterUrl: null
      })
    )
  },
  {
    kind: "mentee_exemption_confirm",
    group: "Nộp đơn và tuyển chọn",
    title: "Mời Support team xác nhận tham gia mentee — đặc cách",
    audience: "Bạn Support team trong danh sách mentee đặc cách",
    trigger: 'Khi ban tổ chức bấm "Gửi thư mời xác nhận" ở mục Mentee → Đặc cách Support team.',
    note: "Người nhận không qua phỏng vấn; mở đường dẫn riêng và bấm xác nhận là thành mentee của mùa.",
    body: built(
      buildMenteeExemptionConfirmEmail({
        recipientName: MENTEE,
        seasonLabel: SEASON,
        confirmUrl: `${ORIGIN}/xac-nhan-mentee/ma-vi-du`,
        hotlineZalo: "0919144638"
      })
    )
  },
  {
    kind: "bao_loi_hoi_lai",
    group: "Vận hành nội bộ",
    title: "Hỏi lại người gửi báo lỗi",
    audience: "Thành viên ban tổ chức đã gửi một báo lỗi / góp ý trên VAM OS",
    trigger: "Khi người xử lý bấm “Gửi câu hỏi” ở Quản trị → Báo lỗi (hoặc lịch rà 17:00 hỏi lại).",
    note: "Người nhận đăng nhập VAM OS để trả lời bằng chữ + hình; báo lỗi chuyển sang “Chờ người gửi bổ sung”.",
    body: built(
      buildBaoLoiHoiLaiEmail({
        recipientName: MENTOR,
        ma: "VAM00012",
        tieuDe: "Không xuất được file Excel danh sách mentee",
        cauHoi: "Bạn cho mình biết bạn đang ở trang nào, chọn mùa nào và chụp màn hình lúc bấm “Xuất Excel” giúp nhé?",
        replyUrl: `${ORIGIN}/bao-loi?ticket=VAM00012`
      })
    )
  },
  {
    kind: "drop_case_assigned",
    group: "Vận hành nội bộ",
    title: "Giao xử lý Drop Case",
    audience: "Thành viên ban tổ chức được giao phụ trách một Drop Case",
    trigger: "Khi tạo Drop Case có người phụ trách, hoặc đổi người phụ trách, ở trang chi tiết cặp ghép.",
    note: "Mỗi lần giao gửi một lá. Thư không ghi lý do Drop; người nhận đăng nhập VAM OS để xem.",
    body: built(
      buildDropCaseAssignedEmail({
        recipientName: "Lê Thu Hà",
        mentorName: MENTOR,
        menteeName: MENTEE,
        hanText: "15/01/2027",
        caseUrl: `${ORIGIN}/matches/ma-vi-du`
      })
    )
  },
  {
    kind: "custom_form_receipt",
    group: "Nộp đơn và tuyển chọn",
    title: "Thư tự động sau khi gửi form tùy chỉnh",
    audience: "Người vừa gửi một form tùy chỉnh (tới trường Email bắt buộc đầu tiên của form)",
    trigger: "Ngay sau khi người điền bấm Gửi, nếu form bật “Gửi thư tự động cho người điền” (Vận hành → Form tùy chỉnh).",
    note: "Tiêu đề và nội dung do người soạn form tự viết trong trình tạo form; mẫu dưới đây là một ví dụ, để trống tiêu đề. Mỗi form gửi tối đa 300 lá thư tự động trong 24 giờ.",
    body: built(
      buildCustomFormReceiptEmail({
        formTitle: "Tuyển mentee Job Shadowing",
        body: "Chào bạn,\n\nBan tổ chức đã nhận đơn đăng ký Job Shadowing của bạn. Kết quả vòng hồ sơ sẽ được gửi qua email trước ngày 25/10.\n\nCảm ơn bạn đã quan tâm!"
      })
    )
  },
  {
    kind: "custom_form_mentor_submission",
    group: "Nộp đơn và tuyển chọn",
    title: "Câu trả lời form tùy chỉnh gửi mentor",
    audience: "Mentor đang ghép cặp với mentee vừa gửi form",
    trigger:
      "Form bật “Tự động gửi Submission cho Mentor”: ngay khi mentee gửi form nếu đã có mentor; chưa có thì gửi sau khi mentee được ghép cặp (lượt quét hằng ngày, hoặc nút “Gửi các bản đang chờ”).",
    note: "Lời nhắn do người soạn form tự viết; bảng câu trả lời lấy từ câu trả lời thật của mentee, trừ các câu đã ẩn. Mỗi câu trả lời chỉ gửi một lần.",
    body: built(
      buildCustomFormMentorSubmissionEmail({
        formTitle: "Đăng ký mục tiêu đầu kỳ",
        body: "Kính gửi anh/chị,\n\nMentee của anh/chị vừa hoàn thành form đăng ký mục tiêu. Anh/chị xem trước để chuẩn bị cho buổi gặp đầu tiên nhé.",
        menteeName: MENTEE,
        answers: [
          { label: "Họ và tên", value: MENTEE },
          { label: "Mục tiêu trong mùa này", value: "Tìm hiểu lộ trình nghề Phân tích dữ liệu" },
          { label: "Buổi rảnh", value: "Sáng; Tối" }
        ]
      })
    )
  },
  {
    kind: "review_batch_assigned",
    group: "Nộp đơn và tuyển chọn",
    title: "Giao một lô hồ sơ để chấm",
    audience: "Người chấm hồ sơ",
    trigger: "Khi ban tổ chức giao hồ sơ cho một người chấm.",
    body: built(
      buildReviewBatchAssignedEmail({
        reviewerName: MENTOR,
        seasonLabel: SEASON,
        assignmentCount: 8,
        reviewsUrl: `${ORIGIN}/reviews`,
        dueLabel: "23/09/2026",
        roleApplied: "mentee"
      })
    )
  },
  {
    kind: "reviewer_invite",
    group: "Tài khoản đăng nhập",
    title: "Mời mentor tham gia chấm hồ sơ hoặc phỏng vấn",
    audience: "Mentor được cấp quyền đánh giá hoặc phỏng vấn",
    trigger: 'Khi ban tổ chức bấm "Cấp quyền đánh giá" hoặc "Cấp quyền phỏng vấn".',
    note: "Đường dẫn trong thư chỉ dùng để đặt mật khẩu, mỗi người một link riêng.",
    body: built(
      buildReviewerInviteEmail({
        mentorName: MENTOR,
        seasonLabel: SEASON,
        linkUrl: SAMPLE_LINK,
        linkType: "invite",
        loginUrl: `${ORIGIN}/login`,
        loginEmail: SAMPLE_EMAIL,
        participationRole: "interviewer"
      })
    )
  },
  {
    kind: "participant_invite",
    group: "Tài khoản đăng nhập",
    title: "Mời mentor hoặc mentee tạo tài khoản đăng nhập",
    audience: "Thành viên chính thức của mùa",
    trigger: "Khi ban tổ chức mời tạo tài khoản ở mục Tài khoản đăng nhập.",
    body: built(
      buildParticipantInviteEmail({
        recipientName: MENTEE,
        linkUrl: SAMPLE_LINK,
        linkType: "invite",
        loginUrl: `${ORIGIN}/login`,
        loginEmail: SAMPLE_EMAIL
      })
    )
  },
  {
    kind: "staff_invite",
    group: "Tài khoản đăng nhập",
    title: "Mời một người vào ban tổ chức",
    audience: "Người được tạo tài khoản quản trị",
    trigger: "Khi tạo một tài khoản mới ở mục Quản lý người dùng.",
    body: built(
      buildStaffInviteEmail({
        fullName: MENTEE,
        roleLabel: "Support Team",
        linkUrl: SAMPLE_LINK,
        linkType: "invite",
        loginUrl: `${ORIGIN}/login`,
        loginEmail: SAMPLE_EMAIL
      })
    )
  },
  {
    kind: "event_registration_confirmation",
    group: "Sự kiện",
    title: "Xác nhận đăng ký sự kiện, kèm vé",
    audience: "Người vừa đăng ký một sự kiện",
    trigger: "Ngay sau khi đăng ký qua link sự kiện.",
    note: "Thư thật còn đính kèm ảnh mã QR để người nhận lưu về máy.",
    body: built(
      buildEventRegistrationConfirmationEmail({
        recipientName: MENTEE,
        eventName: "Mentor Orientation (ví dụ)",
        whenLabel: "08:00 – 11:30, thứ Bảy 27/09/2026",
        placeLabel: "Hội trường A, UEH (ví dụ)",
        mapUrl: "https://maps.app.goo.gl/vi-du",
        ticketUrl: `${ORIGIN}/ve/ma-vi-du`,
        ticketCode: "VIDU123456",
        shortCode: "VD12",
        qrPngBase64: null
      })
    )
  },
  {
    kind: "event_reminder",
    group: "Sự kiện",
    title: "Nhắc lịch trước sự kiện",
    audience: "Người đã đăng ký sự kiện",
    trigger: 'Khi ban tổ chức bấm "Gửi nhắc lịch" trên trang sự kiện.',
    body: built(
      buildEventReminderEmail({
        recipientName: MENTEE,
        eventName: "Mentor Orientation (ví dụ)",
        whenLabel: "08:00 – 11:30, thứ Bảy 27/09/2026",
        placeLabel: "Hội trường A, UEH (ví dụ)",
        mapUrl: "https://maps.app.goo.gl/vi-du",
        description: "Mang theo laptop và đến sớm 15 phút để check-in.",
        qrCheckin: true,
        ticketUrl: `${ORIGIN}/ve/ma-vi-du`,
        ticketCode: "VIDU123456",
        shortCode: "VD12",
        qrPngBase64: null
      })
    )
  },
  {
    kind: "event_survey",
    group: "Sự kiện",
    title: "Khảo sát cuối buổi (cũng là check out)",
    audience: "Người đã được check in ở buổi đó",
    trigger:
      'Tới giờ đã đặt ở khung "Khảo sát cuối buổi" trên trang sự kiện, hoặc khi ban tổ chức bấm "Gửi khảo sát ngay".',
    body: built(
      buildEventSurveyEmail({
        recipientName: MENTEE,
        eventName: "Mentee Orientation (ví dụ)",
        impressionQuestion: impressionQuestion("Mentee Orientation (ví dụ)"),
        question: QUESTION_PROMPT,
        trackingNotice: trackingNotice("Mentee Orientation (ví dụ)", "19/09/2026"),
        surveyUrl: `${ORIGIN}/khao-sat/ma-vi-du?tu=thu`
      })
    )
  },
  {
    kind: "event_schedule_change",
    group: "Sự kiện",
    title: "Báo đổi giờ hoặc đổi chỗ một buổi",
    audience: "Người đang giữ vé của buổi đó",
    trigger: "Khi ban tổ chức sửa giờ hoặc địa điểm và chọn gửi thư báo.",
    body: built(
      buildEventScheduleChangeEmail({
        recipientName: MENTEE,
        eventName: "Mentor Orientation (ví dụ)",
        whenLabel: "13:30 – 17:00, Chủ nhật 28/09/2026",
        previousWhenLabel: "08:00 – 11:30, thứ Bảy 27/09/2026",
        placeLabel: "Hội trường A, UEH (ví dụ)",
        mapUrl: "https://maps.app.goo.gl/vi-du",
        ticketUrl: `${ORIGIN}/ve/ma-vi-du`,
        shortCode: "VD12"
      })
    )
  },
  {
    kind: "cross_invite",
    group: "Cross-mentoring",
    title: "Mời mentor nhận một lượt cross-mentoring",
    audience: "Mentor phù hợp lĩnh vực",
    trigger: "Khi ban tổ chức mở một lượt cross-mentoring.",
    body: built(
      buildCrossInviteEmail({
        mentorName: MENTOR,
        fieldLabel: "Marketing",
        topic: "Định hướng nghề nghiệp ngành hàng tiêu dùng",
        seasonLabel: SEASON,
        respondUrl: `${ORIGIN}/cross/ma-vi-du`,
        deadlineLabel: "22/09/2026"
      })
    )
  },
  {
    kind: "cross_selected",
    group: "Cross-mentoring",
    title: "Báo mentor được chọn cho lượt cross-mentoring",
    audience: "Mentor đã nhận lời",
    trigger: "Khi ban tổ chức chốt người đồng hành cho một lượt.",
    body: built(
      buildCrossSelectedEmail({
        mentorName: MENTOR,
        fieldLabel: "Marketing",
        seasonLabel: SEASON,
        timeLabel: "20:00, thứ Ba 29/09/2026",
        location: `${ORIGIN}/vi-du-link-hop`
      })
    )
  },
  {
    kind: "cross_not_selected",
    group: "Cross-mentoring",
    title: "Báo mentor chưa được chọn lượt này",
    audience: "Mentor đã nhận lời nhưng lượt đã đủ người",
    trigger: "Khi ban tổ chức chốt người khác cho lượt đó.",
    body: built(
      buildCrossNotSelectedEmail({ mentorName: MENTOR, fieldLabel: "Marketing", seasonLabel: SEASON })
    )
  },
  {
    kind: "cross_scheduled",
    group: "Cross-mentoring",
    title: "Báo mentee lịch buổi cross-mentoring",
    audience: "Mentee của lượt cross-mentoring",
    trigger: "Khi buổi cross-mentoring đã có giờ.",
    body: built(
      buildCrossScheduledEmail({
        menteeName: MENTEE,
        fieldLabel: "Marketing",
        timeLabel: "20:00, thứ Ba 29/09/2026",
        location: `${ORIGIN}/vi-du-link-hop`,
        registerUrl: `${ORIGIN}/register/ma-vi-du`
      })
    )
  },
  {
    kind: "cross_group_mentee",
    group: "Cross-mentoring",
    title: "Kết quả ghép nhóm Cross Mentoring, gửi mentee",
    audience: "Từng mentee trong nhóm Cross Mentoring đã chốt",
    trigger: 'Khi ban tổ chức bấm "Gửi mail" rồi "Xác nhận gửi" ở mục Cross Mentoring.',
    note: CROSS_SAMPLE_NOTE,
    body: built(crossSample("mentee"))
  },
  {
    kind: "cross_group_mentor",
    group: "Cross-mentoring",
    title: "Thông tin nhóm Cross Mentoring, gửi Cross Mentor",
    audience: "Cross Mentor của nhóm đã chốt",
    trigger: 'Cùng lúc với mail gửi mentee của nhóm, hoặc khi báo lại sau khi đổi thành viên.',
    note: CROSS_SAMPLE_NOTE,
    body: built(crossSample("mentor"))
  },
  {
    kind: "recap_period_reminder",
    group: "Vận hành nội bộ",
    title: "Nhắc ban tổ chức thu recap trong kỳ",
    audience: "Ban tổ chức",
    trigger: "Khi tới hạn thu recap của một kỳ.",
    body: built(
      buildRecapPeriodReminderEmail({
        recipientName: MENTEE,
        periodLabel: "Tháng 9/2026",
        periodStart: "01/09/2026",
        periodEnd: "30/09/2026",
        importUrl: `${ORIGIN}/recaps/create`
      })
    )
  },
  {
    kind: "mentee_selected",
    group: "Thư dùng mẫu do ban tổ chức soạn",
    title: "Báo mentee được chọn",
    audience: "Mentee trúng tuyển",
    trigger: "Sau khi chốt kết quả và bấm gửi hàng loạt.",
    body: null,
    note: TEMPLATE_NOTE
  },
  {
    kind: "kickoff_invite",
    group: "Thư dùng mẫu do ban tổ chức soạn",
    title: "Mời dự lễ khởi động mùa",
    audience: "Mentor và mentee của mùa",
    trigger: "Khi ban tổ chức gửi thư mời kickoff.",
    body: null,
    note: TEMPLATE_NOTE
  },
  {
    kind: "general_announcement",
    group: "Thư dùng mẫu do ban tổ chức soạn",
    title: "Thông báo chung",
    audience: "Nhóm người nhận do ban tổ chức chọn",
    trigger: "Khi ban tổ chức gửi một thông báo tự soạn.",
    body: null,
    note: TEMPLATE_NOTE
  }
];

/** Mẫu theo từng nhóm, giữ nguyên thứ tự khai báo. */
export function emailSamplesByGroup(): Array<{ group: EmailSampleGroup; samples: EmailSample[] }> {
  return EMAIL_SAMPLE_GROUPS.map((group) => ({
    group,
    samples: EMAIL_SAMPLES.filter((sample) => sample.group === group)
  })).filter((entry) => entry.samples.length > 0);
}
