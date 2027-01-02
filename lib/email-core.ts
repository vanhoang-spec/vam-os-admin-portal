/**
 * lib/email-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure, dependency-light email helpers: send-gating, address normalisation and
 * the Vietnamese templates. No network, no Supabase, no `next/headers` — so the
 * whole surface is unit-testable and safe to import from anywhere on the server.
 *
 * Sending itself lives in lib/email.ts (Resend + outbound_emails logging).
 *
 * Template rule: every template is fully server-authored. The only values
 * interpolated are ones the operator controls (a mentor's own name, a season
 * code, a link this application generated). Applicant free text is never echoed
 * into an email body, so a public form can never be used to compose a message.
 */
import type { ParticipationRole } from "@/lib/recruitment-permissions-core";

export type EmailKind =
  | "mentor_confirmation_link"
  | "mentee_application_confirmation"
  | "mentor_application_confirmation"
  | "review_batch_assigned"
  | "interview_scheduled"
  | "reviewer_invite"
  // Thư báo một buổi đã đổi giờ, gửi cho những người đang giữ vé của buổi đó.
  | "event_schedule_change"
  // The four post-matching sends (migration 069). Their bodies come from an
  // approved template rather than from a builder in this file.
  | "mentee_selected"
  | "mentee_mentor_intro"
  | "mentor_mentee_package"
  | "kickoff_invite"
  // Internal, to the organisers: time to collect the group posts (migration 070).
  // Server-authored like the two above it, not a template anybody has to approve.
  | "recap_period_reminder"
  // The letter that gives a mentor or a mentee their account
  // (supabase/migrations/20260911140000_participant_account_invites.sql).
  | "participant_invite"
  // Thư mời một người vào ban tổ chức, gửi khi /admin/users tạo tài khoản
  // (supabase/migrations/20260913100000_outbound_emails_staff_invite.sql).
  //
  // Cố ý KHÔNG dùng lại 'reviewer_invite': `lib/enable-reviewer.ts` chống gửi
  // trùng bằng cách tra thư loại đó đã gửi cho địa chỉ này trong 60 phút gần
  // nhất, nên mời ai vào ban tổ chức sẽ chặn im lặng thư mời reviewer của chính
  // họ trong một tiếng.
  | "staff_invite"
  // Cross-mentoring (migration 072). The first carries a token a mentor answers
  // through; the other three simply tell somebody what was decided.
  | "cross_invite"
  | "cross_selected"
  | "cross_not_selected"
  | "cross_scheduled"
  // Kết quả ghép nhóm Cross Mentoring (VAM00061, migration 20261226150000): luồng mới, không dùng bốn loại trên.
  | "cross_group_mentee"
  | "cross_group_mentor"
  // ── main-only. Giữ giá trị này khi merge stack. ────────────────────────────
  // Thư báo ứng viên đã qua vòng hồ sơ và được mời vào vòng phỏng vấn — KHÁC
  // với `interview_scheduled`, vốn báo một buổi đã có giờ. Trên main chưa có
  // chỗ nào lưu giờ phỏng vấn, nên hai thời điểm này là hai lá thư khác nhau.
  | "interview_round_invite"
  // ── main-only. Giữ giá trị này khi merge stack. ────────────────────────────
  // Thư thông báo do Core Team tự soạn trên /operations/mail. Khác mọi giá trị
  // trên ở một điểm: thân thư KHÔNG do builder trong file này dựng, mà đến từ
  // một mẫu thư đã được duyệt. Xem lib/email-templates-core.ts.
  | "general_announcement"
  // Thư xác nhận đăng ký sự kiện, mang theo đường dẫn vé cá nhân và mã QR.
  | "event_registration_confirmation"
  // Thư nhắc lịch một buổi, do ban tổ chức bấm "Gửi remind" trên trang sự kiện
  // (supabase/migrations/20260914090000_event_reminders.sql).
  | "event_reminder"
  // Thư khảo sát sau sự kiện, gửi cho người đã check in. Nộp phiếu chính là thao
  // tác check out (supabase/migrations/20260919043000_event_survey_checkout.sql).
  | "event_survey"
  // Thư mời mentor mới tự đặt lịch phỏng vấn qua link riêng, và các thư nhắc
  // 3-6-9 ngày của nó (supabase/migrations/20260922100000_interview_slot_booking.sql).
  // KHÁC 'interview_round_invite': thư này mang link chọn giờ; thư kia chỉ báo
  // đã qua vòng hồ sơ. Và KHÁC 'interview_scheduled': lịch chưa chốt.
  | "interview_slot_invite"
  // Thư báo một buổi phỏng vấn đã bị huỷ (mentor tự huỷ khi còn >24h, hoặc ban
  // tổ chức huỷ), gửi cho cả interviewer lẫn mentor.
  | "interview_slot_cancelled"
  // Vòng phỏng vấn MENTEE (supabase/migrations/20260926100000_giai_doan_1_pv_mentee.sql).
  // KHÁC 'interview_round_invite': thư này mang link chọn ca; thư kia không có
  // link nào, và từ giai đoạn 1 mentee không còn nhận thư kia nữa.
  | "mentee_session_invite"
  // Xác nhận ca đã đặt — gửi cả khi đặt lần đầu lẫn khi đổi ca.
  | "mentee_session_confirmed"
  // Ghép cặp Vòng 2: mời mentor mở link riêng chọn mentee cùng nhóm ngành
  // (supabase/migrations/20261008080000_vong_2_mentor_chon_mentee.sql).
  | "matching_round2_invite"
  // Mentee đặc cách (Support team): mời mở link riêng bấm xác nhận tham gia mentee mùa này
  // (supabase/migrations/20261011150000_mentee_dac_cach_support_team.sql).
  | "mentee_exemption_confirm"
  // Form tùy chỉnh: thư tự động gửi người điền ngay sau khi gửi form, nội dung do BTC/Support team
  // soạn trong trình tạo form (supabase/migrations/20261015200000_form_tuy_chinh.sql).
  | "custom_form_receipt"
  // Form tùy chỉnh: câu trả lời của mentee gửi tới mentor đang ghép cặp (VAM00011,
  // supabase/migrations/20261101120000_form_gui_mentor.sql).
  | "custom_form_mentor_submission"
  // Ghép cặp Vòng 2: thư nhắc mentor chưa chọn mentee, kèm đúng đường dẫn đã gửi ở thư mời
  // (supabase/migrations/20261016220000_vong_2_thu_nhac.sql).
  | "matching_round2_reminder"
  // Báo lỗi: ban xử lý hỏi lại người gửi một báo lỗi chưa rõ, kèm link mở đúng báo lỗi để trả lời
  // (supabase/migrations/20261027200000_bao_loi.sql).
  | "bao_loi_hoi_lai"
  // Drop Case: báo người vừa được giao phụ trách (supabase/migrations/20270102100000_drop_cases.sql).
  | "drop_case_assigned";

/**
 * Một tệp đi kèm thư.
 *
 * `contentBase64` chứ không phải Buffer: cả hai nhà cung cấp đều nhận base64
 * qua JSON, và giữ nguyên dạng đó tránh một vòng chuyển đổi ở mỗi transport.
 */
export type EmailAttachment =
  | {
      filename: string;
      contentBase64: string;
      url?: undefined;
      /**
       * Ảnh nhúng trong thân thư: thân thư trỏ `<img src="cid:…">` tới mã này (BTC 15/10/2026, hình
       * timeline thư mời Vòng 2). Chỉ Resend nhúng được (`content_id`); qua Brevo ảnh thành tệp đính kèm.
       */
      contentId?: string;
      contentType?: string;
    }
  | {
      /**
       * Tệp người gửi tải lên từ thiết bị (Mail, VAM00037): nằm trong kho riêng, `url` là link tải
       * ký sẵn ngắn hạn mà NHÀ CUNG CẤP tự lấy (Brevo `attachment.url`, Resend `attachments.path`).
       * Máy chủ VAM không cầm byte của tệp — xem lib/mail-dinh-kem-core.ts.
       */
      filename: string;
      url: string;
      contentBase64?: undefined;
      contentId?: undefined;
      contentType?: string;
    };

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /**
   * Tệp đính kèm.
   *
   * Dùng cho tấm vé: ảnh QR đi kèm thư thì người nhận LƯU được vào máy, và ở
   * cửa sự kiện họ mở ảnh trong thư viện thay vì phải có mạng để mở trang vé.
   * Ảnh nhúng trong thân thư không làm được điều đó — nhiều hộp thư chặn ảnh
   * cho tới khi người đọc bấm "hiện ảnh", và không lưu riêng ra được.
   */
  attachments?: EmailAttachment[];
  /**
   * Địa chỉ nhận bản sao (CC).
   *
   * Dùng cho thư nhắc đặt lịch phỏng vấn lần thứ ba: ban tổ chức được CC để
   * biết mentor nào im lặng suốt chín ngày. CC chứ không phải gửi hai thư
   * riêng, vì hai bên cần THẤY nhau trong cùng một lá — đó chính là tín hiệu
   * "ban tổ chức đã biết chuyện này".
   */
  cc?: string[];
};

/** Who actually puts the message on the wire. */
export const EMAIL_PROVIDERS = ["brevo", "resend"] as const;
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];

/**
 * Resend unless told otherwise: from 06/10/2026 the program pays for Resend Pro
 * (50.000 thư/tháng, không trần theo ngày) and the Brevo plan is being wound
 * down. A missing or mistyped VAM_OS_EMAIL_PROVIDER must therefore fall to the
 * provider that is paid for, not to one that may no longer accept the key.
 * Brevo stays selectable by name as the way back.
 */
export const DEFAULT_EMAIL_PROVIDER: EmailProvider = "resend";

export type EmailGateEnv = {
  VAM_OS_EMAIL_ENABLED?: string;
  VERCEL_ENV?: string;
  NODE_ENV?: string;
  VAM_OS_EMAIL_PROVIDER?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  VAM_OS_EMAIL_FROM?: string;
};

export type EmailGateResult =
  | { canSend: true; provider: EmailProvider; apiKey: string; from: string }
  | { canSend: false; reason: string };

/** Which provider this deployment is configured to use. */
export function resolveEmailProvider(value: unknown): EmailProvider {
  const text = String(value ?? "").trim().toLowerCase();
  return (EMAIL_PROVIDERS as readonly string[]).includes(text)
    ? (text as EmailProvider)
    : DEFAULT_EMAIL_PROVIDER;
}

/**
 * Nhà cung cấp đang cấu hình — cho dòng sổ chưa qua nhà cung cấp nào (giữ chỗ
 * trước khi gửi, cổng gửi đang đóng). Ghi cứng một tên thì sau một lần đổi nhà
 * cung cấp, sổ thư nói sai về chính những dòng đó.
 */
export function configuredEmailProvider(env: Record<string, string | undefined> = process.env): EmailProvider {
  return resolveEmailProvider(env.VAM_OS_EMAIL_PROVIDER);
}

export type SenderAddress = { name: string | null; email: string };

/**
 * Split the configured From value.
 *
 * The env var is written the way a mail client shows it —
 * "UEH Mentoring <no-reply@vam.vn>" — because that is what an operator copies
 * from a provider's dashboard. Brevo wants the two halves separately, so the
 * parsing lives here where it can be tested rather than inline at the call.
 */
export function parseSenderAddress(value: unknown): SenderAddress | null {
  const text = String(value ?? "").replace(/[\r\n]+/g, " ").trim();
  if (!text) return null;

  const angled = text.match(/^(.*)<([^<>]+)>$/);
  if (angled) {
    const email = normalizeEmailAddress(angled[2]);
    if (!email) return null;
    const name = angled[1].trim().replace(/^["']|["']$/g, "").trim();
    return { name: name || null, email };
  }

  const email = normalizeEmailAddress(text);
  return email ? { name: null, email } : null;
}

/**
 * Decide whether this deployment may send mail at all.
 *
 * Two independent switches must both be on, so neither a stray env var nor a
 * preview deployment can mail real mentors:
 *   1. VAM_OS_EMAIL_ENABLED === "true"  (explicit opt-in, same convention as
 *      the season-config feature flags)
 *   2. the runtime is production        (VERCEL_ENV === "production", or a
 *      local NODE_ENV === "production" build when VERCEL_ENV is absent)
 * Configuration must also be present: a From address, and the API key of the
 * provider this deployment uses. The resolved provider and key are returned, so
 * the sender never reads the environment a second time and cannot end up
 * calling one provider with another provider's key.
 */
export function evaluateEmailGate(env: EmailGateEnv): EmailGateResult {
  if (env.VAM_OS_EMAIL_ENABLED !== "true") {
    return { canSend: false, reason: "VAM_OS_EMAIL_ENABLED chưa bật" };
  }

  const isProductionRuntime = env.VERCEL_ENV
    ? env.VERCEL_ENV === "production"
    : env.NODE_ENV === "production";
  if (!isProductionRuntime) {
    return { canSend: false, reason: "Môi trường không phải production" };
  }

  const provider = resolveEmailProvider(env.VAM_OS_EMAIL_PROVIDER);
  const apiKey = (provider === "brevo" ? env.BREVO_API_KEY : env.RESEND_API_KEY)?.trim() ?? "";
  if (!apiKey) {
    return {
      canSend: false,
      reason: provider === "brevo" ? "BREVO_API_KEY chưa cấu hình" : "RESEND_API_KEY chưa cấu hình"
    };
  }
  const from = env.VAM_OS_EMAIL_FROM?.trim() ?? "";
  if (!from) {
    return { canSend: false, reason: "VAM_OS_EMAIL_FROM chưa cấu hình" };
  }
  if (!parseSenderAddress(from)) {
    return { canSend: false, reason: "VAM_OS_EMAIL_FROM không phải địa chỉ hợp lệ" };
  }

  return { canSend: true, provider, apiKey, from };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailAddress(value: unknown): string | null {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || !EMAIL_PATTERN.test(text)) return null;
  // A newline in a recipient is a header-injection attempt; reject rather than strip.
  if (/[\r\n]/.test(text)) return null;
  return text;
}

/** Escape text before it is placed in an HTML body. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A person's display name, trimmed and bounded; falls back to a neutral greeting. */
export function safeDisplayName(value: unknown, fallback = "anh/chị"): string {
  const text = String(value ?? "").replace(/[\r\n\t]+/g, " ").trim();
  if (!text) return fallback;
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/**
 * Một câu văn hệ thống tự soạn (không phải tên người): gộp xuống dòng, KHÔNG cắt.
 * safeDisplayName cắt ở 120 ký tự vì nó dành cho tên — câu mở đầu thư mời Vòng 2 (127 ký tự)
 * đã bị cắt thành "…cùng nhóm ngành với anh/chị, ..." (phát hiện 14/10/2026, trước khi gửi).
 */
export function safeSentence(value: unknown, fallback = ""): string {
  const text = String(value ?? "").replace(/[\r\n\t]+/g, " ").trim();
  return text || fallback;
}

/**
 * Only ever accept a link this application generated. A confirmation email must
 * not be able to carry an arbitrary URL supplied by a caller.
 */
export function isSafeAppLink(url: string, baseUrl: string): boolean {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!base.startsWith("https://") && !base.startsWith("http://localhost")) return false;
  if (!url.startsWith(`${base}/`)) return false;
  if (/[\r\n\s]/.test(url)) return false;
  return true;
}

const SIGNATURE_TEXT = "Ban tổ chức UEH Mentoring\nVietnam Alumni Mentoring";
export const SIGNATURE_HTML =
  '<p style="margin:24px 0 0;color:#4f6b60;font-size:13px;line-height:20px">Ban tổ chức UEH Mentoring<br />Vietnam Alumni Mentoring</p>';

/**
 * Câu nhắc đường dây hỗ trợ trong lúc bộ lịch còn đang hoàn thiện (23/09/2026).
 *
 * KHÁC hotline Zalo của ban tổ chức: số này là người trực kỹ thuật, dành cho
 * ứng viên gặp trục trặc trên trang đặt lịch. Là một HẰNG chứ không phải một
 * câu chép vào bốn lá thư, để hết đợt hoàn thiện thì xoá một chỗ là cả bốn lá
 * cùng sạch — chép tay thì sẽ sót lá thứ tư.
 */
const SUPPORT_NOTE_TEXT =
  "Do hệ thống trong quá trình hoàn thiện nên có thể có trục trặc, xin anh chị liên lạc số 0777885674 (Bảo Châu) nếu cần trợ giúp. Xin cảm ơn.";
const SUPPORT_NOTE_HTML = `<p style="color:#4f6b60;font-size:13px">${SUPPORT_NOTE_TEXT}</p>`;

function wrapHtml(bodyHtml: string): string {
  return [
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">',
    bodyHtml,
    SIGNATURE_HTML,
    "</div>"
  ].join("");
}

/** Invitation asking a Season 11 mentor to confirm participation in the new season. */
export function buildMentorConfirmationLinkEmail(input: {
  mentorName: string;
  seasonLabel: string;
  confirmUrl: string;
  deadlineLabel?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName);
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const deadline = input.deadlineLabel ? safeDisplayName(input.deadlineLabel) : null;

  const subject = `[UEH Mentoring] Xác nhận đồng hành ${season}`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Ban tổ chức UEH Mentoring đang chuẩn bị cho ${season} và rất mong tiếp tục đồng hành cùng anh/chị.`,
    "",
    "Anh/chị vui lòng xác nhận qua đường dẫn dành riêng dưới đây (khoảng 1 phút):",
    input.confirmUrl,
    "",
    "Trong biểu mẫu, anh/chị cho biết:",
    "- Có tiếp tục tham gia mùa này hay không",
    "- Số mentee tối đa có thể nhận (1 đến 3)",
    "- Có sẵn sàng tham gia chấm hồ sơ và phỏng vấn mentee hay không",
    ""
  ];
  if (deadline) {
    lines.push(`Đường dẫn có hiệu lực đến ${deadline}.`, "");
  }
  lines.push(
    "Đường dẫn là riêng cho anh/chị, vui lòng không chuyển tiếp cho người khác.",
    "Nếu cần hỗ trợ, anh/chị chỉ cần trả lời email này.",
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Ban tổ chức UEH Mentoring đang chuẩn bị cho <strong>${escapeHtml(season)}</strong> và rất mong tiếp tục đồng hành cùng anh/chị.</p>`,
      `<p style="margin:20px 0"><a href="${escapeHtml(input.confirmUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Xác nhận đồng hành ${escapeHtml(season)}</a></p>`,
      "<p>Trong biểu mẫu, anh/chị cho biết:</p>",
      "<ul><li>Có tiếp tục tham gia mùa này hay không</li><li>Số mentee tối đa có thể nhận (1 đến 3)</li><li>Có sẵn sàng tham gia chấm hồ sơ và phỏng vấn mentee hay không</li></ul>",
      deadline ? `<p>Đường dẫn có hiệu lực đến <strong>${escapeHtml(deadline)}</strong>.</p>` : "",
      "<p>Đường dẫn là riêng cho anh/chị, vui lòng không chuyển tiếp cho người khác. Nếu cần hỗ trợ, anh/chị chỉ cần trả lời email này.</p>",
      `<p style="color:#4f6b60;font-size:13px">Nếu nút trên không hoạt động, anh/chị mở đường dẫn sau: ${escapeHtml(input.confirmUrl)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/** Receipt sent to an applicant right after a public application is stored. */
export function buildApplicationConfirmationEmail(input: {
  applicantName: string;
  role: "mentor" | "mentee";
  seasonLabel: string;
  /**
   * Link đặt lịch phỏng vấn riêng của đơn — chỉ đơn MENTOR mới có, trong đợt
   * phỏng vấn 1:1. Có link thì thư gộp luôn hai việc: "đã nhận đơn" và "chọn
   * giờ phỏng vấn ngay tại đây" — mentor vừa nộp xong khỏi phải chờ lá thư
   * mời thứ hai. Mentee truyền gì vào đây cũng bị bỏ qua.
   */
  bookingUrl?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.applicantName, input.role === "mentor" ? "anh/chị" : "bạn");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const roleLabel = input.role === "mentor" ? "mentor" : "mentee";
  const you = input.role === "mentor" ? "anh/chị" : "bạn";
  const bookingUrl = input.role === "mentor" ? (input.bookingUrl ?? null) : null;

  const subject = `[UEH Mentoring] Đã nhận đơn đăng ký ${roleLabel} — ${season}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Ban tổ chức UEH Mentoring đã nhận được đơn đăng ký ${roleLabel} của ${you} cho ${season}.`,
    ""
  ];
  if (bookingUrl) {
    lines.push(
      "Các bước tiếp theo:",
      "1. Ban tổ chức rà soát hồ sơ",
      `2. ${you === "anh/chị" ? "Anh/chị" : "Bạn"} chọn giờ trao đổi 1:1 với core team ngay tại đường dẫn riêng dưới đây`,
      "3. Kết quả và thông tin ghép cặp sẽ được thông báo sau buổi trao đổi",
      "",
      `Đặt lịch trao đổi của ${you} (đường dẫn riêng, vui lòng không chuyển tiếp):`,
      bookingUrl,
      "",
      SUPPORT_NOTE_TEXT,
      ""
    );
  } else {
    lines.push(
      "Các bước tiếp theo:",
      "1. Ban tổ chức rà soát và chấm hồ sơ",
      "2. Nếu hồ sơ phù hợp, ban tổ chức sẽ mời phỏng vấn qua email",
      "3. Kết quả và thông tin ghép cặp sẽ được thông báo sau vòng phỏng vấn",
      ""
    );
  }
  lines.push(
    `Đây là email xác nhận tự động, ${you} không cần trả lời.`,
    `Nếu ${you} cần chỉnh sửa thông tin đã gửi, vui lòng trả lời email này để ban tổ chức hỗ trợ.`,
    "",
    `Cảm ơn ${you} đã quan tâm đến chương trình.`,
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Ban tổ chức UEH Mentoring đã nhận được đơn đăng ký <strong>${escapeHtml(roleLabel)}</strong> của ${escapeHtml(you)} cho <strong>${escapeHtml(season)}</strong>.</p>`,
      "<p>Các bước tiếp theo:</p>",
      bookingUrl
        ? `<ol><li>Ban tổ chức rà soát hồ sơ</li><li>${escapeHtml(you === "anh/chị" ? "Anh/chị" : "Bạn")} chọn giờ trao đổi 1:1 với core team ngay tại đường dẫn riêng dưới đây</li><li>Kết quả và thông tin ghép cặp sẽ được thông báo sau buổi trao đổi</li></ol>`
        : "<ol><li>Ban tổ chức rà soát và chấm hồ sơ</li><li>Nếu hồ sơ phù hợp, ban tổ chức sẽ mời phỏng vấn qua email</li><li>Kết quả và thông tin ghép cặp sẽ được thông báo sau vòng phỏng vấn</li></ol>",
      bookingUrl
        ? `<p style="margin:20px 0"><a href="${escapeHtml(bookingUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Chọn giờ trao đổi</a></p><p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho ${escapeHtml(you)}, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(bookingUrl)}</p>${SUPPORT_NOTE_HTML}`
        : "",
      `<p>Đây là email xác nhận tự động, ${escapeHtml(you)} không cần trả lời. Nếu cần chỉnh sửa thông tin đã gửi, vui lòng trả lời email này để ban tổ chức hỗ trợ.</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/** Subject of the reviewer letter; separate so a failed send can still be logged under it. */
export function reviewerInviteSubject(seasonLabel: string): string {
  return `[UEH Mentoring] Tài khoản chấm hồ sơ ${safeDisplayName(seasonLabel, "mùa mới")}`;
}

/**
 * Buổi Training chấm phỏng vấn Tuyển Mentee Mùa 12, chốt với BTC 30/09/2026.
 * Chỉ một lần, gắn với đợt phỏng vấn 03–04/10 — XOÁ HẲN HẰNG SỐ NÀY VÀ KHỐI
 * TRAINING TRONG buildReviewerInviteEmail SAU KHI BUỔI 02/10 ĐÃ DIỄN RA, đừng
 * để lại cho mùa sau đọc nhầm là lịch cố định.
 */
const INTERVIEWER_TRAINING_NOTICE = {
  time: "20:00 - 20:30 ngày 2/10",
  format: "Online",
  meetUrl: "https://meet.google.com/kex-msfx-xva",
  agenda: [
    "Giới thiệu quy trình Vòng phỏng vấn Tuyển Mentee",
    "Hướng dẫn tiêu chí và cách thức đánh giá ứng viên",
    "Làm rõ những điểm cần lưu ý trong quá trình phỏng vấn",
    "Hướng dẫn quy trình lựa chọn Mentee sau phỏng vấn"
  ]
} as const;

/**
 * Letter for a mentor who agreed to score applications or interview this
 * season — or, with `linkType: "recovery"`, a fresh password link for an
 * account that has never been signed into.
 *
 * The link only sets a password; it does not sign anyone in. So the letter
 * spells the login out as a second step, the same shape as the participant
 * letter.
 *
 * `participationRole` chọn có chèn khối Training phỏng vấn hay không — chỉ
 * người được cấp quyền INTERVIEWER mới cần buổi đó; người chỉ chấm hồ sơ
 * (reviewer) không liên quan tới vòng phỏng vấn.
 */
export function buildReviewerInviteEmail(input: {
  mentorName: string;
  seasonLabel: string;
  linkUrl: string;
  linkType: "invite" | "recovery";
  loginUrl: string;
  loginEmail: string;
  participationRole: ParticipationRole;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName);
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const loginEmail = normalizeEmailAddress(input.loginEmail) ?? safeDisplayName(input.loginEmail, "");
  const subject = reviewerInviteSubject(input.seasonLabel);
  const isInterviewer = input.participationRole === "interviewer";

  const intro =
    input.linkType === "recovery"
      ? `Ban tổ chức gửi lại đường dẫn đặt mật khẩu cho tài khoản VAM OS mà anh/chị dùng để tham gia tuyển sinh ${season}. Đường dẫn trong các thư trước (nếu có) không còn dùng được.`
      : `Cảm ơn anh/chị đã nhận lời tham gia tuyển sinh ${season}. Ban tổ chức đã tạo tài khoản trên VAM OS cho anh/chị.`;
  const step2 = `Bước 2 — Đăng nhập tại ${input.loginUrl} bằng email ${loginEmail} và mật khẩu vừa đặt, rồi vào mục “Công việc của tôi” (đầu menu) để xem các hồ sơ được phân công.`;
  const expiry =
    "Đường dẫn là riêng cho anh/chị, chỉ dùng được một lần và có hạn sử dụng — vui lòng không chuyển tiếp. Nếu đã hết hạn, vui lòng liên hệ ban tổ chức để nhận đường dẫn mới.";
  const trainingIntro = `Nhằm đảm bảo anh/chị có đầy đủ thông tin và thống nhất cách thức đánh giá trong quá trình phỏng vấn, ban tổ chức tổ chức buổi Training Chấm phỏng vấn Tuyển Mentee ${season} với thông tin như sau:`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    intro,
    "",
    "Bước 1 — Bấm vào đường dẫn dưới đây để đặt mật khẩu:",
    input.linkUrl,
    "",
    step2,
    "",
    ...(isInterviewer
      ? [
          trainingIntro,
          "",
          "Thông tin buổi Training:",
          `- Thời gian: ${INTERVIEWER_TRAINING_NOTICE.time}`,
          `- Hình thức: ${INTERVIEWER_TRAINING_NOTICE.format}`,
          `- Link tham dự: ${INTERVIEWER_TRAINING_NOTICE.meetUrl}`,
          "- Nội dung chính:",
          ...INTERVIEWER_TRAINING_NOTICE.agenda.map((item) => `  + ${item}`),
          ""
        ]
      : []),
    expiry,
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  ];

  const trainingHtml = isInterviewer
    ? [
        `<p>${escapeHtml(trainingIntro)}</p>`,
        '<p style="margin-bottom:4px"><strong>Thông tin buổi Training:</strong></p>',
        '<ul style="margin-top:0">',
        `<li>Thời gian: ${escapeHtml(INTERVIEWER_TRAINING_NOTICE.time)}</li>`,
        `<li>Hình thức: ${escapeHtml(INTERVIEWER_TRAINING_NOTICE.format)}</li>`,
        `<li>Link tham dự: <a href="${escapeHtml(INTERVIEWER_TRAINING_NOTICE.meetUrl)}">${escapeHtml(INTERVIEWER_TRAINING_NOTICE.meetUrl)}</a></li>`,
        "<li>Nội dung chính:<ul>",
        INTERVIEWER_TRAINING_NOTICE.agenda.map((item) => `<li>${escapeHtml(item)}</li>`).join(""),
        "</ul></li>",
        "</ul>"
      ].join("")
    : "";

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      "<p><strong>Bước 1</strong> — Bấm nút dưới đây để đặt mật khẩu:</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.linkUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Đặt mật khẩu</a></p>`,
      `<p><strong>Bước 2</strong> — Đăng nhập tại <a href="${escapeHtml(input.loginUrl)}">${escapeHtml(input.loginUrl)}</a> bằng email <strong>${escapeHtml(loginEmail)}</strong> và mật khẩu vừa đặt, rồi vào mục <strong>Đánh giá</strong> để xem các hồ sơ được phân công.</p>`,
      trainingHtml,
      `<p>${escapeHtml(expiry)}</p>`,
      `<p style="color:#4f6b60;font-size:13px">Nếu nút trên không hoạt động, anh/chị mở đường dẫn sau: ${escapeHtml(input.linkUrl)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/** Tiêu đề thư mời nhân sự; tách riêng để một lần gửi hỏng vẫn ghi sổ được đúng tiêu đề. */
export function staffInviteSubject(): string {
  return "[UEH Mentoring] Tài khoản VAM OS của anh/chị";
}

/**
 * Thư mời một người vào ban tổ chức.
 *
 * Tài khoản được kích hoạt ngay lúc tạo, nên thư chỉ có hai bước: đặt mật khẩu,
 * rồi đăng nhập. Đừng thêm lại câu "chờ ban tổ chức bật tài khoản" — bước đó đã
 * bỏ, và một lời dặn chờ đợi không có thật khiến người nhận ngồi chờ thay vì
 * đăng nhập.
 */
export function buildStaffInviteEmail(input: {
  fullName: string;
  roleLabel: string;
  linkUrl: string;
  linkType: "invite" | "recovery";
  loginUrl: string;
  loginEmail: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.fullName);
  const role = safeDisplayName(input.roleLabel, "thành viên ban tổ chức");
  const loginEmail = normalizeEmailAddress(input.loginEmail) ?? safeDisplayName(input.loginEmail, "");
  const subject = staffInviteSubject();

  const intro =
    input.linkType === "recovery"
      ? `Ban tổ chức gửi lại đường dẫn đặt mật khẩu cho tài khoản VAM OS của anh/chị. Đường dẫn trong các thư trước (nếu có) không còn dùng được.`
      : `Ban tổ chức UEH Mentoring đã tạo cho anh/chị một tài khoản trên VAM OS với vai trò ${role}.`;
  const step2 = `Bước 2 — Đăng nhập tại ${input.loginUrl} bằng email ${loginEmail} và mật khẩu vừa đặt.`;
  const expiry =
    "Đường dẫn là riêng cho anh/chị, chỉ dùng được một lần và có hạn sử dụng — vui lòng không chuyển tiếp. Nếu đã hết hạn, vui lòng liên hệ ban tổ chức để nhận đường dẫn mới.";

  const lines = [
    `Kính gửi ${name},`,
    "",
    intro,
    "",
    "Bước 1 — Bấm vào đường dẫn dưới đây để đặt mật khẩu:",
    input.linkUrl,
    "",
    step2,
    "",
    expiry,
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      "<p><strong>Bước 1</strong> — Bấm nút dưới đây để đặt mật khẩu:</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.linkUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Đặt mật khẩu</a></p>`,
      `<p><strong>Bước 2</strong> — Đăng nhập tại <a href="${escapeHtml(input.loginUrl)}">${escapeHtml(input.loginUrl)}</a> bằng email <strong>${escapeHtml(loginEmail)}</strong> và mật khẩu vừa đặt.</p>`,
      `<p>${escapeHtml(expiry)}</p>`,
      `<p style="color:#4f6b60;font-size:13px">Nếu nút trên không hoạt động, anh/chị mở đường dẫn sau: ${escapeHtml(input.linkUrl)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Notice that a lot of applications is waiting for this reviewer.
 *
 * `dueLabel` is a date (DD/MM/YYYY) meaning the END of that day in Vietnam —
 * the reading `lib/review-due.ts` stores. The mail says "hết ngày": the old
 * "trước 20/09" reads as "before the 20th begins", so a careful reviewer
 * finishes a day early and a relaxed one is flagged late.
 */
export function buildReviewBatchAssignedEmail(input: {
  reviewerName: string;
  seasonLabel: string;
  assignmentCount: number;
  reviewsUrl: string;
  dueLabel?: string | null;
  /** `mentor` / `mentee` — what the applications in this lot applied for. */
  roleApplied?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.reviewerName);
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const count = Math.max(0, Math.floor(Number(input.assignmentCount) || 0));
  const due = input.dueLabel ? safeDisplayName(input.dueLabel) : null;
  // A lot holds one role only — the assign RPC refuses a mixed lot. When the
  // role is unknown say "hồ sơ" rather than guess: calling mentor applications
  // "hồ sơ mentee" is wrong to the very person holding them.
  const role = String(input.roleApplied ?? "").trim().toLowerCase();
  const unit = role === "mentor" || role === "mentee" ? `hồ sơ ${role}` : "hồ sơ";

  const subject = due
    ? `[UEH Mentoring] ${count} ${unit} chờ anh/chị chấm — ${season}, hạn ${due}`
    : `[UEH Mentoring] ${count} ${unit} chờ anh/chị chấm — ${season}`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Ban tổ chức vừa phân công ${count} ${unit} ${season} cho anh/chị chấm.`,
    ""
  ];
  if (due) lines.push(`Hạn hoàn tất: hết ngày ${due} (giờ Việt Nam).`, "");
  lines.push(
    "Anh/chị đăng nhập VAM OS và vào mục “Công việc của tôi” (đầu menu) để bắt đầu, hoặc mở thẳng link:",
    input.reviewsUrl,
    "",
    "Mỗi hồ sơ được chấm theo 5 tiêu chí (thang điểm 1–5) kèm một đề xuất.",
    "",
    "Nếu anh/chị cần hỗ trợ hoặc muốn điều chỉnh số lượng hồ sơ, vui lòng trả lời email này.",
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Ban tổ chức vừa phân công <strong>${count} ${escapeHtml(unit)}</strong> ${escapeHtml(season)} cho anh/chị chấm.</p>`,
      due ? `<p>Hạn hoàn tất: <strong>hết ngày ${escapeHtml(due)}</strong> (giờ Việt Nam).</p>` : "",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.reviewsUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở danh sách hồ sơ</a></p>`,
      "<p>Mỗi hồ sơ được chấm theo 5 tiêu chí (thang điểm 1–5) kèm một đề xuất.</p>",
      "<p>Nếu anh/chị cần hỗ trợ hoặc muốn điều chỉnh số lượng hồ sơ, vui lòng trả lời email này.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Một mentor mới vừa đặt lịch phỏng vấn với interviewer này — thư xác nhận
 * gửi interviewer, và cũng chính là bản CC về hộp thư ban tổ chức.
 *
 * Viết lại 22/09/2026 cho bộ lịch tự đặt (trước đó hàm nhận "N ứng viên
 * mentee" và chưa từng có người gọi, vì hệ thống chưa có chỗ lưu giờ).
 */
export function buildInterviewScheduleEmail(input: {
  interviewerName: string;
  seasonLabel: string;
  slotLabel: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone?: string | null;
  /**
   * Mở THẲNG vào hồ sơ ứng viên của buổi hẹn này — `/reviews/<id của phiếu
   * phỏng vấn>` khi có, hoặc `/applications/<id>` cho bản CC ban tổ chức.
   * Không phải đường dẫn tới một trang danh sách: người phỏng vấn bấm một
   * cái là vào thẳng đúng người, không phải tự tìm giữa nhiều hồ sơ khác.
   */
  applicationLink: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.interviewerName);
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const slot = safeDisplayName(input.slotLabel, "");
  const candidate = safeDisplayName(input.candidateName, "ứng viên");
  const candidatePhone = input.candidatePhone ? safeDisplayName(input.candidatePhone, "") : null;

  const subject = `[UEH Mentoring] Lịch phỏng vấn mentor ${candidate} — ${slot}`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Một ứng viên mentor ${season} vừa đặt lịch phỏng vấn online 1:1 với anh/chị theo giờ anh/chị đã đăng ký rảnh:`,
    "",
    `- Thời gian: ${slot}`,
    `- Ứng viên: ${candidate}`,
    `- Email: ${input.candidateEmail}`
  ];
  if (candidatePhone) lines.push(`- Số điện thoại: ${candidatePhone}`);
  lines.push(
    "",
    "Anh/chị chủ động liên hệ ứng viên trước buổi để thống nhất kênh gọi online (Google Meet/Zoom/Zalo).",
    "Anh/chị mở đường dẫn dưới đây để xem hồ sơ ứng viên; sau buổi phỏng vấn dùng đúng trang này để chấm điểm và ghi đề xuất:",
    input.applicationLink,
    "",
    `Nếu giờ này không còn phù hợp, anh/chị báo ban tổ chức qua Zalo ${input.hotlineZalo} hoặc trả lời email này để sắp xếp lại.`,
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  );

  const detailRows = [
    `<li>Thời gian: <strong>${escapeHtml(slot)}</strong></li>`,
    `<li>Ứng viên: <strong>${escapeHtml(candidate)}</strong></li>`,
    `<li>Email: ${escapeHtml(input.candidateEmail)}</li>`,
    candidatePhone ? `<li>Số điện thoại: ${escapeHtml(candidatePhone)}</li>` : ""
  ].join("");

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Một ứng viên mentor ${escapeHtml(season)} vừa đặt lịch phỏng vấn online 1:1 với anh/chị theo giờ anh/chị đã đăng ký rảnh:</p>`,
      `<ul>${detailRows}</ul>`,
      "<p>Anh/chị chủ động liên hệ ứng viên trước buổi để thống nhất kênh gọi online (Google Meet/Zoom/Zalo).</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.applicationLink)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Xem hồ sơ ứng viên & chấm điểm</a></p>`,
      `<p>Nếu giờ này không còn phù hợp, anh/chị báo ban tổ chức qua Zalo <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này để sắp xếp lại.</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư xác nhận buổi hẹn, gửi cho chính mentor vừa đặt lịch.
 *
 * Viết lại 22/09/2026 cho bộ lịch tự đặt: mang đủ thông tin liên hệ của
 * interviewer và đường dẫn quản lý lịch riêng (tự huỷ được khi còn hơn 24
 * giờ; sát giờ hơn thì hotline).
 */
export function buildInterviewInviteEmail(input: {
  candidateName: string;
  seasonLabel: string;
  slotLabel: string;
  interviewerName: string;
  interviewerEmail: string;
  interviewerPhone?: string | null;
  manageUrl: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.candidateName, "anh/chị");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const slot = safeDisplayName(input.slotLabel, "");
  const interviewer = safeDisplayName(input.interviewerName, "người của core team");
  const interviewerPhone = input.interviewerPhone ? safeDisplayName(input.interviewerPhone, "") : null;

  const subject = `[UEH Mentoring] Xác nhận lịch trao đổi với core team — ${slot}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Anh/chị đã đặt thành công buổi trao đổi 1:1 với core team cho đơn đăng ký mentor ${season}:`,
    "",
    `- Thời gian: ${slot}`,
    `- Người trao đổi: ${interviewer}`,
    `- Email: ${input.interviewerEmail}`
  ];
  if (interviewerPhone) lines.push(`- Số điện thoại: ${interviewerPhone}`);
  lines.push(
    "",
    "Buổi trao đổi diễn ra online, kéo dài khoảng 30–60 phút. Người trao đổi sẽ liên hệ anh/chị để thống nhất kênh gọi (Google Meet/Zoom/Zalo) — anh/chị vui lòng để ý email và điện thoại.",
    "",
    "Cần đổi lịch? Khi còn NHIỀU HƠN 24 giờ trước buổi hẹn, anh/chị tự huỷ và chọn giờ khác tại đường dẫn riêng của mình:",
    input.manageUrl,
    `Sát giờ hơn, anh/chị liên hệ ban tổ chức qua Zalo ${input.hotlineZalo}.`,
    "",
    SUPPORT_NOTE_TEXT,
    "",
    "Hẹn gặp anh/chị.",
    "",
    SIGNATURE_TEXT
  );

  const detailRows = [
    `<li>Thời gian: <strong>${escapeHtml(slot)}</strong></li>`,
    `<li>Người trao đổi: <strong>${escapeHtml(interviewer)}</strong></li>`,
    `<li>Email: ${escapeHtml(input.interviewerEmail)}</li>`,
    interviewerPhone ? `<li>Số điện thoại: ${escapeHtml(interviewerPhone)}</li>` : ""
  ].join("");

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Anh/chị đã đặt thành công buổi trao đổi 1:1 với core team cho đơn đăng ký mentor <strong>${escapeHtml(season)}</strong>:</p>`,
      `<ul>${detailRows}</ul>`,
      "<p>Buổi trao đổi diễn ra online, kéo dài khoảng 30–60 phút. Người trao đổi sẽ liên hệ anh/chị để thống nhất kênh gọi (Google Meet/Zoom/Zalo) — anh/chị vui lòng để ý email và điện thoại.</p>",
      `<p>Cần đổi lịch? Khi còn <strong>nhiều hơn 24 giờ</strong> trước buổi hẹn, anh/chị tự huỷ và chọn giờ khác tại <a href="${escapeHtml(input.manageUrl)}">đường dẫn riêng của mình</a>. Sát giờ hơn, anh/chị liên hệ ban tổ chức qua Zalo <strong>${escapeHtml(input.hotlineZalo)}</strong>.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Nếu đường dẫn trên không mở được: ${escapeHtml(input.manageUrl)}</p>`,
      SUPPORT_NOTE_HTML
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư mời mentor mới tự chọn giờ phỏng vấn — và các thư nhắc của nó.
 *
 * `reminderNumber` 0 là thư mời đầu; 1..3 là ba lượt nhắc cách nhau 3 ngày.
 * Nội dung nhắc nói thẳng đây là lần thứ mấy, để người nhận hiểu chuỗi thư
 * không phải máy gửi trùng.
 */
export function buildInterviewSlotInviteEmail(input: {
  candidateName: string;
  seasonLabel: string;
  bookingUrl: string;
  reminderNumber: number;
  windowEndLabel: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.candidateName, "anh/chị");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const reminder = Math.max(0, Math.floor(Number(input.reminderNumber) || 0));
  const deadline = safeDisplayName(input.windowEndLabel, "");

  const subject =
    reminder > 0
      ? `[UEH Mentoring] Nhắc lần ${reminder}: chọn giờ trao đổi với core team — ${season}`
      : `[UEH Mentoring] Mời chọn giờ trao đổi với core team — ${season}`;

  const lines = [`Chào ${name},`, ""];
  if (reminder > 0) {
    lines.push(
      `Ban tổ chức nhắc lần ${reminder}: anh/chị chưa chọn giờ trao đổi với core team cho đơn đăng ký mentor ${season}.`,
      ""
    );
  } else {
    lines.push(
      `Đơn đăng ký mentor ${season} của anh/chị đã sẵn sàng cho buổi trao đổi 1:1 với core team.`,
      ""
    );
  }
  lines.push(
    "Anh/chị mở đường dẫn riêng dưới đây, xem các khung giờ đang trống (07:00–22:00 hằng ngày, mỗi buổi 60 phút) và chọn giờ phù hợp. Lịch cập nhật liên tục — chỗ trống có thể được người khác giữ trước, nên anh/chị nên chọn sớm:",
    input.bookingUrl,
    "",
    `Đợt trao đổi kéo dài đến hết ngày ${deadline}.`,
    `Cần hỗ trợ, anh/chị liên hệ ban tổ chức qua Zalo ${input.hotlineZalo} hoặc trả lời email này.`,
    "",
    SUPPORT_NOTE_TEXT,
    "",
    "Trân trọng,",
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      reminder > 0
        ? `<p>Ban tổ chức nhắc lần <strong>${reminder}</strong>: anh/chị chưa chọn giờ trao đổi với core team cho đơn đăng ký mentor <strong>${escapeHtml(season)}</strong>.</p>`
        : `<p>Đơn đăng ký mentor <strong>${escapeHtml(season)}</strong> của anh/chị đã sẵn sàng cho buổi trao đổi 1:1 với core team.</p>`,
      "<p>Anh/chị mở đường dẫn riêng dưới đây, xem các khung giờ đang trống (07:00–22:00 hằng ngày, mỗi buổi 60 phút) và chọn giờ phù hợp. Lịch cập nhật liên tục — chỗ trống có thể được người khác giữ trước, nên anh/chị nên chọn sớm.</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.bookingUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Chọn giờ trao đổi</a></p>`,
      `<p>Đợt trao đổi kéo dài đến hết ngày <strong>${escapeHtml(deadline)}</strong>.</p>`,
      `<p>Cần hỗ trợ, anh/chị liên hệ ban tổ chức qua Zalo <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho anh/chị, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.bookingUrl)}</p>`,
      SUPPORT_NOTE_HTML
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư báo một buổi phỏng vấn đã bị huỷ — cùng một hàm dựng cho cả hai người
 * nhận, vì hai lá thư phải kể CÙNG một câu chuyện (ai huỷ, buổi nào); chỉ
 * xưng hô và câu hành-động-tiếp-theo là khác.
 */
export function buildInterviewSlotCancelledEmail(input: {
  audience: "candidate" | "interviewer";
  recipientName: string;
  otherPartyName: string;
  slotLabel: string;
  cancelledByLabel: string;
  /** Link đặt lại — chỉ bản gửi mentor mới có. */
  rebookUrl?: string | null;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.recipientName, "anh/chị");
  const other = safeDisplayName(input.otherPartyName, input.audience === "candidate" ? "người của core team" : "ứng viên");
  // Bản gửi ứng viên nói "trao đổi với core team"; bản gửi người phỏng vấn giữ
  // chữ nội bộ "phỏng vấn" — nói "trao đổi với core team" với chính core team
  // thì thành ra vòng vo.
  const meeting = input.audience === "candidate" ? "trao đổi với core team" : "phỏng vấn";
  const meetingShort = input.audience === "candidate" ? "trao đổi" : "phỏng vấn";
  const slot = safeDisplayName(input.slotLabel, "");
  const by = safeDisplayName(input.cancelledByLabel, "");
  const rebookUrl = input.audience === "candidate" ? (input.rebookUrl ?? null) : null;

  const subject = `[UEH Mentoring] Đã huỷ lịch ${meeting} — ${slot}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Buổi ${meetingShort} ${slot} ${input.audience === "candidate" ? `với ${other}` : `với ứng viên ${other}`} đã được huỷ (${by}).`,
    ""
  ];
  if (rebookUrl) {
    lines.push("Anh/chị chọn lại giờ khác tại đường dẫn riêng của mình:", rebookUrl, "");
  } else if (input.audience === "interviewer") {
    lines.push("Khung giờ này đã mở lại cho ứng viên khác đặt; anh/chị không cần làm gì thêm.", "");
  }
  lines.push(`Cần hỗ trợ, liên hệ ban tổ chức qua Zalo ${input.hotlineZalo} hoặc trả lời email này.`, "");
  if (input.audience === "candidate") lines.push(SUPPORT_NOTE_TEXT, "");
  lines.push(SIGNATURE_TEXT);

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Buổi ${meetingShort} <strong>${escapeHtml(slot)}</strong> ${
        input.audience === "candidate"
          ? `với <strong>${escapeHtml(other)}</strong>`
          : `với ứng viên <strong>${escapeHtml(other)}</strong>`
      } đã được huỷ (${escapeHtml(by)}).</p>`,
      rebookUrl
        ? `<p style="margin:20px 0"><a href="${escapeHtml(rebookUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Chọn lại giờ trao đổi</a></p><p style="color:#4f6b60;font-size:13px">Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(rebookUrl)}</p>`
        : input.audience === "interviewer"
          ? "<p>Khung giờ này đã mở lại cho ứng viên khác đặt; anh/chị không cần làm gì thêm.</p>"
          : "",
      `<p>Cần hỗ trợ, liên hệ ban tổ chức qua Zalo <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      input.audience === "candidate" ? SUPPORT_NOTE_HTML : ""
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

// ── main-only. Giữ hàm này khi merge stack. ──────────────────────────────────
/**
 * Thư báo ứng viên đã qua vòng hồ sơ và được mời vào vòng phỏng vấn.
 *
 * KHÔNG phải `buildInterviewInviteEmail` ở trên: hàm đó đòi giờ, hình thức và
 * địa điểm, tức là thư của một buổi ĐÃ có lịch. Trên main chưa có bảng hay cột
 * nào lưu giờ phỏng vấn — việc hẹn giờ diễn ra ngoài hệ thống — nên tại thời
 * điểm ứng viên chuyển sang `invited_to_interview` thì thứ duy nhất nói được
 * một cách trung thực là: bạn đã qua vòng hồ sơ, ban tổ chức sẽ liên hệ hẹn giờ.
 *
 * Thư cố ý KHÔNG mang đường dẫn nào, giống thư xác nhận đơn: ứng viên không có
 * màn hình nào để tự chọn lịch, nên một cái link chỉ tạo kỳ vọng sai.
 */
export function buildInterviewRoundInviteEmail(input: {
  candidateName: string;
  seasonLabel: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.candidateName, "bạn");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");

  const subject = `[UEH Mentoring] Mời phỏng vấn — ${season}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Đơn đăng ký mentee của bạn đã qua vòng xét hồ sơ ${season}. Ban tổ chức trân trọng mời bạn tham gia vòng phỏng vấn.`,
    "",
    "Các bước tiếp theo:",
    "1. Ban tổ chức sẽ liên hệ với bạn qua email hoặc điện thoại để thống nhất thời gian phỏng vấn",
    "2. Buổi phỏng vấn kéo dài khoảng 20–30 phút, xoay quanh mục tiêu và mong đợi của bạn với chương trình",
    "3. Kết quả sẽ được thông báo sau khi vòng phỏng vấn kết thúc",
    "",
    "Bạn nên chuẩn bị:",
    "- Xem lại những gì đã viết trong đơn đăng ký",
    "- Sẵn sàng nói cụ thể về mục tiêu và khó khăn bạn đang gặp",
    "",
    "Bạn vui lòng theo dõi hộp thư (kể cả thư mục Spam) trong những ngày tới.",
    `Nếu số điện thoại hoặc email của bạn đã thay đổi, hoặc bạn không còn tham gia được, vui lòng trả lời email này để ban tổ chức nắm.`,
    "",
    "Chúc mừng bạn và hẹn gặp sớm.",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Đơn đăng ký mentee của bạn đã qua vòng xét hồ sơ <strong>${escapeHtml(season)}</strong>. Ban tổ chức trân trọng mời bạn tham gia vòng phỏng vấn.</p>`,
      "<p>Các bước tiếp theo:</p>",
      "<ol><li>Ban tổ chức sẽ liên hệ với bạn qua email hoặc điện thoại để thống nhất thời gian phỏng vấn</li><li>Buổi phỏng vấn kéo dài khoảng 20–30 phút, xoay quanh mục tiêu và mong đợi của bạn với chương trình</li><li>Kết quả sẽ được thông báo sau khi vòng phỏng vấn kết thúc</li></ol>",
      "<p>Bạn nên chuẩn bị: xem lại những gì đã viết trong đơn đăng ký, và sẵn sàng nói cụ thể về mục tiêu cũng như khó khăn bạn đang gặp.</p>",
      "<p>Bạn vui lòng theo dõi hộp thư (kể cả thư mục Spam) trong những ngày tới. Nếu số điện thoại hoặc email của bạn đã thay đổi, hoặc bạn không còn tham gia được, vui lòng trả lời email này để ban tổ chức nắm.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Turn the plain text of an approved template into the HTML half of the email.
 *
 * The text was typed by an organiser, so it is escaped first and only then
 * given paragraphs, line breaks and links — the same rule as the public
 * document pages. Only http(s) links are made clickable, and only the ones the
 * template itself contains.
 */
export function textToHtmlEmail(text: string): string {
  const escaped = escapeHtml(String(text ?? "").replace(/\r\n/g, "\n").trim());
  if (!escaped) return "";

  const linked = escaped.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
    // Trailing punctuation belongs to the sentence, not to the address.
    const trimmed = url.replace(/[.,;:)\]]+$/, "");
    const tail = url.slice(trimmed.length);
    return `<a href="${trimmed}" style="color:#16834c">${trimmed}</a>${tail}`;
  });

  const paragraphs = linked
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${block.replace(/\n/g, "<br />")}</p>`);

  return wrapHtml(paragraphs.join(""));
}

/**
 * The twice-monthly nudge to collect what the group has posted.
 *
 * Internal mail, to the organisers, written here rather than in the approval
 * queue: a reminder that only works after somebody approves a template is a
 * reminder that will not go out the first time it matters.
 */
export function buildRecapPeriodReminderEmail(input: {
  recipientName: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  importUrl: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.recipientName);
  const period = safeDisplayName(input.periodLabel, "kỳ này");
  const range = `${input.periodStart} → ${input.periodEnd}`;

  const subject = `[VAM OS] Đến kỳ thu recap từ group Facebook (${period})`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Hôm nay là mốc thu recap ${period} (${range}).`,
    "",
    "Các bước:",
    "1. Mở group Facebook của chương trình, chọn xem bài theo thứ tự mới nhất.",
    "2. Bấm biểu tượng VAM Recap Collector trên thanh Chrome, chọn kỳ, bấm “Quét bài trong kỳ”.",
    "3. Bấm “Gửi vào VAM OS”, rồi vào màn hình dưới đây để duyệt:",
    input.importUrl,
    "",
    "Quét trùng ngày không sao cả: bài nào đã thu rồi thì hệ thống tự bỏ qua,",
    "nên nếu lỡ kỳ trước thì cứ quét rộng ra để lấy lại phần đã sót.",
    "",
    "Trân trọng,",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Hôm nay là mốc thu recap <strong>${escapeHtml(period)}</strong> (${escapeHtml(range)}).</p>`,
      "<ol>",
      "<li>Mở group Facebook của chương trình, chọn xem bài theo thứ tự mới nhất.</li>",
      "<li>Bấm biểu tượng <strong>VAM Recap Collector</strong> trên thanh Chrome, chọn kỳ, bấm “Quét bài trong kỳ”.</li>",
      "<li>Bấm “Gửi vào VAM OS”, rồi duyệt các bài đã thu.</li>",
      "</ol>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.importUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở màn hình duyệt recap</a></p>`,
      "<p>Quét trùng ngày không sao cả: bài nào đã thu rồi thì hệ thống tự bỏ qua, nên nếu lỡ kỳ trước thì cứ quét rộng ra để lấy lại phần đã sót.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/** Subject of the account letter; separate so a failed send can still be logged under it. */
export function participantInviteSubject(linkType: "invite" | "recovery"): string {
  return linkType === "recovery"
    ? "[UEH Mentoring] Đường dẫn đặt mật khẩu VAM OS"
    : "[UEH Mentoring] Tài khoản VAM OS của anh/chị đã sẵn sàng";
}

/**
 * The letter that gives a mentor or a mentee an account — or, with
 * `linkType: "recovery"`, a fresh password link for an account they already
 * hold.
 *
 * It promises only what /ct shows today: the programmes and seasons the person
 * belongs to, and the events they registered for. An earlier draft promised a
 * matched pair, a code of conduct and a handbook, none of which the screen has —
 * the first thing a mentor would notice after signing in.
 *
 * The login address is spelled out as a second step because the link only sets
 * a password. It does not sign anyone in.
 */
export function buildParticipantInviteEmail(input: {
  recipientName: string;
  linkUrl: string;
  linkType: "invite" | "recovery";
  loginUrl: string;
  loginEmail: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.recipientName);
  const loginEmail = normalizeEmailAddress(input.loginEmail) ?? safeDisplayName(input.loginEmail, "");
  const subject = participantInviteSubject(input.linkType);

  const intro =
    input.linkType === "recovery"
      ? "Đây là đường dẫn mới để đặt mật khẩu cho tài khoản VAM OS của anh/chị. Đường dẫn trong các thư trước (nếu có) không còn dùng được."
      : "UEH Mentoring đã mở cho anh/chị một tài khoản trên VAM OS. Sau khi đăng nhập, anh/chị xem được các chương trình và mùa mình đang tham gia hoặc đã hoàn thành, cùng các sự kiện đã đăng ký.";
  const expiry =
    "Đường dẫn chỉ dùng được một lần và có hạn sử dụng. Nếu đã hết hạn, vui lòng liên hệ ban tổ chức để nhận đường dẫn mới.";

  const lines = [
    `Kính gửi ${name},`,
    "",
    intro,
    "",
    "Bước 1 — Bấm vào đường dẫn dưới đây để đặt mật khẩu:",
    input.linkUrl,
    "",
    `Bước 2 — Đăng nhập tại ${input.loginUrl} bằng email ${loginEmail} và mật khẩu vừa đặt.`,
    "",
    expiry,
    "",
    "Trân trọng,",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      "<p><strong>Bước 1</strong> — Bấm nút dưới đây để đặt mật khẩu:</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.linkUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Đặt mật khẩu</a></p>`,
      `<p><strong>Bước 2</strong> — Đăng nhập tại <a href="${escapeHtml(input.loginUrl)}">${escapeHtml(input.loginUrl)}</a> bằng email <strong>${escapeHtml(loginEmail)}</strong> và mật khẩu vừa đặt.</p>`,
      `<p>${escapeHtml(expiry)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Ask a mentor whether they can take a cross-mentoring session.
 *
 * Carries the field and the topic and nothing about who asked. A mentee wanting
 * to talk about their career is theirs to disclose in the room, not ours to put
 * in a letter to twenty mentors.
 */
export function buildCrossInviteEmail(input: {
  mentorName: string;
  fieldLabel: string;
  topic?: string | null;
  seasonLabel: string;
  respondUrl: string;
  deadlineLabel?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName);
  const field = safeDisplayName(input.fieldLabel, "một lĩnh vực");
  const season = safeDisplayName(input.seasonLabel, "mùa này");
  const topic = input.topic ? safeDisplayName(input.topic, "") : "";
  const deadline = input.deadlineLabel ? safeDisplayName(input.deadlineLabel) : null;

  const subject = `[UEH Mentoring] Mời anh/chị nhận một buổi cross-mentoring — ${field}`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Có một bạn mentee ${season} mong được nghe chia sẻ về ${field}.`,
    ""
  ];
  if (topic) lines.push(`Bạn ấy quan tâm tới: ${topic}`, "");
  lines.push(
    "Nếu anh/chị nhận lời, vui lòng bấm vào đường dẫn dưới đây. Ở đó anh/chị có thể",
    "điền vài khung giờ rảnh — không bắt buộc, nhưng có thì ban tổ chức xếp lịch dễ hơn:",
    input.respondUrl,
    ""
  );
  if (deadline) lines.push(`Ban tổ chức mong nhận phản hồi trước ${deadline}.`, "");
  lines.push(
    "Có thể nhiều mentor cùng nhận lời cho buổi này, nên ban tổ chức sẽ chọn một",
    "người và báo lại anh/chị sau. Nhận lời mà chưa được xếp lần này thì lần sau",
    "anh/chị vẫn nằm trong danh sách mời.",
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Có một bạn mentee ${escapeHtml(season)} mong được nghe chia sẻ về <strong>${escapeHtml(field)}</strong>.</p>`,
      topic ? `<p>Bạn ấy quan tâm tới: ${escapeHtml(topic)}</p>` : "",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.respondUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Trả lời lời mời</a></p>`,
      "<p>Ở đó anh/chị có thể điền vài khung giờ rảnh — không bắt buộc, nhưng có thì ban tổ chức xếp lịch dễ hơn.</p>",
      deadline ? `<p>Ban tổ chức mong nhận phản hồi trước <strong>${escapeHtml(deadline)}</strong>.</p>` : "",
      "<p>Có thể nhiều mentor cùng nhận lời cho buổi này, nên ban tổ chức sẽ chọn một người và báo lại anh/chị sau. Nhận lời mà chưa được xếp lần này thì lần sau anh/chị vẫn nằm trong danh sách mời.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/** Tell a mentor the session is theirs. */
export function buildCrossSelectedEmail(input: {
  mentorName: string;
  fieldLabel: string;
  seasonLabel: string;
  timeLabel?: string | null;
  location?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName);
  const field = safeDisplayName(input.fieldLabel, "một lĩnh vực");
  const time = input.timeLabel ? safeDisplayName(input.timeLabel) : null;
  const place = input.location ? safeDisplayName(input.location, "") : null;

  const subject = `[UEH Mentoring] Anh/chị nhận buổi cross-mentoring — ${field}`;

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Cảm ơn anh/chị đã nhận lời. Ban tổ chức xin mời anh/chị phụ trách buổi cross-mentoring về ${field}.`,
    ""
  ];
  if (time) lines.push(`Thời gian dự kiến: ${time}`);
  if (place) lines.push(`Địa điểm: ${place}`);
  if (time || place) lines.push("");
  if (!time && !place) {
    lines.push("Thời gian và địa điểm ban tổ chức sẽ báo lại anh/chị trong ít ngày tới.", "");
  }
  lines.push(
    "Ban tổ chức sẽ mở đăng ký cho các bạn mentee và gửi anh/chị danh sách trước buổi gặp.",
    "",
    "Trân trọng cảm ơn anh/chị.",
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Cảm ơn anh/chị đã nhận lời. Ban tổ chức xin mời anh/chị phụ trách buổi cross-mentoring về <strong>${escapeHtml(field)}</strong>.</p>`,
      time ? `<p>Thời gian dự kiến: <strong>${escapeHtml(time)}</strong></p>` : "",
      place ? `<p>Địa điểm: <strong>${escapeHtml(place)}</strong></p>` : "",
      !time && !place
        ? "<p>Thời gian và địa điểm ban tổ chức sẽ báo lại anh/chị trong ít ngày tới.</p>"
        : "",
      "<p>Ban tổ chức sẽ mở đăng ký cho các bạn mentee và gửi anh/chị danh sách trước buổi gặp.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Tell a mentor the session went to somebody else.
 *
 * The hardest of the four to write, and the one most worth writing carefully: a
 * mentor who volunteered and was passed over has done nothing wrong, and the
 * letter should not read as though they had. It also says plainly that they
 * stay on the list, because the alternative reading — "we are done asking you"
 * — is the one that loses a mentor.
 */
export function buildCrossNotSelectedEmail(input: {
  mentorName: string;
  fieldLabel: string;
  seasonLabel: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName);
  const field = safeDisplayName(input.fieldLabel, "lĩnh vực này");

  const subject = "[UEH Mentoring] Buổi cross-mentoring lần này đã có người phụ trách";

  const lines = [
    `Kính gửi ${name},`,
    "",
    `Cảm ơn anh/chị đã nhận lời cho buổi cross-mentoring về ${field}.`,
    "",
    "Lần này ban tổ chức đã xếp được một mentor khác, chủ yếu vì lý do lịch và",
    "để chia đều cơ hội giữa các anh/chị mentor — không phải vì hồ sơ hay chuyên môn.",
    "",
    "Anh/chị vẫn nằm trong danh sách mời cho những buổi tiếp theo cùng lĩnh vực.",
    "",
    "Trân trọng cảm ơn anh/chị đã sẵn lòng.",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Kính gửi <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Cảm ơn anh/chị đã nhận lời cho buổi cross-mentoring về <strong>${escapeHtml(field)}</strong>.</p>`,
      "<p>Lần này ban tổ chức đã xếp được một mentor khác, chủ yếu vì lý do lịch và để chia đều cơ hội giữa các anh/chị mentor — không phải vì hồ sơ hay chuyên môn.</p>",
      "<p>Anh/chị vẫn nằm trong danh sách mời cho những buổi tiếp theo cùng lĩnh vực.</p>",
      "<p>Trân trọng cảm ơn anh/chị đã sẵn lòng.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Tell the mentee their wish became a session.
 *
 * Without this letter a mentee submits a request and hears nothing until an
 * event appears out of nowhere.
 */
export function buildCrossScheduledEmail(input: {
  menteeName: string;
  fieldLabel: string;
  timeLabel?: string | null;
  location?: string | null;
  registerUrl?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.menteeName, "bạn");
  const field = safeDisplayName(input.fieldLabel, "lĩnh vực bạn đề xuất");
  const time = input.timeLabel ? safeDisplayName(input.timeLabel) : null;
  const place = input.location ? safeDisplayName(input.location, "") : null;

  const subject = `[UEH Mentoring] Buổi cross-mentoring bạn đề xuất đã có lịch — ${field}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Đề xuất cross-mentoring của bạn về ${field} đã được ban tổ chức xếp lịch.`,
    ""
  ];
  if (time) lines.push(`Thời gian: ${time}`);
  if (place) lines.push(`Địa điểm: ${place}`);
  if (time || place) lines.push("");
  if (input.registerUrl) {
    lines.push("Bạn đăng ký tham dự tại đây:", input.registerUrl, "");
  }
  lines.push(
    "Buổi này mở cho các bạn mentee khác cùng tham dự, nên nhớ đăng ký sớm nhé.",
    "",
    "Hẹn gặp bạn,",
    "",
    SIGNATURE_TEXT
  );

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Đề xuất cross-mentoring của bạn về <strong>${escapeHtml(field)}</strong> đã được ban tổ chức xếp lịch.</p>`,
      time ? `<p>Thời gian: <strong>${escapeHtml(time)}</strong></p>` : "",
      place ? `<p>Địa điểm: <strong>${escapeHtml(place)}</strong></p>` : "",
      input.registerUrl
        ? `<p style="margin:20px 0"><a href="${escapeHtml(input.registerUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Đăng ký tham dự</a></p>`
        : "",
      "<p>Buổi này mở cho các bạn mentee khác cùng tham dự, nên nhớ đăng ký sớm nhé.</p>"
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư xác nhận đăng ký sự kiện, mang theo vé cá nhân.
 *
 * ---------------------------------------------------------------------------
 * VÌ SAO ĐƯỜNG DẪN VÉ CHỨ KHÔNG PHẢI ẢNH QR ĐÍNH KÈM
 * ---------------------------------------------------------------------------
 * Ảnh nhúng trong thư bị nhiều hộp thư chặn cho tới khi người đọc bấm "hiện
 * ảnh", và một tấm vé không hiện ra là một người đứng ở cửa không có gì để
 * giơ. Đường dẫn thì luôn bấm được, mở ra trang vé với mã QR to bằng cả màn
 * hình, và mã đó vẫn còn nguyên ở đó nếu họ mở lại vào sáng hôm sự kiện.
 *
 * Mã dạng chữ được in ngay trong thư bên cạnh đường dẫn: khi mạng ở hội trường
 * không vào được, người ta vẫn đọc được mười ký tự cho người quét gõ tay.
 */
export function buildEventRegistrationConfirmationEmail(input: {
  recipientName: string;
  eventName: string;
  whenLabel: string;
  placeLabel?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  /**
   * Đường dẫn vé. Null khi sự kiện KHÔNG dùng mã QR check-in: thư khi đó không
   * mang phần vé nào, mà nói rõ ban tổ chức điểm danh theo danh sách.
   */
  ticketUrl?: string | null;
  ticketCode?: string | null;
  /** Mã 4 ký tự gõ tay khi máy quét chịu thua. Null khi không cấp được. */
  shortCode?: string | null;
  /** Ảnh QR đính kèm, để người nhận LƯU được vào máy. */
  qrPngBase64?: string | null;
  pendingApproval?: boolean;
}): EmailMessage {
  const name = safeDisplayName(input.recipientName);
  const eventName = String(input.eventName ?? "").trim() || "sự kiện";
  const pending = Boolean(input.pendingApproval);
  const ticketUrl = String(input.ticketUrl ?? "").trim();
  const hasTicket = ticketUrl !== "";
  const noQrNote =
    "Sự kiện này không dùng mã QR check-in. Bạn không cần mang theo mã nào — ban tổ chức sẽ điểm danh theo danh sách đăng ký.";

  // "Vé tham dự" chỉ khi thật có vé. Tiêu đề hứa một tấm vé mà thân thư không có
  // là người nhận lục cả hộp thư đi tìm một thứ không tồn tại.
  const subject = pending
    ? `Đã nhận đăng ký ${eventName}`
    : hasTicket
      ? `Vé tham dự ${eventName}`
      : `Xác nhận đăng ký ${eventName}`;

  const lines = [
    `Chào ${name},`,
    "",
    pending
      ? `Ban tổ chức đã nhận đăng ký của bạn cho ${eventName}. Ban tổ chức sẽ xét duyệt và báo lại.`
      : `Bạn đã đăng ký thành công ${eventName}.`,
    "",
    `Thời gian: ${input.whenLabel}`
  ];

  if (input.placeLabel) lines.push(`Địa điểm: ${input.placeLabel}`);
  if (input.mapUrl) lines.push(`Xem trên bản đồ: ${input.mapUrl}`);
  if (input.joinUrl) lines.push(`Đường dẫn tham gia: ${input.joinUrl}`);

  if (hasTicket) {
    lines.push(
      "",
      "MÃ QR THAM DỰ",
      "Ảnh mã QR được đính kèm thư này. Vui lòng LƯU ẢNH VÀO MÁY ngay bây giờ và mở ra cho ban tổ chức quét khi tới sự kiện — như vậy bạn không cần mạng ở hội trường.",
      "",
      `Vé của bạn (mở được trên trình duyệt): ${ticketUrl}`
    );

    if (input.shortCode) {
      lines.push(
        "",
        `MÃ DỰ PHÒNG: ${input.shortCode}`,
        "Nếu máy quét không đọc được mã QR — màn hình vỡ, thiếu sáng, hết pin — chỉ cần đọc 4 ký tự này cho ban tổ chức là check-in được."
      );
    }
  } else {
    lines.push("", "ĐIỂM DANH", noQrNote);
  }

  const ticketHtml = hasTicket
    ? [
        `<p style="margin:20px 0 8px"><strong>Mã QR tham dự</strong></p>`,
        `<p style="margin:0 0 16px">Ảnh mã QR được <strong>đính kèm thư này</strong>. Vui lòng <strong>lưu ảnh vào máy</strong> ngay bây giờ và mở ra cho ban tổ chức quét khi tới sự kiện — như vậy bạn không cần mạng ở hội trường.</p>`,
        input.shortCode
          ? `<p style="margin:0 0 16px;padding:12px 16px;background:#fbf4ea;border-radius:6px">Mã dự phòng: <strong style="font-family:monospace;font-size:20px;letter-spacing:4px">${escapeHtml(input.shortCode)}</strong><br /><span style="color:#4f6b60;font-size:13px">Nếu máy quét không đọc được mã QR, chỉ cần đọc 4 ký tự này cho ban tổ chức.</span></p>`
          : "",
        `<p style="margin:16px 0"><a href="${escapeHtml(ticketUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở vé trên trình duyệt</a></p>`
      ]
    : [
        `<p style="margin:20px 0 8px"><strong>Điểm danh</strong></p>`,
        `<p style="margin:0 0 16px">${escapeHtml(noQrNote)}</p>`
      ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      pending
        ? `<p>Ban tổ chức đã nhận đăng ký của bạn cho <strong>${escapeHtml(eventName)}</strong>. Ban tổ chức sẽ xét duyệt và báo lại.</p>`
        : `<p>Bạn đã đăng ký thành công <strong>${escapeHtml(eventName)}</strong>.</p>`,
      `<p><strong>Thời gian:</strong> ${escapeHtml(input.whenLabel)}</p>`,
      input.placeLabel ? `<p><strong>Địa điểm:</strong> ${escapeHtml(input.placeLabel)}</p>` : "",
      input.mapUrl
        ? `<p><a href="${escapeHtml(input.mapUrl)}" style="color:#16834c">Xem trên bản đồ</a></p>`
        : "",
      input.joinUrl
        ? `<p><a href="${escapeHtml(input.joinUrl)}" style="color:#16834c">Đường dẫn tham gia trực tuyến</a></p>`
        : ""
    ]
      .concat(ticketHtml)
      .join("")
  );

  return {
    to: "",
    subject,
    text: lines.join("\n"),
    html,
    // Đính ảnh chứ không nhúng vào thân thư: nhiều hộp thư chặn ảnh cho tới khi
    // người đọc bấm "hiện ảnh", và ảnh nhúng thì không lưu riêng ra được. Người
    // nhận cần LƯU được tấm vé vào máy để mở ở cửa mà không cần mạng.
    //
    // Không có vé thì không đính gì, kể cả khi nơi gọi lỡ truyền ảnh vào: một ảnh
    // QR trong thư của sự kiện không dùng QR là một tấm vé không ai quét.
    attachments:
      hasTicket && input.qrPngBase64
        ? [
            {
              filename: `ve-${String(input.ticketCode ?? "").trim() || "tham-du"}.png`,
              contentBase64: input.qrPngBase64
            }
          ]
        : undefined
  };
}


/**
 * Thư báo một buổi đã đổi giờ.
 *
 * ---------------------------------------------------------------------------
 * BA ĐIỀU THƯ NÀY PHẢI NÓI, THEO ĐÚNG THỨ TỰ NGƯỜI ĐỌC CẦN
 * ---------------------------------------------------------------------------
 * 1. Giờ MỚI, ngay dòng đầu. Người mở thư trên điện thoại giữa giờ làm chỉ đọc
 *    hai dòng đầu rồi cất máy — nếu giờ mới nằm ở đoạn ba thì coi như không nói.
 * 2. Giờ CŨ, để họ đối chiếu với thứ đang ghi trong lịch của mình. Không có nó,
 *    người ta không biết mình có cần sửa lịch hay không.
 * 3. Vé cũ vẫn dùng được. Đây là câu hỏi đầu tiên họ sẽ nghĩ tới, và nếu thư
 *    không trả lời thì ban tổ chức sẽ phải trả lời từng người một.
 *
 * Không đính kèm lại mã QR: mã không đổi, và gửi lại một ảnh khác cho cùng một
 * tấm vé là cách chắc chắn để tới hôm sự kiện có người mở nhầm ảnh cũ.
 */
export function buildEventScheduleChangeEmail(input: {
  recipientName: string;
  eventName: string;
  /** Khung giờ mới, đã định dạng sẵn theo giờ Việt Nam. */
  whenLabel: string;
  /** Khung giờ cũ. Bỏ trống thì thư chỉ nói giờ mới. */
  previousWhenLabel?: string | null;
  placeLabel?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  ticketUrl?: string | null;
  shortCode?: string | null;
}): EmailMessage {
  const name = safeDisplayName(input.recipientName);
  const eventName = String(input.eventName ?? "").trim() || "sự kiện";
  const previous = String(input.previousWhenLabel ?? "").trim();
  const ticketUrl = String(input.ticketUrl ?? "").trim();
  const shortCode = String(input.shortCode ?? "").trim();
  // Chỉ nói về vé khi người này THẬT có vé. Sự kiện không dùng QR thì câu "mã QR
  // đã gửi trước đây không đổi" nói về một thứ họ chưa từng nhận, và họ sẽ đi
  // lục hộp thư tìm nó.
  const hasTicket = ticketUrl !== "" || shortCode !== "";

  const subject = `Đổi lịch: ${eventName} — ${input.whenLabel}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Ban tổ chức xin báo: buổi ${eventName} mà bạn đã đăng ký ĐÃ ĐỔI THỜI GIAN.`,
    "",
    `THỜI GIAN MỚI: ${input.whenLabel}`
  ];

  if (previous) lines.push(`Thời gian cũ: ${previous}`);
  if (input.placeLabel) lines.push(`Địa điểm: ${input.placeLabel} (không đổi)`);
  if (input.mapUrl) lines.push(`Xem trên bản đồ: ${input.mapUrl}`);
  if (input.joinUrl) lines.push(`Đường dẫn tham gia: ${input.joinUrl}`);

  if (hasTicket) {
    lines.push(
      "",
      "VÉ CỦA BẠN VẪN DÙNG ĐƯỢC",
      "Mã QR đã gửi trước đây không đổi. Bạn không cần đăng ký lại — chỉ cần mở đúng ảnh QR đó ra cho ban tổ chức quét vào giờ mới."
    );
    if (shortCode) lines.push(`Mã dự phòng của bạn vẫn là: ${shortCode}`);
    if (ticketUrl) lines.push("", `Mở lại vé: ${ticketUrl}`);
  } else {
    lines.push(
      "",
      "ĐĂNG KÝ CỦA BẠN VẪN GIỮ NGUYÊN",
      "Bạn không cần đăng ký lại. Ban tổ chức sẽ điểm danh theo danh sách đăng ký vào giờ mới."
    );
  }

  lines.push(
    "",
    "Nếu giờ mới không phù hợp với bạn, vui lòng phản hồi lại thư này để ban tổ chức sắp xếp."
  );

  const ticketHtml = hasTicket
    ? [
        `<p style="margin:20px 0 8px"><strong>Vé của bạn vẫn dùng được</strong></p>`,
        `<p style="margin:0 0 12px">Mã QR đã gửi trước đây <strong>không đổi</strong>. Bạn không cần đăng ký lại — chỉ cần mở đúng ảnh QR đó ra cho ban tổ chức quét vào giờ mới.${
          shortCode
            ? ` Mã dự phòng của bạn vẫn là <strong style="font-family:monospace;letter-spacing:3px">${escapeHtml(shortCode)}</strong>.`
            : ""
        }</p>`,
        ticketUrl
          ? `<p style="margin:16px 0"><a href="${escapeHtml(ticketUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở lại vé</a></p>`
          : ""
      ]
    : [
        `<p style="margin:20px 0 8px"><strong>Đăng ký của bạn vẫn giữ nguyên</strong></p>`,
        `<p style="margin:0 0 12px">Bạn không cần đăng ký lại. Ban tổ chức sẽ điểm danh theo danh sách đăng ký vào giờ mới.</p>`
      ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Ban tổ chức xin báo: buổi <strong>${escapeHtml(eventName)}</strong> mà bạn đã đăng ký <strong>đã đổi thời gian</strong>.</p>`,
      `<p style="margin:16px 0;padding:14px 18px;background:#e8f6ee;border-left:4px solid #16834c;border-radius:6px"><span style="color:#4f6b60;font-size:13px;text-transform:uppercase;letter-spacing:1px">Thời gian mới</span><br /><strong style="font-size:18px">${escapeHtml(input.whenLabel)}</strong></p>`,
      previous
        ? `<p style="color:#6b7c74">Thời gian cũ: <s>${escapeHtml(previous)}</s></p>`
        : "",
      input.placeLabel
        ? `<p><strong>Địa điểm:</strong> ${escapeHtml(input.placeLabel)} <span style="color:#6b7c74">(không đổi)</span></p>`
        : "",
      input.mapUrl
        ? `<p><a href="${escapeHtml(input.mapUrl)}" style="color:#16834c">Xem trên bản đồ</a></p>`
        : "",
      input.joinUrl
        ? `<p><a href="${escapeHtml(input.joinUrl)}" style="color:#16834c">Đường dẫn tham gia trực tuyến</a></p>`
        : ""
    ]
      .concat(ticketHtml)
      .concat([
        `<p style="color:#6b7c74;font-size:13px">Nếu giờ mới không phù hợp với bạn, vui lòng phản hồi lại thư này để ban tổ chức sắp xếp.</p>`
      ])
      .join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư nhắc lịch một buổi sự kiện, do ban tổ chức bấm "Gửi remind".
 *
 * ---------------------------------------------------------------------------
 * THƯ NÀY TỰ ĐỦ, VÌ NÓ LÀ LÁ NGƯỜI TA MỞ VÀO SÁNG HÔM SỰ KIỆN
 * ---------------------------------------------------------------------------
 * Người nhận có thể đang giữ một thư xác nhận từ hai tuần trước — trước khi đổi
 * phòng, trước khi có link họp. Nên lá này mang lại đủ: giờ, nơi, bản đồ, link
 * họp, và tấm vé. Mọi giá trị do nơi gọi đọc từ database ngay lúc gửi, không lấy
 * từ lúc bấm nút.
 *
 * Đính kèm lại ảnh QR, khác với thư đổi lịch: ảnh dựng từ đúng đường dẫn vé cũ
 * nên giống hệt ảnh đã gửi, và người lỡ xoá lá thư đầu cần một bản để lưu vào
 * máy trước khi tới cửa.
 */
export function buildEventReminderEmail(input: {
  recipientName: string;
  eventName: string;
  /** Khung giờ, đã định dạng sẵn theo giờ Việt Nam. */
  whenLabel: string;
  placeLabel?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  /** Mô tả ban tổ chức viết cho sự kiện. Văn bản thuần, được escape. */
  description?: string | null;
  /** Sự kiện có dùng mã QR check-in không. */
  qrCheckin: boolean;
  ticketUrl?: string | null;
  ticketCode?: string | null;
  shortCode?: string | null;
  qrPngBase64?: string | null;
  pendingApproval?: boolean;
}): EmailMessage {
  const name = safeDisplayName(input.recipientName);
  const eventName = String(input.eventName ?? "").trim() || "sự kiện";
  const ticketUrl = String(input.ticketUrl ?? "").trim();
  const shortCode = String(input.shortCode ?? "").trim();
  const hasTicket = ticketUrl !== "";
  const pending = Boolean(input.pendingApproval);
  const rawDescription = String(input.description ?? "").trim();
  const description = rawDescription.length > 1500 ? `${rawDescription.slice(0, 1497)}...` : rawDescription;

  // Ba cách nói về điểm danh, và mỗi người chỉ nhận đúng một cách. Sự kiện dùng QR
  // mà người này chưa có vé thì KHÔNG được nói "sự kiện không dùng mã QR" — đó là
  // câu sai, và họ sẽ đứng ở cửa cãi với người quét.
  const noQrNote =
    "Sự kiện này không dùng mã QR check-in. Bạn không cần mang theo mã nào — ban tổ chức sẽ điểm danh theo danh sách đăng ký.";
  const missingTicketNote =
    "Tại quầy check-in, vui lòng báo họ tên và email bạn đã dùng để đăng ký — ban tổ chức sẽ điểm danh theo danh sách.";

  const subject = `Nhắc lịch: ${eventName} — ${input.whenLabel}`;

  const intro = `Ban tổ chức nhắc bạn lịch tham dự ${eventName}. Thông tin dưới đây là thông tin mới nhất tính tới lúc gửi thư này.`;
  const pendingNote = "Đăng ký của bạn đang chờ ban tổ chức xác nhận.";

  const lines = [`Chào ${name},`, "", intro];
  if (pending) lines.push("", pendingNote);
  lines.push("", `THỜI GIAN: ${input.whenLabel}`);
  if (input.placeLabel) lines.push(`Địa điểm: ${input.placeLabel}`);
  if (input.mapUrl) lines.push(`Xem trên bản đồ: ${input.mapUrl}`);
  if (input.joinUrl) lines.push(`Đường dẫn tham gia: ${input.joinUrl}`);
  if (description) lines.push("", "NỘI DUNG", description);

  if (hasTicket) {
    lines.push(
      "",
      "VÉ THAM DỰ",
      "Ảnh mã QR của bạn được đính kèm thư này. Vui lòng lưu ảnh vào máy và mở ra cho ban tổ chức quét khi tới sự kiện.",
      "",
      `Vé của bạn (mở được trên trình duyệt): ${ticketUrl}`
    );
    if (shortCode) {
      lines.push("", `MÃ DỰ PHÒNG: ${shortCode}`, "Nếu máy quét không đọc được mã QR, chỉ cần đọc 4 ký tự này cho ban tổ chức.");
    }
  } else {
    lines.push("", "ĐIỂM DANH", input.qrCheckin ? missingTicketNote : noQrNote);
  }

  lines.push("", "Nếu bạn không thể tham dự, vui lòng phản hồi thư này để ban tổ chức sắp xếp chỗ cho người khác.", "", SIGNATURE_TEXT);

  const ticketHtml = hasTicket
    ? [
        `<p style="margin:20px 0 8px"><strong>Vé tham dự</strong></p>`,
        `<p style="margin:0 0 16px">Ảnh mã QR của bạn được <strong>đính kèm thư này</strong>. Vui lòng <strong>lưu ảnh vào máy</strong> và mở ra cho ban tổ chức quét khi tới sự kiện.</p>`,
        shortCode
          ? `<p style="margin:0 0 16px;padding:12px 16px;background:#fbf4ea;border-radius:6px">Mã dự phòng: <strong style="font-family:monospace;font-size:20px;letter-spacing:4px">${escapeHtml(shortCode)}</strong><br /><span style="color:#4f6b60;font-size:13px">Nếu máy quét không đọc được mã QR, chỉ cần đọc 4 ký tự này cho ban tổ chức.</span></p>`
          : "",
        `<p style="margin:16px 0"><a href="${escapeHtml(ticketUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở vé trên trình duyệt</a></p>`
      ]
    : [
        `<p style="margin:20px 0 8px"><strong>Điểm danh</strong></p>`,
        `<p style="margin:0 0 16px">${escapeHtml(input.qrCheckin ? missingTicketNote : noQrNote)}</p>`
      ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Ban tổ chức nhắc bạn lịch tham dự <strong>${escapeHtml(eventName)}</strong>. Thông tin dưới đây là thông tin mới nhất tính tới lúc gửi thư này.</p>`,
      pending ? `<p style="color:#8a5a00">${escapeHtml(pendingNote)}</p>` : "",
      `<p style="margin:16px 0;padding:14px 18px;background:#e8f6ee;border-left:4px solid #16834c;border-radius:6px"><span style="color:#4f6b60;font-size:13px;text-transform:uppercase;letter-spacing:1px">Thời gian</span><br /><strong style="font-size:18px">${escapeHtml(input.whenLabel)}</strong></p>`,
      input.placeLabel ? `<p><strong>Địa điểm:</strong> ${escapeHtml(input.placeLabel)}</p>` : "",
      input.mapUrl ? `<p><a href="${escapeHtml(input.mapUrl)}" style="color:#16834c">Xem trên bản đồ</a></p>` : "",
      input.joinUrl
        ? `<p><a href="${escapeHtml(input.joinUrl)}" style="color:#16834c">Đường dẫn tham gia trực tuyến</a></p>`
        : "",
      description
        ? `<p style="margin:20px 0 8px"><strong>Nội dung</strong></p><p style="margin:0 0 16px">${escapeHtml(description).replace(/\r?\n/g, "<br />")}</p>`
        : ""
    ]
      .concat(ticketHtml)
      .concat([
        `<p style="color:#6b7c74;font-size:13px">Nếu bạn không thể tham dự, vui lòng phản hồi thư này để ban tổ chức sắp xếp chỗ cho người khác.</p>`
      ])
      .join("")
  );

  return {
    to: "",
    subject,
    text: lines.join("\n"),
    html,
    attachments:
      hasTicket && input.qrPngBase64
        ? [
            {
              filename: `ve-${String(input.ticketCode ?? "").trim() || "tham-du"}.png`,
              contentBase64: input.qrPngBase64
            }
          ]
        : undefined
  };
}

/**
 * Thư khảo sát sau sự kiện.
 *
 * Gửi vào cuối buổi, cho người đã check in. Điều lá thư này phải nói rõ — và là
 * lý do nó không dùng lại khuôn thư nhắc lịch — là NỘP PHIẾU CHÍNH LÀ CHECK OUT:
 * người đọc lướt rồi để đó vì tưởng "khảo sát thì tuỳ" sẽ mất phần điểm rèn
 * luyện mà chính buổi này được lập ra để đề xuất.
 *
 * Hai câu hỏi hiện ngay trong thư, không giấu sau đường dẫn: người đọc trên điện
 * thoại giữa hội trường cần biết mình sắp trả lời gì trước khi bấm.
 */
export function buildEventSurveyEmail(input: {
  recipientName: string;
  eventName: string;
  /** Câu hỏi 1, dựng theo tên buổi ở lib/event-survey-core.ts. */
  impressionQuestion: string;
  /** Câu hỏi 2. */
  question: string;
  /** Câu nói rõ phiếu dùng để đề xuất điểm rèn luyện. */
  trackingNotice: string;
  surveyUrl: string;
  /** Hạn điền, đã định dạng sẵn theo giờ Việt Nam. Không có thì không nhắc hạn. */
  deadlineLabel?: string | null;
}): EmailMessage {
  const name = safeDisplayName(input.recipientName);
  const eventName = String(input.eventName ?? "").trim() || "sự kiện";
  const url = String(input.surveyUrl ?? "").trim();
  const deadline = String(input.deadlineLabel ?? "").trim();

  const subject = `Khảo sát cuối buổi ${eventName} — cũng là bước check out của bạn`;

  const checkoutNote =
    "Bấm gửi phiếu này ĐƯỢC TÍNH LÀ THAO TÁC CHECK OUT của bạn cho buổi hôm nay. Ban tổ chức đối chiếu với lượt check in đầu buổi để ghi nhận bạn tham dự đầy đủ.";

  const lines = [
    `Chào ${name},`,
    "",
    `Cảm ơn bạn đã tham dự ${eventName}. Ban tổ chức xin bạn hai phút cho hai câu hỏi ngắn.`,
    "",
    checkoutNote,
    "",
    "HAI CÂU HỎI",
    `1. ${input.impressionQuestion}`,
    `2. ${input.question}`,
    "",
    `Điền phiếu tại: ${url}`
  ];
  if (deadline) lines.push("", `Vui lòng gửi trước ${deadline}.`);
  lines.push("", String(input.trackingNotice ?? "").trim(), "", SIGNATURE_TEXT);

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Cảm ơn bạn đã tham dự <strong>${escapeHtml(eventName)}</strong>. Ban tổ chức xin bạn hai phút cho hai câu hỏi ngắn.</p>`,
      `<p style="margin:16px 0;padding:14px 18px;background:#e8f6ee;border-left:4px solid #16834c;border-radius:6px">${escapeHtml(checkoutNote)}</p>`,
      `<p style="margin:20px 0 8px"><strong>Hai câu hỏi</strong></p>`,
      `<ol style="margin:0 0 16px;padding-left:20px"><li>${escapeHtml(input.impressionQuestion)}</li><li>${escapeHtml(input.question)}</li></ol>`,
      `<p style="margin:20px 0"><a href="${escapeHtml(url)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Điền phiếu khảo sát</a></p>`,
      `<p style="margin:0 0 16px;font-size:13px;color:#4f6b60">Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(url)}</p>`,
      deadline ? `<p>Vui lòng gửi trước <strong>${escapeHtml(deadline)}</strong>.</p>` : "",
      `<p style="color:#6b7c74;font-size:13px">${escapeHtml(String(input.trackingNotice ?? "").trim())}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư mời mentee chọn ca phỏng vấn trực tiếp — mang link riêng tới /dat-ca.
 *
 * KHÁC buildInterviewRoundInviteEmail: thư đó cố ý không có link, vì lúc viết
 * nó ứng viên chưa có màn hình nào để tự chọn lịch. Với mentee thì màn hình ấy
 * đã có, nên từ giai đoạn 1 mentee nhận ĐÚNG MỘT thư mời: thư này.
 *
 * Ngày phỏng vấn là THAM SỐ, không viết cứng: giai đoạn 2 (10–11/10) dùng lại
 * đúng hàm này, và một thư viết cứng "03–04/10" sẽ nói sai với cả đợt đó.
 */
/**
 * Hai câu hỏi chuẩn bị trước phỏng vấn — MỘT nguồn cho cả thư mời và trang đặt
 * ca (`app/dat-ca/[token]`), nơi mentee điền thẳng câu trả lời nếu muốn.
 * `rawPayloadKey` là khoá ghi vào `applications.raw_payload`, và đúng khoá đó
 * hiện lại cho mentor trong "Application đã nộp" lúc phỏng vấn — không cần
 * đường đọc riêng, chỉ cần `RAW_PAYLOAD_LABELS` biết tên khoá này.
 */
export const MENTEE_PREP_QUESTIONS = [
  {
    rawPayloadKey: "mentor_expectation_text",
    question: "Bạn mong muốn được đồng hành cùng một Mentor như thế nào?",
    hint: "Ví dụ: về lĩnh vực chuyên môn, kinh nghiệm, tính cách, cách hỗ trợ hoặc những điều bạn kỳ vọng ở Mentor."
  },
  {
    rawPayloadKey: "mentor_reason_text",
    question: "Điều gì khiến bạn mong muốn có một Mentor đồng hành trong hành trình sắp tới?",
    hint: "Bạn hy vọng Mentor có thể hỗ trợ, định hướng hoặc giúp bạn phát triển ở những khía cạnh nào?"
  }
] as const;

export function buildMenteeSessionInviteEmail(input: {
  candidateName: string;
  seasonLabel: string;
  interviewDaysLabel: string;
  bookingUrl: string;
  deadlineLabel: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.candidateName, "bạn");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const days = safeDisplayName(input.interviewDaysLabel, "");
  const deadline = safeDisplayName(input.deadlineLabel, "");

  const subject = `[UEH Mentoring] Mời bạn chọn ca phỏng vấn — ${season}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Chúc mừng bạn đã qua vòng hồ sơ ${season}. Ban tổ chức mời bạn tham gia vòng phỏng vấn trực tiếp vào ${days}.`,
    "",
    "Mỗi buổi phỏng vấn dài tối đa 30 phút, 1:1 với một mentor. Bạn mở đường dẫn riêng dưới đây và chọn MỘT ca phù hợp. Mỗi ca có số chỗ giới hạn, ca nào kín thì không chọn được nữa, nên bạn chọn sớm nhé:",
    input.bookingUrl,
    "",
    `Hạn chọn ca: ${deadline}. Sau hạn này mà chưa chọn ca, bạn được xem như không tham gia vòng phỏng vấn.`,
    "",
    "Chọn xong, trang sẽ xác nhận ca, địa điểm và hiện mã QR check-in ngay. Bạn lưu ảnh QR vào điện thoại để mang theo; không có email xác nhận riêng. Cần xem vé hoặc đổi ca, mở lại đúng đường dẫn này trước hạn.",
    "",
    "Địa điểm cụ thể có thể chưa hiện ngay lúc bạn chọn ca — ban tổ chức đang hoàn tất và sẽ cập nhật trước ngày phỏng vấn. Gần tới ngày, bạn mở lại ĐÚNG đường dẫn này (không cần chờ thêm email nào khác) để xem địa chỉ chính xác cho đúng ca của mình.",
    "",
    "Trước buổi phỏng vấn, mời bạn dành chút thời gian suy nghĩ trước hai câu hỏi sau — mentor sẽ trò chuyện cùng bạn về điều này. Không bắt buộc, nhưng giúp mentor chuẩn bị tốt hơn:",
    "",
    ...MENTEE_PREP_QUESTIONS.flatMap((q, i) => [`${i + 1}. ${q.question}`, `   (${q.hint})`]),
    "",
    "Điền câu trả lời tại đây (cùng một đường dẫn chọn ca ở trên):",
    input.bookingUrl,
    "",
    `Cần hỗ trợ, bạn nhắn Zalo ban tổ chức ${input.hotlineZalo} hoặc trả lời email này.`,
    "",
    "Hẹn gặp bạn!",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Chúc mừng bạn đã qua vòng hồ sơ <strong>${escapeHtml(season)}</strong>. Ban tổ chức mời bạn tham gia vòng phỏng vấn trực tiếp vào <strong>${escapeHtml(days)}</strong>.</p>`,
      "<p>Mỗi buổi phỏng vấn dài tối đa 30 phút, 1:1 với một mentor. Bạn mở đường dẫn riêng dưới đây và chọn <strong>một</strong> ca phù hợp. Mỗi ca có số chỗ giới hạn, ca nào kín thì không chọn được nữa, nên bạn chọn sớm nhé.</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.bookingUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Chọn ca phỏng vấn</a></p>`,
      `<p>Hạn chọn ca: <strong>${escapeHtml(deadline)}</strong>. Sau hạn này mà chưa chọn ca, bạn được xem như không tham gia vòng phỏng vấn.</p>`,
      "<p>Chọn xong, trang sẽ xác nhận ca, địa điểm và hiện mã QR check-in ngay. Bạn lưu ảnh QR vào điện thoại để mang theo; không có email xác nhận riêng. Cần xem vé hoặc đổi ca, mở lại đúng đường dẫn này trước hạn.</p>",
      "<p>Địa điểm cụ thể có thể chưa hiện ngay lúc bạn chọn ca — ban tổ chức đang hoàn tất và sẽ cập nhật trước ngày phỏng vấn. Gần tới ngày, bạn mở lại <strong>đúng đường dẫn này</strong> (không cần chờ thêm email nào khác) để xem địa chỉ chính xác cho đúng ca của mình.</p>",
      "<p>Trước buổi phỏng vấn, mời bạn dành chút thời gian suy nghĩ trước hai câu hỏi sau — mentor sẽ trò chuyện cùng bạn về điều này. Không bắt buộc, nhưng giúp mentor chuẩn bị tốt hơn:</p>",
      '<ol style="padding-left:20px;margin:0 0 16px">' +
        MENTEE_PREP_QUESTIONS.map(
          (q) =>
            `<li style="margin-bottom:8px">${escapeHtml(q.question)}<br>` +
            `<span style="color:#4f6b60;font-size:13px">(${escapeHtml(q.hint)})</span></li>`
        ).join("") +
        "</ol>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.bookingUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Điền câu trả lời</a></p>`,
      `<p>Cần hỗ trợ, bạn nhắn Zalo ban tổ chức <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho bạn, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.bookingUrl)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư mời mentor chọn mentee ở Vòng 2 (BTC 07/10/2026). Một link riêng cho mỗi mentor,
 * dùng cho mọi đợt gửi; `waveNote` là câu mở đầu theo đợt ("mời chọn" ở đợt 1, "danh
 * sách vừa có thêm hồ sơ" ở đợt sau).
 */
export function buildMatchingRound2InviteEmail(input: {
  mentorName: string;
  seasonLabel: string;
  groupLabel: string;
  slotsLabel: string;
  pickUrl: string;
  /** Giờ mở vòng (BTC 14/10/2026: thư gửi trước giờ mở, mọi mentor bắt đầu cùng lúc). */
  opensLabel: string;
  deadlineLabel: string;
  waveNote: string;
  hotlineZalo: string;
  /** Hướng dẫn từng bước: file PDF (BTC 14/10/2026; bỏ link video 15/10/2026). Trống thì không in dòng đó. */
  guidePdfUrl?: string;
  /**
   * Hình timeline Mùa 12 nhúng trong thân thư (BTC 15/10/2026): mã cid của tệp đính kèm mà nơi gửi
   * gắn vào thư. Trống thì không in hình. Hàm này không tự đính ảnh — giữ file thuần, không mang
   * 300 KB ảnh vào mọi nơi dựng thư (trang Mẫu thư, mẫu BTC sửa được).
   */
  timelineImageCid?: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName, "anh/chị");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const group = safeDisplayName(input.groupLabel, "");
  const slots = safeDisplayName(input.slotsLabel, "");
  const deadline = safeDisplayName(input.deadlineLabel, "");
  const opens = safeDisplayName(input.opensLabel, "");
  const waveNote = safeSentence(input.waveNote, "");
  const guidePdf = safeSentence(input.guidePdfUrl, "");
  const timelineCid = safeSentence(input.timelineImageCid, "");
  // Bản chữ: đường dẫn đứng riêng một dòng, không có dấu chấm dính đuôi — trình đọc thư tự biến
  // URL thành link và hay nuốt luôn dấu chấm cuối câu, làm hỏng đường dẫn.
  const guideText = guidePdf ? ["", "Hướng dẫn từng bước cho mentor (file PDF):", guidePdf] : [];
  const guideHtml = guidePdf ? `<p>Hướng dẫn từng bước cho mentor: <a href="${escapeHtml(guidePdf)}">mở file PDF hướng dẫn</a>.</p>` : "";
  const timelineText = timelineCid ? ["", "Timeline matching Mentor – Mentee và hoạt động sắp tới của Mùa 12: xem hình trong thư."] : [];
  const timelineHtml = timelineCid
    ? `<p style="margin:20px 0"><img src="cid:${escapeHtml(timelineCid)}" alt="UEH Mentoring Mùa 12 — Timeline Matching Mentor – Mentee và hoạt động sắp tới" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:8px" /></p>`
    : "";

  const subject = `[UEH Mentoring] Mời anh/chị chọn mentee — ${season}`;
  const lines = [
    `Chào ${name},`,
    "",
    waveNote,
    "",
    `Nhóm ngành của anh/chị: ${group}. Anh/chị còn nhận được ${slots} mentee ở vòng này. Mở đường dẫn riêng dưới đây để đọc hồ sơ các bạn mentee chưa có mentor trong danh sách của anh/chị và bấm "Chọn bạn này":`,
    input.pickUrl,
    "",
    `Thời gian chọn: từ ${opens} đến ${deadline}. Trước giờ mở, đường dẫn báo "chưa mở" — anh/chị mở lại đúng đường dẫn này khi tới giờ. Bạn nào đã được mentor khác chọn sẽ tự ẩn khỏi danh sách; chọn nhầm thì bỏ chọn được trong 30 phút.`,
    ...timelineText,
    ...guideText,
    "",
    "Sau khi chọn, ban tổ chức sẽ giới thiệu hai bên với nhau. Hồ sơ mentee chỉ dùng để chọn — vui lòng không chia sẻ ra ngoài.",
    "",
    `Cần hỗ trợ, anh/chị nhắn Zalo ban tổ chức ${input.hotlineZalo} hoặc trả lời email này.`,
    "",
    SIGNATURE_TEXT
  ];
  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>${escapeHtml(waveNote)}</p>`,
      `<p>Nhóm ngành của anh/chị: <strong>${escapeHtml(group)}</strong>. Anh/chị còn nhận được <strong>${escapeHtml(slots)}</strong> mentee ở vòng này. Mở đường dẫn riêng dưới đây để đọc hồ sơ các bạn mentee chưa có mentor trong danh sách của anh/chị và bấm “Chọn bạn này”.</p>`,
      `<p style="margin:20px 0"><a href="${escapeHtml(input.pickUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Chọn mentee</a></p>`,
      `<p>Thời gian chọn: từ <strong>${escapeHtml(opens)}</strong> đến <strong>${escapeHtml(deadline)}</strong>. Trước giờ mở, đường dẫn báo “chưa mở” — anh/chị mở lại đúng đường dẫn này khi tới giờ. Bạn nào đã được mentor khác chọn sẽ tự ẩn khỏi danh sách; chọn nhầm thì bỏ chọn được trong 30 phút.</p>`,
      timelineHtml,
      guideHtml,
      "<p>Sau khi chọn, ban tổ chức sẽ giới thiệu hai bên với nhau. Hồ sơ mentee chỉ dùng để chọn — vui lòng không chia sẻ ra ngoài.</p>",
      `<p>Cần hỗ trợ, anh/chị nhắn Zalo ban tổ chức <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho anh/chị, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.pickUrl)}</p>`
    ].join("")
  );
  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư NHẮC mentor chưa chọn mentee ở Vòng 2 (BTC 16/10/2026). Giọng thân mật, thúc đẩy hành động chứ
 * không ra lệnh: cảm ơn trước, nói điều bạn mentee đang chờ, đưa việc cần làm thành lời mời ("mở đường
 * dẫn… bấm Chọn bạn này"), rồi gỡ trở ngại (đổi 15 hồ sơ khác, bỏ chọn trong 30 phút) và chừa lối ra
 * ("nếu chưa tiện, nhắn ban tổ chức"). Không dùng "vui lòng", "yêu cầu", "bắt buộc", "phải", không in
 * hạn bằng chữ in hoa hay dấu chấm than dồn dập. Dùng đúng đường dẫn riêng đã gửi ở thư mời.
 *
 * `waitingMentees`: số bạn trong danh sách chọn của mentor còn chưa có mentor — con số thật lúc gửi;
 * trống hoặc 0 thì bỏ câu đó (không nói "còn 0 bạn đang chờ").
 */
export function buildMatchingRound2ReminderEmail(input: {
  mentorName: string;
  seasonLabel: string;
  slotsLabel: string;
  waitingMentees?: number | null;
  pickUrl: string;
  deadlineLabel: string;
  hotlineZalo: string;
  guidePdfUrl?: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName, "Anh/Chị");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const slots = safeDisplayName(input.slotsLabel, "");
  const deadline = safeDisplayName(input.deadlineLabel, "");
  const guidePdf = safeSentence(input.guidePdfUrl, "");
  const waiting = Number.isFinite(input.waitingMentees) && Number(input.waitingMentees) > 0 ? Math.trunc(Number(input.waitingMentees)) : 0;
  const waitingSentence = waiting ? ` Nhóm ngành của Anh/Chị hiện còn ${waiting} bạn chưa có mentor.` : "";
  const slotsSentence = slots ? `Anh/Chị còn nhận được ${slots} mentee. ` : "";

  // Đầu tiêu đề đã có thẻ [UEH Mentoring] nên bỏ chữ "UEH Mentoring" thừa ở tên mùa: "UEH Mentoring Mùa 12" → "Mùa 12".
  const subject = `[UEH Mentoring] Các bạn mentee đang chờ anh/chị chọn làm mentee của mình - ${season.replace(/^UEH Mentoring\s+/i, "")}`;
  const intro = `Cảm ơn Anh/Chị đã đồng hành cùng ${season}. Ban tổ chức nhắn nhẹ một chút: Anh/Chị chưa chọn mentee nào ở Vòng 2, trong khi các bạn mentee vẫn đang mong có một người đồng hành.${waitingSentence}`;
  const ask = `${slotsSentence}Danh sách riêng của Anh/Chị gồm tối đa 15 hồ sơ đã được chia sẵn. Anh/Chị mở đường dẫn dưới đây (vẫn là đường dẫn đã gửi trước đó), đọc hồ sơ và bấm "Chọn bạn này" ở bạn mình thấy hợp là xong:`;
  const tipSwap = 'Chưa thấy bạn nào hợp trong 15 hồ sơ đầu? Sau khi mở "Xem đầy đủ hồ sơ" của từng bạn, nút "Đổi 15 hồ sơ khác" sẽ hiện ra để Anh/Chị xem thêm các bạn khác.';
  const tipUndo = "Chọn nhầm cũng không sao: Anh/Chị bỏ chọn được trong 30 phút.";
  const tipDeadline = `Vòng 2 mở đến ${deadline}. Chọn sớm thì các bạn có thêm thời gian chuẩn bị để gặp Anh/Chị.`;
  const outro = `Nếu lúc này Anh/Chị chưa tiện, cũng không sao — Anh/Chị nhắn Zalo ban tổ chức ${input.hotlineZalo} hoặc trả lời email này, ban tổ chức sẽ hỗ trợ ngay.`;

  const lines = [
    `Chào ${name},`,
    "",
    intro,
    "",
    ask,
    input.pickUrl,
    "",
    "Vài điều nhỏ có thể giúp Anh/Chị thuận tiện hơn:",
    `- ${tipSwap}`,
    `- ${tipUndo}`,
    ...(deadline ? [`- ${tipDeadline}`] : []),
    ...(guidePdf ? ["", "Hướng dẫn từng bước cho mentor (file PDF):", guidePdf] : []),
    "",
    outro,
    "",
    "Cảm ơn Anh/Chị rất nhiều!",
    "",
    SIGNATURE_TEXT
  ];
  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      `<p>${escapeHtml(ask)}</p>`,
      `<p style="margin:20px 0"><a href="${escapeHtml(input.pickUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Xem hồ sơ và chọn mentee</a></p>`,
      "<p>Vài điều nhỏ có thể giúp Anh/Chị thuận tiện hơn:</p>",
      `<ul style="margin:0 0 16px;padding-left:20px"><li>${escapeHtml(tipSwap)}</li><li>${escapeHtml(tipUndo)}</li>${deadline ? `<li>${escapeHtml(tipDeadline)}</li>` : ""}</ul>`,
      guidePdf ? `<p>Hướng dẫn từng bước cho mentor: <a href="${escapeHtml(guidePdf)}">mở file PDF hướng dẫn</a>.</p>` : "",
      `<p>${escapeHtml(outro)}</p>`,
      "<p>Cảm ơn Anh/Chị rất nhiều!</p>",
      `<p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho Anh/Chị, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.pickUrl)}</p>`
    ].join("")
  );
  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư mời một bạn Support team xác nhận tham gia mentee mùa này (BTC 11/10/2026).
 *
 * Người nhận được ĐẶC CÁCH: không qua phỏng vấn. Thư chỉ nhờ một việc — mở đường dẫn riêng
 * và bấm "Xác nhận tham gia" — nên không kèm hạn, không kèm bước nào khác. Xưng "bạn" vì
 * người nhận là sinh viên, khác các thư gửi mentor.
 */
export function buildMenteeExemptionConfirmEmail(input: {
  recipientName: string;
  seasonLabel: string;
  confirmUrl: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.recipientName, "bạn");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");

  const subject = `[UEH Mentoring] Mời bạn xác nhận tham gia Mentee — ${season}`;
  const lines = [
    `Chào ${name},`,
    "",
    `Cảm ơn bạn đã đồng hành cùng chương trình trong vai trò Support team. Ban tổ chức đặc cách để bạn tham gia ${season} với vai trò Mentee mà không cần qua vòng phỏng vấn.`,
    "",
    'Để ban tổ chức ghi nhận, bạn mở đường dẫn riêng dưới đây và bấm "Xác nhận tham gia":',
    input.confirmUrl,
    "",
    "Sau khi bạn xác nhận, ban tổ chức sẽ đưa bạn vào bước ghép cặp Mentor – Mentee của mùa này và báo cho bạn khi có kết quả.",
    "",
    "Nếu bạn chưa tham gia được với vai trò Mentee trong mùa này, bạn không cần bấm xác nhận — nhắn ban tổ chức một tiếng là được.",
    "",
    `Cần hỗ trợ, bạn nhắn Zalo ban tổ chức ${input.hotlineZalo} hoặc trả lời email này.`,
    "",
    SIGNATURE_TEXT
  ];
  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Cảm ơn bạn đã đồng hành cùng chương trình trong vai trò Support team. Ban tổ chức đặc cách để bạn tham gia <strong>${escapeHtml(season)}</strong> với vai trò <strong>Mentee</strong> mà không cần qua vòng phỏng vấn.</p>`,
      "<p>Để ban tổ chức ghi nhận, bạn mở đường dẫn riêng dưới đây và bấm <strong>Xác nhận tham gia</strong>:</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.confirmUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở trang xác nhận</a></p>`,
      "<p>Sau khi bạn xác nhận, ban tổ chức sẽ đưa bạn vào bước ghép cặp Mentor – Mentee của mùa này và báo cho bạn khi có kết quả.</p>",
      "<p>Nếu bạn chưa tham gia được với vai trò Mentee trong mùa này, bạn không cần bấm xác nhận — nhắn ban tổ chức một tiếng là được.</p>",
      `<p>Cần hỗ trợ, bạn nhắn Zalo ban tổ chức <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho bạn, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.confirmUrl)}</p>`
    ].join("")
  );
  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư tự động sau khi gửi form tùy chỉnh (BTC 15/10/2026). Tiêu đề và nội dung do BTC/Support team
 * soạn trong trình tạo form — là chữ thuần: mọi ký tự được thoát HTML, xuống dòng giữ nguyên. Tiêu đề
 * để trống thì dùng "Đã nhận câu trả lời: <tên form>". Ký tên Vietnam Alumni Mentoring (form dùng
 * cho nhiều chương trình, không riêng UEH Mentoring). `test`: thư thử cho người đang soạn.
 */
export function buildCustomFormReceiptEmail(input: { formTitle: string; subject?: string; body: string; test?: boolean }): EmailMessage & { to: string } {
  const formTitle = safeSentence(input.formTitle, "form");
  const baseSubject = safeSentence(input.subject) || `Đã nhận câu trả lời: ${formTitle}`;
  const subject = input.test ? `${TEST_EMAIL_SUBJECT_PREFIX}${baseSubject}` : baseSubject;
  const body = String(input.body ?? "").replace(/\r\n/g, "\n").trim();
  const footer = `Thư này được gửi tự động khi bạn gửi form “${formTitle}”.`;
  const testNote = "Đây là thư GỬI THỬ cho người soạn form. Thư thật gửi tới email người điền nhập trong form, ngay sau khi họ bấm Gửi.";
  const text = [...(input.test ? [`[THƯ THỬ] ${testNote}`, ""] : []), body, "", footer, "", "Vietnam Alumni Mentoring"].join("\n");
  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).split("\n").join("<br />")}</p>`)
    .join("");
  const html = [
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">',
    input.test
      ? `<p style="margin:0 0 16px;padding:10px 12px;background:#fff4d6;border:1px solid #e0b84a;border-radius:6px;color:#6b4e00"><strong>THƯ THỬ.</strong> ${escapeHtml(testNote)}</p>`
      : "",
    paragraphs,
    `<p style="color:#4f6b60;font-size:13px">${escapeHtml(footer)}</p>`,
    '<p style="margin:24px 0 0;color:#4f6b60;font-size:13px;line-height:20px">Vietnam Alumni Mentoring</p>',
    "</div>"
  ].join("");
  return { to: "", subject, text, html };
}

/**
 * Câu trả lời của mentee gửi mentor (VAM00011). Lời nhắn do BTC soạn, là chữ thuần như thư tự động. Bảng câu
 * trả lời là chữ người điền form công khai tự gõ: mọi ô đều phải thoát HTML, nếu không một mentee (hay ai
 * đó gõ email của mentee) chèn được link giả vào thư mang tên chương trình gửi tới mentor.
 */
export function buildCustomFormMentorSubmissionEmail(input: {
  formTitle: string;
  subject?: string;
  body: string;
  menteeName: string;
  answers: Array<{ label: string; value: string }>;
  test?: boolean;
}): EmailMessage & { to: string } {
  const formTitle = safeSentence(input.formTitle, "form");
  const menteeName = safeSentence(input.menteeName, "mentee");
  const baseSubject = safeSentence(input.subject) || `Câu trả lời của mentee: ${formTitle}`;
  const subject = input.test ? `${TEST_EMAIL_SUBJECT_PREFIX}${baseSubject}` : baseSubject;
  const body = String(input.body ?? "").replace(/\r\n/g, "\n").trim();
  const heading = `Câu trả lời của ${menteeName} ở form “${formTitle}”`;
  const footer = "Thư này được gửi tự động vì bạn đang là mentor ghép cặp với mentee trên. Vui lòng không chuyển tiếp thông tin của mentee.";
  const testNote = "Đây là thư GỬI THỬ cho người soạn form. Thư thật gửi tới mentor đang ghép cặp, kèm câu trả lời thật của mentee.";
  const text = [
    ...(input.test ? [`[THƯ THỬ] ${testNote}`, ""] : []),
    body,
    "",
    heading,
    ...input.answers.map((a) => `- ${safeSentence(a.label)}: ${a.value}`),
    "",
    footer,
    "",
    "Vietnam Alumni Mentoring"
  ].join("\n");
  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).split("\n").join("<br />")}</p>`)
    .join("");
  const cell = "padding:8px 10px;border:1px solid #d7e3dc;vertical-align:top";
  const rows = input.answers
    .map(
      (a) =>
        `<tr><th align="left" style="${cell};background:#f2f7f4;font-weight:600;width:40%">${escapeHtml(a.label)}</th><td style="${cell}">${escapeHtml(a.value).split("\n").join("<br />")}</td></tr>`
    )
    .join("");
  const html = [
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">',
    input.test
      ? `<p style="margin:0 0 16px;padding:10px 12px;background:#fff4d6;border:1px solid #e0b84a;border-radius:6px;color:#6b4e00"><strong>THƯ THỬ.</strong> ${escapeHtml(testNote)}</p>`
      : "",
    paragraphs,
    `<p><strong>${escapeHtml(heading)}</strong></p>`,
    `<table style="border-collapse:collapse;width:100%;font-size:14px;line-height:20px">${rows}</table>`,
    `<p style="color:#4f6b60;font-size:13px">${escapeHtml(footer)}</p>`,
    '<p style="margin:24px 0 0;color:#4f6b60;font-size:13px;line-height:20px">Vietnam Alumni Mentoring</p>',
    "</div>"
  ].join("");
  return { to: "", subject, text, html };
}

/**
 * Báo lỗi (27/10/2026): ban xử lý cần người gửi bổ sung một báo lỗi. Thư chỉ mang mã, tiêu đề, câu hỏi
 * và link mở đúng báo lỗi trên VAM OS (phải đăng nhập mới xem / trả lời được) — không mang ảnh hay mô tả.
 */
export function buildBaoLoiHoiLaiEmail(input: { recipientName: string; ma: string; tieuDe: string; cauHoi: string; replyUrl: string }): EmailMessage & { to: string } {
  const name = safeSentence(input.recipientName, "bạn");
  const tieuDe = safeSentence(input.tieuDe, "báo lỗi của bạn");
  const subject = `Cần bạn bổ sung báo lỗi ${input.ma} — VAM OS`;
  const cauHoi = String(input.cauHoi ?? "").replace(/\r\n/g, "\n").trim();
  const text = [
    `Chào ${name},`,
    "",
    `Để sửa đúng báo lỗi ${input.ma} — "${tieuDe}" — ban xử lý cần bạn bổ sung thêm thông tin:`,
    "",
    cauHoi,
    "",
    `Bạn mở đường dẫn sau (đăng nhập VAM OS), ghi câu trả lời và thêm hình nếu cần rồi bấm "Gửi bổ sung": ${input.replyUrl}`,
    "",
    "Vietnam Alumni Mentoring"
  ].join("\n");
  const html = [
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">',
    `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
    `<p>Để sửa đúng báo lỗi <strong>${escapeHtml(input.ma)}</strong> — “${escapeHtml(tieuDe)}” — ban xử lý cần bạn bổ sung thêm thông tin:</p>`,
    `<blockquote style="margin:12px 0;padding:10px 14px;border-left:4px solid #f97316;background:#fff7ed">${escapeHtml(cauHoi).split("\n").join("<br />")}</blockquote>`,
    `<p style="margin:20px 0"><a href="${escapeHtml(input.replyUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Trả lời ngay</a></p>`,
    `<p style="color:#4f6b60;font-size:13px">Cần đăng nhập VAM OS. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.replyUrl)}</p>`,
    '<p style="margin:24px 0 0;color:#4f6b60;font-size:13px;line-height:20px">Vietnam Alumni Mentoring</p>',
    "</div>"
  ].join("");
  return { to: "", subject, text, html };
}

/** Drop Case (VAM00066): báo thành viên ban tổ chức vừa được giao. Không mang lý do Drop — đọc trên VAM OS. */
export function buildDropCaseAssignedEmail(input: {
  recipientName: string;
  mentorName: string;
  menteeName: string;
  hanText: string | null;
  caseUrl: string;
}): EmailMessage & { to: string } {
  const name = safeSentence(input.recipientName, "bạn");
  const mentor = safeSentence(input.mentorName, "chưa rõ");
  const mentee = safeSentence(input.menteeName, "chưa rõ");
  const han = input.hanText ? `Hạn xử lý: ${input.hanText}.` : "Chưa đặt hạn xử lý.";
  const text = [
    `Chào ${name},`,
    "",
    `Bạn vừa được giao phụ trách Drop Case của cặp mentor ${mentor} và mentee ${mentee}. ${han}`,
    "",
    `Xem chi tiết và cập nhật kết quả liên hệ (đăng nhập VAM OS): ${input.caseUrl}`,
    "",
    "Case này cũng nằm trong mục Công việc của tôi.",
    "",
    "Vietnam Alumni Mentoring"
  ].join("\n");
  const html = [
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">',
    `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
    `<p>Bạn vừa được giao phụ trách Drop Case của cặp mentor <strong>${escapeHtml(mentor)}</strong> và mentee <strong>${escapeHtml(mentee)}</strong>. ${escapeHtml(han)}</p>`,
    `<p style="margin:20px 0"><a href="${escapeHtml(input.caseUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Mở Drop Case</a></p>`,
    `<p style="color:#4f6b60;font-size:13px">Cần đăng nhập VAM OS. Case này cũng nằm trong mục Công việc của tôi. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.caseUrl)}</p>`,
    '<p style="margin:24px 0 0;color:#4f6b60;font-size:13px;line-height:20px">Vietnam Alumni Mentoring</p>',
    "</div>"
  ].join("");
  return { to: "", subject: `Bạn được giao xử lý Drop Case: ${mentor} – ${mentee}`, text, html };
}

/**
 * Thư thông báo kết quả Matching mùa 12 (BTC 22/10/2026) — chữ NGUYÊN VĂN từ Google Doc
 * "[UM][TUYỂN MENTEE SS12] | MAIL KẾT QUẢ MATCHING" (bản final 23/10/2026): hai mẫu thường MENTEE và
 * MENTOR, và hai mẫu SAU 15/11 cho nhóm mentor còn phải dự Training 15/11 cùng mentee của họ.
 *
 * Chỗ khác Doc, đều có chủ ý: dòng link hồ sơ mang thêm tên người đồng hành (Doc chỉ ghi
 * "[LINK HỒ SƠ ...]"), mentor có bao nhiêu mentee thì bấy nhiêu dòng "Mentee n" (Doc ghi sẵn
 * "Mentee 2 (nếu có)"), và một dòng chữ nhỏ cuối thư nhắc đường dẫn hồ sơ là riêng — hồ sơ
 * mang SĐT và email của người đồng hành.
 *
 * Thư KHÔNG mang SĐT, email hay câu tự luận của ai: những thứ đó chỉ nằm sau link, nơi cổng kiểm
 * cặp còn hoạt động mỗi lần mở (lib/match-profile.ts).
 */
export const MATCH_RESULT_SUBJECT = "THÔNG BÁO KẾT QUẢ MATCHING THÀNH CÔNG - UEH MENTORING MÙA 12";
export const MATCH_RESULT_MENTEE_TRAINING_URL = "https://os.alumni-mentoring.edu.vn/register/eba60bb2-57b6-4e4f-b786-5e7a6f517584";
export const MATCH_RESULT_MENTOR_TRAINING_URL = "https://os.alumni-mentoring.edu.vn/register/5663ff34-358d-4949-9ef8-f1bab428ae64";
const MATCH_RESULT_KICKOFF_PENDING = "BTC sẽ cập nhật sau.";
const MATCH_RESULT_SIGN_OFF = "BAN TỔ CHỨC UEH MENTORING MÙA 12";

type MatchResultLink = { label: string; name: string; url: string };
type MatchResultBlock =
  | { kind: "p"; text: string }
  | { kind: "h"; text: string }
  | { kind: "lines"; lines: Array<string | { label: string; url: string }> }
  | { kind: "profiles"; links: MatchResultLink[] };

function renderMatchResultEmail(blocks: MatchResultBlock[], privacyNote: string | null): { text: string; html: string } {
  const text: string[] = [];
  const html: string[] = [];
  const a = (url: string, label = url) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
  for (const b of blocks) {
    if (b.kind === "p") {
      text.push(b.text, "");
      html.push(`<p>${escapeHtml(b.text)}</p>`);
    } else if (b.kind === "h") {
      text.push(b.text, "");
      html.push(`<p style="margin:20px 0 8px"><strong>${escapeHtml(b.text)}</strong></p>`);
    } else if (b.kind === "lines") {
      text.push(...b.lines.map((l) => (typeof l === "string" ? l : `${l.label}${l.url}`)), "");
      html.push(`<p>${b.lines.map((l) => (typeof l === "string" ? escapeHtml(l) : `${escapeHtml(l.label)}${a(l.url)}`)).join("<br />")}</p>`);
    } else {
      text.push(...b.links.map((l) => `${l.label}: ${l.name} — ${l.url}`), "");
      html.push(
        `<p>${b.links
          .map((l) => `${escapeHtml(l.label)}: <strong>${escapeHtml(l.name)}</strong> — ${a(l.url, "Xem hồ sơ")}`)
          .join("<br />")}</p>`
      );
    }
  }
  text.push("Trân trọng,", "", MATCH_RESULT_SIGN_OFF, ...(privacyNote ? ["", privacyNote] : []));
  return {
    text: text.join("\n"),
    html: [
      '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">',
      ...html,
      `<p style="margin:24px 0 0">Trân trọng,</p><p><strong>${escapeHtml(MATCH_RESULT_SIGN_OFF)}</strong></p>`,
      privacyNote ? `<p style="color:#4f6b60;font-size:13px">${escapeHtml(privacyNote)}</p>` : "",
      "</div>"
    ].join("")
  };
}

function kickoffLine(url: string | null | undefined): string | { label: string; url: string } {
  const link = safeSentence(url, "");
  return link ? { label: "Link đăng ký tham gia: ", url: link } : `Link đăng ký tham gia: ${MATCH_RESULT_KICKOFF_PENDING}`;
}

/** Mục 2–4 và lời kết của thư mentee — giống nhau ở mẫu thường và mẫu sau 15/11. */
function menteeLetterTail(handbookUrl: string, kickoffRegisterUrl: string | null | undefined): MatchResultBlock[] {
  return [
    { kind: "h", text: "2. MENTEE HANDBOOK" },
    { kind: "lines", lines: [{ label: "Tài liệu hướng dẫn: ", url: handbookUrl }] },
    { kind: "p", text: "Mentee Handbook tổng hợp các thông tin, quy định và hướng dẫn quan trọng trong suốt hành trình Mentoring. Bạn vui lòng đọc kỹ tài liệu để nắm rõ vai trò, trách nhiệm cũng như những lưu ý cần thiết khi tham gia chương trình." },
    { kind: "h", text: "3. TRAINING MENTEE ĐẦU VÀO" },
    { kind: "p", text: "Nhằm trang bị những kiến thức và kỹ năng cần thiết trước khi chính thức bước vào hành trình Mentoring, mỗi Mentee bắt buộc tham gia 01 trong 03 buổi Training theo lịch trình sau (nội dung mỗi buổi đều giống nhau):" },
    {
      kind: "lines",
      lines: [
        "Buổi 1: 08:00 - 11:30, Chủ nhật, ngày 01/11/2026.",
        "Buổi 2: 08:00 - 11:30, Chủ nhật, ngày 08/11/2026.",
        "Buổi 3: 14:00 - 17:00, Chủ nhật, ngày 15/11/2026.",
        "Địa điểm: Phòng A.103, Cơ sở A UEH - 59C Nguyễn Đình Chiểu, phường Xuân Hòa, TP. Hồ Chí Minh.",
        { label: "Link đăng ký tham gia: ", url: MATCH_RESULT_MENTEE_TRAINING_URL }
      ]
    },
    { kind: "p", text: "Nội dung Training tập trung vào việc định hướng hành trình đồng hành cùng Mentor, xác định mục tiêu phát triển cá nhân và xây dựng Personal Development Plan (PDP). Qua đó, bạn sẽ có sự chuẩn bị cần thiết để chủ động tham gia và tận dụng hiệu quả các cơ hội học hỏi trong suốt chương trình." },
    { kind: "h", text: "4. CHƯƠNG TRÌNH KICK - OFF UEH MENTORING MÙA 12" },
    {
      kind: "lines",
      lines: [
        "Thời gian: 16:30 - 20:30, thứ Sáu, ngày 20/11/2026.",
        "Địa điểm: Hội trường A.116, Cơ sở A - 59C Nguyễn Đình Chiểu, phường Xuân Hòa, TP. Hồ Chí Minh.",
        kickoffLine(kickoffRegisterUrl)
      ]
    },
    { kind: "p", text: "Chương trình Kick - off là dịp để Mentor và Mentee chính thức gặp gỡ, kết nối và cùng khởi động hành trình Mentoring Mùa 12. BTC mong bạn sắp xếp thời gian tham gia đầy đủ để không bỏ lỡ những hoạt động ý nghĩa trong chương trình." },
    { kind: "p", text: "Trong thời gian tới, BTC sẽ tiếp tục cập nhật các thông tin và hướng dẫn liên quan thông qua những kênh truyền thông chính thức của chương trình. Bạn vui lòng theo dõi thường xuyên để không bỏ lỡ các thông báo quan trọng." },
    { kind: "p", text: "Một lần nữa, xin chúc mừng bạn đã chính thức trở thành một phần của UEH Mentoring Mùa 12. Hy vọng rằng với tinh thần chủ động, cởi mở và sẵn sàng học hỏi, bạn sẽ có một hành trình Mentoring thật trọn vẹn, tích lũy được nhiều giá trị và tạo nên những dấu ấn đáng nhớ cùng Mentor của mình." },
    { kind: "p", text: "Hẹn gặp bạn trong các hoạt động sắp tới!" }
  ];
}

const MENTOR_LETTER_OPENING = (name: string): MatchResultBlock[] => [
  { kind: "p", text: `Kính gửi Anh/Chị ${name},` },
  { kind: "p", text: "Ban Tổ chức UEH Mentoring Mùa 12 xin chân thành cảm ơn Anh/Chị đã tin tưởng, dành thời gian và tâm huyết đồng hành cùng chương trình." },
  { kind: "p", text: "BTC trân trọng thông báo Anh/Chị đã matching thành công với Mentee và chính thức bắt đầu hành trình đồng hành tại UEH Mentoring Mùa 12." },
  { kind: "p", text: "Để chuẩn bị tốt nhất cho hành trình Mentoring kéo dài 09 tháng sắp tới, BTC xin gửi đến Anh/Chị một số thông tin quan trọng như sau:" },
  { kind: "h", text: "1. THÔNG TIN MENTEE ĐỒNG HÀNH" }
];

const MENTEE_TRAINING_NOTE_FOR_MENTOR =
  "Mùa 12 tất cả mentee đều được training từ 1/11 đến 15/11 để xác định mục tiêu phát triển cá nhân và xây dựng Personal Development Plan (PDP) và định hướng hành trình đồng hành cùng Mentor.";

function mentorHandbookBlocks(handbookUrl: string): MatchResultBlock[] {
  return [
    { kind: "h", text: "2. MENTOR HANDBOOK" },
    { kind: "lines", lines: [{ label: "Tài liệu hướng dẫn: ", url: handbookUrl }] },
    { kind: "p", text: "BTC kính gửi Anh/Chị tài liệu tổng hợp các thông tin, hướng dẫn và quy định quan trọng trong hành trình Mentoring Mùa 12 để Anh/Chị thuận tiện tham khảo trong quá trình đồng hành cùng Mentee." }
  ];
}

/** Mục Kick-off và lời kết của thư mentor. Mẫu thường là mục 4, mẫu sau 15/11 (không có mục Training) là mục 3. */
function mentorKickoffAndClosing(section: number, kickoffRegisterUrl: string | null | undefined): MatchResultBlock[] {
  return [
    { kind: "h", text: `${section}. CHƯƠNG TRÌNH KICK - OFF UEH MENTORING MÙA 12` },
    { kind: "p", text: "BTC trân trọng kính mời Anh/Chị tham dự chương trình Kick - off UEH Mentoring Mùa 12, đánh dấu sự khởi đầu chính thức của hành trình đồng hành giữa Mentor và Mentee." },
    {
      kind: "lines",
      lines: [
        "Thời gian: 16:30 - 20:30, thứ Sáu, ngày 20/11/2026.",
        "Địa điểm: Hội trường A.116, Cơ sở A - 59C Nguyễn Đình Chiểu, phường Xuân Hòa, TP. Hồ Chí Minh.",
        kickoffLine(kickoffRegisterUrl)
      ]
    },
    { kind: "p", text: "Chương trình là dịp để Mentor và Mentee gặp gỡ, kết nối và cùng khởi động hành trình Mentoring. Sự hiện diện của Anh/Chị sẽ góp phần tạo nên khởi đầu ý nghĩa cho Mùa 12." },
    { kind: "p", text: "Trong thời gian tới, BTC sẽ tiếp tục cập nhật các thông tin và hướng dẫn liên quan thông qua những kênh thông tin chính thức của chương trình. Kính mong Anh/Chị theo dõi để nắm bắt các thông báo cần thiết." },
    { kind: "p", text: "Kính chúc Anh/Chị và Mentee sẽ có một hành trình 09 tháng thật ý nghĩa, cùng nhau tạo nên những giá trị thiết thực và những trải nghiệm đáng nhớ." }
  ];
}

export function buildMatchResultMenteeEmail(input: {
  menteeName: string;
  mentorName: string;
  mentorProfileUrl: string;
  handbookUrl: string;
  kickoffRegisterUrl?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.menteeName, "bạn");
  const mentorName = safeDisplayName(input.mentorName, "Mentor của bạn");
  const blocks: MatchResultBlock[] = [
    { kind: "p", text: `Thân gửi bạn ${name},` },
    { kind: "p", text: "Ban Tổ chức UEH Mentoring Mùa 12 xin chúc mừng bạn đã matching thành công và chính thức trở thành Mentee của chương trình UEH Mentoring Mùa 12." },
    { kind: "p", text: "Sau quá trình tuyển chọn và kết nối, BTC hy vọng rằng hành trình Mentoring sắp tới sẽ mang đến cho bạn những trải nghiệm ý nghĩa, cơ hội học hỏi từ Mentor và những bước tiến tích cực trên hành trình phát triển bản thân." },
    { kind: "p", text: "Để chuẩn bị tốt nhất cho chặng đường đồng hành sắp tới, bạn vui lòng lưu ý các thông tin sau:" },
    { kind: "h", text: "1. THÔNG TIN MENTOR ĐỒNG HÀNH" },
    { kind: "profiles", links: [{ label: "Hồ sơ Mentor", name: mentorName, url: input.mentorProfileUrl }] },
    { kind: "p", text: "BTC khuyến khích bạn tìm hiểu thông tin về Mentor và chủ động liên hệ Mentor, tạo tiền đề thuận lợi cho quá trình kết nối và trao đổi giữa hai bên." },
    ...menteeLetterTail(input.handbookUrl, input.kickoffRegisterUrl)
  ];
  const body = renderMatchResultEmail(
    blocks,
    "Đường dẫn hồ sơ là riêng cho bạn và có số điện thoại, email của Mentor — vui lòng không chuyển tiếp thư này."
  );
  return { to: "", subject: MATCH_RESULT_SUBJECT, ...body };
}

export function buildMatchResultMentorEmail(input: {
  mentorName: string;
  mentees: ReadonlyArray<{ name: string; profileUrl: string }>;
  handbookUrl: string;
  kickoffRegisterUrl?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName, "Anh/Chị");
  const blocks: MatchResultBlock[] = [
    ...MENTOR_LETTER_OPENING(name),
    {
      kind: "profiles",
      links: input.mentees.map((m, i) => ({ label: `Mentee ${i + 1}`, name: safeDisplayName(m.name, "Mentee"), url: m.profileUrl }))
    },
    { kind: "p", text: `BTC kính mời Anh/Chị dành thời gian tìm hiểu hồ sơ Mentee nhằm nắm bắt định hướng, mục tiêu phát triển và kỳ vọng của các bạn. ${MENTEE_TRAINING_NOTE_FOR_MENTOR}` },
    ...mentorHandbookBlocks(input.handbookUrl),
    { kind: "h", text: "3. TRAINING MENTOR" },
    { kind: "p", text: "Nhằm mang đến những giá trị kết nối sâu sắc và thiết thực hơn, Ban Tổ chức đã triển khai chương trình Training chuyên sâu dành riêng cho Mentor. Thông qua chương trình, Ban Tổ chức kỳ vọng mang đến cho anh chị những phương pháp, kỹ năng dẫn dắt và công cụ hỗ trợ cần thiết, giúp anh chị tự tin đồng hành cùng Mentee, xây dựng mối quan hệ Mentoring hiệu quả và tạo nên một mùa Mentoring thật ý nghĩa. Với lịch trình cụ thể như sau:" },
    {
      kind: "lines",
      lines: [
        "Thời gian: 08:30 - 12:00, Chủ nhật, 15/11/2026.",
        "Địa điểm: Phòng A.103, Cơ sở A UEH - 59C Nguyễn Đình Chiểu, phường Xuân Hòa, TP. Hồ Chí Minh.",
        { label: "Link đăng ký tham gia: ", url: MATCH_RESULT_MENTOR_TRAINING_URL }
      ]
    },
    { kind: "p", text: "Buổi Mentor Training này là hoạt động khuyến nghị bắt buộc đối với tất cả Mentor tham gia chương trình. Đặc biệt đối với Mentor Mùa 12, mặc dù đã tham gia phần Training trong buổi Mentor Orientation, Ban Tổ chức vẫn khuyến khích anh chị sắp xếp thời gian tham dự buổi training lần này. Với thời lượng dài hơn cùng nội dung chuyên sâu và có thực hành, chương trình sẽ giúp anh chị củng cố kiến thức, nâng cao kỹ năng và có sự chuẩn bị tốt nhất cho hành trình đồng hành cùng Mentee." },
    ...mentorKickoffAndClosing(4, input.kickoffRegisterUrl)
  ];
  const body = renderMatchResultEmail(
    blocks,
    "Đường dẫn hồ sơ là riêng cho Anh/Chị và có số điện thoại, email của Mentee — kính mong Anh/Chị không chuyển tiếp thư này."
  );
  return { to: "", subject: MATCH_RESULT_SUBJECT, ...body };
}

/**
 * Mẫu "MENTEE MATCHING SAU 15/11" (bản final BTC 23/10/2026) — mentee của các mentor còn phải dự
 * Training 15/11. Chưa có tên hay link hồ sơ Mentor: BTC kết nối chính thức sau 15/11. Khác mẫu thường
 * đúng hai chỗ theo Doc: "hành trình Mentoring kéo dài 09 tháng" và mục 1.
 */
export function buildMatchResultMenteeLateEmail(input: {
  menteeName: string;
  handbookUrl: string;
  kickoffRegisterUrl?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.menteeName, "bạn");
  const blocks: MatchResultBlock[] = [
    { kind: "p", text: `Thân gửi bạn ${name},` },
    { kind: "p", text: "Ban Tổ chức UEH Mentoring Mùa 12 xin chúc mừng bạn đã matching thành công và chính thức trở thành Mentee của chương trình UEH Mentoring Mùa 12." },
    { kind: "p", text: "Sau quá trình tuyển chọn và kết nối, BTC hy vọng rằng hành trình Mentoring kéo dài 09 tháng sắp tới sẽ mang đến cho bạn những trải nghiệm ý nghĩa, cơ hội học hỏi từ Mentor và những bước tiến tích cực trên hành trình phát triển bản thân." },
    { kind: "p", text: "Để chuẩn bị tốt nhất cho chặng đường đồng hành sắp tới, bạn vui lòng lưu ý các thông tin sau:" },
    { kind: "h", text: "1. MENTOR ĐỒNG HÀNH" },
    { kind: "p", text: "Bạn sẽ nhận được thông tin Mentor đồng hành và chính thức kết nối với anh/chị sau ngày 15/11/2026." },
    ...menteeLetterTail(input.handbookUrl, input.kickoffRegisterUrl)
  ];
  return { to: "", subject: MATCH_RESULT_SUBJECT, ...renderMatchResultEmail(blocks, null) };
}

/**
 * Mẫu "MENTOR MATCHING SAU 15/11" — mentor còn phải dự Training 15/11 mới thành mentor chính thức.
 * Chỉ có HỌ TÊN mentee, không link hồ sơ (chưa kết nối chính thức), và không có mục Training Mentor.
 * Khác Doc một chỗ: bỏ dấu cách thừa trong "Mentor và Mentee ." của Doc.
 */
export function buildMatchResultMentorLateEmail(input: {
  mentorName: string;
  menteeNames: readonly string[];
  handbookUrl: string;
  kickoffRegisterUrl?: string | null;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.mentorName, "Anh/Chị");
  const blocks: MatchResultBlock[] = [
    ...MENTOR_LETTER_OPENING(name),
    { kind: "lines", lines: input.menteeNames.map((m, i) => `Mentee ${i + 1}: ${safeDisplayName(m, "Mentee")}`) },
    { kind: "p", text: "Hiện tại, Anh/Chị vẫn cần hoàn thành chương trình Training ngày 15/11 để được trở thành mentor chính thức mùa 12. Vì vậy, sau khi Anh/Chị tham gia Training, BTC sẽ kết nối chính thức giữa Mentor và Mentee." },
    { kind: "p", text: MENTEE_TRAINING_NOTE_FOR_MENTOR },
    ...mentorHandbookBlocks(input.handbookUrl),
    ...mentorKickoffAndClosing(3, input.kickoffRegisterUrl)
  ];
  return { to: "", subject: MATCH_RESULT_SUBJECT, ...renderMatchResultEmail(blocks, null) };
}

/** Tiền tố tiêu đề và lời báo ở đầu một thư GỬI THỬ cho ban tổ chức. */
export const TEST_EMAIL_SUBJECT_PREFIX = "[THƯ THỬ] ";
export const TEST_EMAIL_NOTICE =
  "Đây là thư GỬI THỬ cho ban tổ chức, chỉ để xem thư hiển thị thế nào. Thư thật gửi tới từng bạn có đường dẫn xác nhận riêng và bấm được; trong thư thử này nút không bấm được.";

/**
 * Biến một thư thành thư THỬ: tiêu đề có [THƯ THỬ], đầu thư có khung báo, và nút mang đường dẫn
 * giữ chỗ mất thuộc tính href.
 *
 * Vì sao: thư thử cố ý không mang link thật nào ("không link thật nào rời hệ thống"), nên đường
 * dẫn của nó là một câu giữ chỗ. Câu đó nằm trong href thì nút trông như bấm được, bấm vào ra
 * một trang lỗi của trình duyệt — người thử tưởng LINK THẬT hỏng và đòi sửa. Bỏ href thì nút
 * không còn là đường dẫn, và khung báo nói thẳng lý do. Thư thật không đi qua hàm này.
 *
 * `placeholder` là đúng câu giữ chỗ đã được đặt vào thư (kể cả thư theo mẫu BTC tự sửa, vì bước
 * gắn giá trị vào mẫu không đổi câu đó). Hàm chỉ gỡ href mang đúng câu ấy; mọi href khác giữ nguyên.
 */
export function markAsTestEmail<T extends { subject: string; text: string; html: string }>(message: T, placeholder: string): T {
  const banner =
    `<p style="margin:0 0 16px;padding:10px 12px;background:#fff4d6;border:1px solid #e0b84a;border-radius:6px;color:#6b4e00">` +
    `<strong>THƯ THỬ.</strong> ${escapeHtml(TEST_EMAIL_NOTICE)}</p>`;
  const disabledHref = `href="${escapeHtml(placeholder)}"`;
  return {
    ...message,
    subject: message.subject.startsWith(TEST_EMAIL_SUBJECT_PREFIX) ? message.subject : `${TEST_EMAIL_SUBJECT_PREFIX}${message.subject}`,
    text: `[THƯ THỬ] ${TEST_EMAIL_NOTICE}\n\n${message.text}`,
    html: banner + message.html.split(disabledHref).join("")
  };
}

/**
 * Thư báo MỞ LẠI chọn ca — cho mentee đã nhận thư mời nhưng chưa chọn ca trước
 * hạn chung (BTC 02/10/2026: 72 bạn, hạn mới 20:00 ngày 03/10).
 *
 * Lá riêng thay vì gửi lại thư mời: thư mời nói "hạn 17:00 02/10, quá hạn coi như
 * không tham gia" — người đã lỡ hạn đọc lại câu đó sẽ không bấm. Câu mở đầu ở đây
 * nói thẳng: bạn chưa chọn ca, BTC mở lại cho bạn tới hạn mới. Hai câu hỏi chuẩn
 * bị nay BẮT BUỘC trước khi chọn ca — thư phải nói, nếu không trang sẽ chặn một
 * người không hiểu vì sao.
 */
// Đợt 2 (10–11/10/2026) gửi thư này cho hai nhóm: người có thư mời mà chưa từng chọn
// ca, và người đã chọn ca đợt 1 nhưng không đến (chỗ cũ đã huỷ). Câu mở đầu nói đúng
// cả hai — “bạn chưa chọn ca” gửi cho người đã chọn mà vắng là câu sai.
// Nhóm thứ ba (07/10/2026): chiều Thứ Bảy 10/10 chỉ còn 1 phòng, BTC đóng các ca từ 15:00
// và huỷ chỗ 18 bạn đã đặt — câu mở đầu nêu luôn lý do này.
export function buildMenteeSessionReopenEmail(input: {
  candidateName: string;
  seasonLabel: string;
  interviewDaysLabel: string;
  bookingUrl: string;
  deadlineLabel: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.candidateName, "bạn");
  const season = safeDisplayName(input.seasonLabel, "mùa mới");
  const days = safeDisplayName(input.interviewDaysLabel, "");
  const deadline = safeDisplayName(input.deadlineLabel, "");

  const subject = `[UEH Mentoring] Mở lại chọn ca phỏng vấn đến ${deadline} — ${season}`;

  const lines = [
    `Chào ${name},`,
    "",
    `Bạn chưa có ca phỏng vấn ${season} — chưa kịp chọn ca, chưa tham dự được ca đã chọn, hoặc ca bạn đã chọn vừa bị ban tổ chức đóng do thay đổi phòng. Ban tổ chức MỞ LẠI cho bạn chọn ca đến ${deadline}.`,
    "",
    `Phỏng vấn trực tiếp vào ${days}, mỗi buổi tối đa 30 phút, 1:1 với một mentor. Ca đã kín hoặc đã bắt đầu thì không chọn được nữa — bạn chọn sớm để còn nhiều ca.`,
    "",
    "Bước 1 — trả lời 2 câu hỏi chuẩn bị (bắt buộc, ngay trên trang). Bước 2 — chọn MỘT ca. Mở đường dẫn riêng của bạn:",
    input.bookingUrl,
    "",
    "Chọn xong, trang hiện ngay ca, địa điểm và mã QR check-in. Bạn lưu ảnh QR vào điện thoại để mang theo; không có email xác nhận riêng.",
    "",
    `Sau ${deadline} mà chưa chọn ca, bạn được xem như không tham gia vòng phỏng vấn mùa này.`,
    "",
    `Cần hỗ trợ, bạn nhắn Zalo ban tổ chức ${input.hotlineZalo} hoặc trả lời email này.`,
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      `<p>Bạn chưa có ca phỏng vấn <strong>${escapeHtml(season)}</strong> — chưa kịp chọn ca, chưa tham dự được ca đã chọn, hoặc ca bạn đã chọn vừa bị ban tổ chức đóng do thay đổi phòng. Ban tổ chức <strong>mở lại</strong> cho bạn chọn ca đến <strong>${escapeHtml(deadline)}</strong>.</p>`,
      `<p>Phỏng vấn trực tiếp vào <strong>${escapeHtml(days)}</strong>, mỗi buổi tối đa 30 phút, 1:1 với một mentor. Ca đã kín hoặc đã bắt đầu thì không chọn được nữa — bạn chọn sớm để còn nhiều ca.</p>`,
      "<p><strong>Bước 1</strong> — trả lời 2 câu hỏi chuẩn bị (bắt buộc, ngay trên trang). <strong>Bước 2</strong> — chọn <strong>một</strong> ca.</p>",
      `<p style="margin:20px 0"><a href="${escapeHtml(input.bookingUrl)}" style="background:#16834c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">Chọn ca phỏng vấn</a></p>`,
      "<p>Chọn xong, trang hiện ngay ca, địa điểm và mã QR check-in. Bạn lưu ảnh QR vào điện thoại để mang theo; không có email xác nhận riêng.</p>",
      `<p>Sau <strong>${escapeHtml(deadline)}</strong> mà chưa chọn ca, bạn được xem như không tham gia vòng phỏng vấn mùa này.</p>`,
      `<p>Cần hỗ trợ, bạn nhắn Zalo ban tổ chức <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Đường dẫn là riêng cho bạn, vui lòng không chuyển tiếp. Nếu nút trên không bấm được, mở đường dẫn này: ${escapeHtml(input.bookingUrl)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}

/**
 * Thư xác nhận ca phỏng vấn của mentee — gửi cả lúc đặt lần đầu lẫn lúc đổi ca.
 *
 * MỘT lá cho hai thời điểm, có chủ ý: câu "ban tổ chức đã ghi nhận ca của bạn"
 * đúng cho cả hai, và hai lá gần giống nhau là hai chỗ để câu chữ lệch nhau.
 *
 * `venueLabel` luôn có giá trị: địa điểm thật khi ban tổ chức đã điền, hoặc một
 * câu hẹn báo sau. Dòng "Địa điểm:" đứng trơ là thứ khiến người nhận gọi điện.
 */
export function buildMenteeSessionConfirmedEmail(input: {
  candidateName: string;
  sessionLabel: string;
  venueLabel: string;
  manageUrl: string;
  hotlineZalo: string;
}): EmailMessage & { to: string } {
  const name = safeDisplayName(input.candidateName, "bạn");
  const session = safeDisplayName(input.sessionLabel, "");
  const venue = safeDisplayName(input.venueLabel, "");

  const subject = `[UEH Mentoring] Xác nhận ca phỏng vấn — ${session}`;

  const lines = [
    `Chào ${name},`,
    "",
    "Ban tổ chức đã ghi nhận ca phỏng vấn của bạn:",
    "",
    `- Thời gian: ${session}`,
    `- Địa điểm: ${venue}`,
    "",
    "Buổi phỏng vấn dài tối đa 30 phút. Bạn đến trước giờ hẹn 10 phút để ban tổ chức kịp hướng dẫn vào phòng.",
    "",
    "Cần đổi ca? Bạn mở lại đường dẫn riêng của mình trước hạn chọn ca và chọn ca khác. Ca hiện tại chỉ được nhả khi ca mới còn chỗ, nên bạn không bao giờ bị mất chỗ vì đổi:",
    input.manageUrl,
    "",
    `Cần hỗ trợ, bạn nhắn Zalo ban tổ chức ${input.hotlineZalo} hoặc trả lời email này.`,
    "",
    "Hẹn gặp bạn!",
    "",
    SIGNATURE_TEXT
  ];

  const html = wrapHtml(
    [
      `<p>Chào <strong>${escapeHtml(name)}</strong>,</p>`,
      "<p>Ban tổ chức đã ghi nhận ca phỏng vấn của bạn:</p>",
      `<ul><li>Thời gian: <strong>${escapeHtml(session)}</strong></li><li>Địa điểm: <strong>${escapeHtml(venue)}</strong></li></ul>`,
      "<p>Buổi phỏng vấn dài tối đa 30 phút. Bạn đến trước giờ hẹn 10 phút để ban tổ chức kịp hướng dẫn vào phòng.</p>",
      `<p>Cần đổi ca? Bạn mở lại <a href="${escapeHtml(input.manageUrl)}">đường dẫn riêng của mình</a> trước hạn chọn ca và chọn ca khác. Ca hiện tại chỉ được nhả khi ca mới còn chỗ, nên bạn không bao giờ bị mất chỗ vì đổi.</p>`,
      `<p>Cần hỗ trợ, bạn nhắn Zalo ban tổ chức <strong>${escapeHtml(input.hotlineZalo)}</strong> hoặc trả lời email này.</p>`,
      `<p style="color:#4f6b60;font-size:13px">Nếu đường dẫn trên không mở được: ${escapeHtml(input.manageUrl)}</p>`
    ].join("")
  );

  return { to: "", subject, text: lines.join("\n"), html };
}
