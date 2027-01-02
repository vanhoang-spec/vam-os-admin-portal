import "server-only";

import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import type { ParticipationRole } from "@/lib/recruitment-permissions-core";
import {
  buildApplicationConfirmationEmail,
  buildEventRegistrationConfirmationEmail,
  buildEventScheduleChangeEmail,
  buildEventReminderEmail,
  buildEventSurveyEmail,
  buildInterviewInviteEmail,
  // ── main-only. Giữ import này khi merge stack. ────────────────────────────
  buildInterviewRoundInviteEmail,
  buildInterviewScheduleEmail,
  buildInterviewSlotCancelledEmail,
  buildInterviewSlotInviteEmail,
  buildMentorConfirmationLinkEmail,
  buildMenteeSessionConfirmedEmail,
  buildMatchingRound2InviteEmail,
  buildBaoLoiHoiLaiEmail,
  buildDropCaseAssignedEmail,
  buildCustomFormMentorSubmissionEmail,
  buildCustomFormReceiptEmail,
  buildMatchingRound2ReminderEmail,
  buildMatchResultMenteeEmail,
  buildMatchResultMentorEmail,
  buildMatchResultMenteeLateEmail,
  buildMatchResultMentorLateEmail,
  buildMenteeExemptionConfirmEmail,
  markAsTestEmail,
  buildMenteeSessionInviteEmail,
  buildMenteeSessionReopenEmail,
  textToHtmlEmail,
  buildCrossInviteEmail,
  buildCrossNotSelectedEmail,
  buildCrossScheduledEmail,
  buildCrossSelectedEmail,
  buildParticipantInviteEmail,
  buildRecapPeriodReminderEmail,
  buildReviewBatchAssignedEmail,
  buildReviewerInviteEmail,
  buildStaffInviteEmail,
  configuredEmailProvider,
  evaluateEmailGate,
  isSafeAppLink,
  normalizeEmailAddress,
  parseSenderAddress,
  participantInviteSubject,
  reviewerInviteSubject,
  staffInviteSubject,
  type EmailKind,
  type EmailAttachment,
  type EmailMessage,
  type EmailProvider
} from "@/lib/email-core";
// Nội dung sửa được của thư tự động. Mọi hàm gửi ở dưới đi qua đây; không có
// nội dung đã lưu, hoặc có mà dựng không được, thì nó trả lại đúng bản của hàm
// dựng thư — thư vẫn đi. Xem đầu lib/email-automation.ts.
import { resolveAutomationEmail } from "@/lib/email-automation";
import { INVITE_CLAIM_STALE_MINUTES, PARTICIPANT_INVITE_EMAIL_KIND } from "@/lib/participant-invite-core";
import { BTC_EMAIL, HOTLINE_ZALO, bookingUrl as interviewBookingUrl } from "@/lib/interview-schedule-core";
import { menteeBookingUrl } from "@/lib/mentee-interview-core";
import { mentorPickUrl, round2GuidePdfUrl } from "@/lib/matching-round2-link-core";
import { VONG2_TIMELINE_JPEG_BASE64 } from "@/lib/email-assets/vong-2-timeline";
import { formatDate, formatDateTime } from "@/lib/utils";
import { dungThanThuHtml, laMauThietKe } from "@/lib/mail-soan-thao-core";
import { menteeConfirmUrl } from "@/lib/mentee-exemption-core";
import { profileLinkUrl } from "@/lib/match-profile-core";
import { handbookUrl } from "@/lib/handbook";
import { buildPasswordLinkUrl, type PasswordLinkType } from "@/lib/password-link-core";

/** Mã cid của hình timeline trong thư mời Vòng 2 (thân thư trỏ <img src="cid:…">). */
const VONG2_TIMELINE_CID = "timeline-ueh-mentoring-mua-12";

/**
 * lib/email.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * The single outbound-email path for the whole application.
 *
 * The provider is Resend (from 06/10/2026) with Brevo selectable as the way
 * back — both are called over plain fetch with the same request shape, so
 * `VAM_OS_EMAIL_PROVIDER` moves the whole application between them without
 * touching code. The daily ceiling every sender respects is our own
 * (lib/email-quota-core.ts), not the provider's.
 *
 * Design rules:
 *   * Sending is gated twice — VAM_OS_EMAIL_ENABLED=true AND a production
 *     runtime — so preview deployments and local builds can never mail real
 *     mentors or applicants. See evaluateEmailGate in lib/email-core.ts.
 *   * Every send attempt is recorded in public.outbound_emails (migration 064),
 *     including the ones skipped by the gate, so operators can see what would
 *     have gone out and can chase failures.
 *   * Sending is always non-fatal to the caller: a mutation that succeeded must
 *     never be reported as failed because an email bounced. Callers get
 *     { ok, skipped, error } and decide what to surface.
 *   * Bodies come from server-authored templates. No caller can pass raw HTML,
 *     a subject, or an arbitrary link; links are validated against the app's own
 *     base URL first.
 */

export type SendEmailResult = {
  ok: boolean;
  /** True when configuration deliberately suppressed the send (not an error). */
  skipped: boolean;
  reason?: string;
  providerMessageId?: string | null;
  /**
   * HTTP status the provider answered a rejection with. 429 is how both providers
   * say a limit is hit (Brevo: the day's allowance; Resend: rate or monthly quota) — a caller sending in runs must stop there
   * instead of burning through the rest of its list one failure at a time.
   */
  providerStatus?: number | null;
  /**
   * Chỉ có khi ok = false: yêu cầu đã rời máy chủ mà không có câu trả lời dứt khoát (hết giờ chờ, mất kết nối, HTTP 5xx),
   * nên thư CÓ THỂ đã đi. Nơi gọi nào tự mời gửi lại thì phải đọc cờ này.
   */
  uncertain?: true;
};

export type EmailRelation = {
  table: string;
  id: string;
};

function baseUrl(): string {
  return (process.env.VAM_OS_PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "");
}

/**
 * Absolute base URL for links placed in emails.
 * Prefers the configured value; falls back to a caller-supplied request origin
 * (see getRequestOrigin in app/events/[id]/page.tsx) so a first deployment still
 * produces working links before the env var is set.
 */
export function resolveEmailBaseUrl(requestOrigin?: string | null): string {
  const configured = baseUrl();
  if (configured) return configured;
  const fallback = (requestOrigin ?? "").trim().replace(/\/+$/, "");
  return fallback;
}

async function logOutboundEmail(row: {
  kind: EmailKind;
  toEmail: string;
  subject: string;
  status: "sent" | "failed" | "skipped";
  providerMessageId?: string | null;
  error?: string | null;
  relation?: EmailRelation | null;
  batchId?: string | null;
  provider?: EmailProvider;
  // ── main-only (claim-before-send). Giữ hunk này khi merge stack. ──────────
  /**
   * Id của dòng đã được đặt chỗ TRƯỚC khi gửi. Khi có, ghi đè dòng đó thay vì
   * chèn dòng mới — nếu chèn thì mỗi lần gửi sẽ có hai dòng, và index unique
   * chống trùng sẽ từ chối dòng thứ hai.
   */
  claimedRowId?: string | null;
}) {
  const client = getSupabaseServiceRoleClient();
  if (!client) return;

  // ── main-only (claim-before-send). Giữ hunk này khi merge stack. ──────────
  //
  // Đường đặt-chỗ-trước: người gọi đã chèn một dòng `queued` và giữ được nó,
  // nên ở đây chỉ chốt kết quả lên chính dòng ấy. `.eq("status", "queued")`
  // khiến một tiến trình thứ hai không thể ghi đè kết quả đã chốt.
  if (row.claimedRowId) {
    const { error: claimError } = await client
      .from("outbound_emails")
      .update({
        to_email: row.toEmail,
        subject: row.subject,
        status: row.status,
        provider: row.provider ?? configuredEmailProvider(),
        provider_message_id: row.providerMessageId ?? null,
        error: row.error ? row.error.slice(0, 500) : null
      })
      .eq("id", row.claimedRowId)
      .eq("status", "queued");
    if (claimError) {
      console.error("[email] outbound_emails claim update failed", {
        code: claimError.code,
        message: claimError.message,
        kind: row.kind
      });
    }
    return;
  }
  // ── hết hunk main-only ────────────────────────────────────────────────────

  const { error } = await client.from("outbound_emails").insert({
    kind: row.kind,
    to_email: row.toEmail,
    subject: row.subject,
    status: row.status,
    provider: row.provider ?? configuredEmailProvider(),
    provider_message_id: row.providerMessageId ?? null,
    error: row.error ? row.error.slice(0, 500) : null,
    related_table: row.relation?.table ?? null,
    related_id: row.relation?.id ?? null,
    batch_id: row.batchId ?? null
  });
  if (error) {
    // Logging must never break the caller; surface it in server logs only.
    console.error("[email] outbound_emails insert failed", {
      code: error.code,
      message: error.message,
      kind: row.kind
    });
  }
}

async function deliver(
  kind: EmailKind,
  message: EmailMessage,
  relation?: EmailRelation | null,
  batchId?: string | null,
  // ── main-only (claim-before-send). Giữ tham số này khi merge stack. ────────
  claimedRowId?: string | null
): Promise<SendEmailResult> {
  const to = normalizeEmailAddress(message.to);
  if (!to) {
    await logOutboundEmail({
      kind,
      toEmail: String(message.to ?? "").slice(0, 200),
      subject: message.subject,
      status: "failed",
      error: "Địa chỉ email không hợp lệ",
      relation,
      batchId,
      claimedRowId
    });
    return { ok: false, skipped: false, reason: "Địa chỉ email không hợp lệ" };
  }

  const gate = evaluateEmailGate(process.env);
  if (!gate.canSend) {
    await logOutboundEmail({
      kind,
      toEmail: to,
      subject: message.subject,
      status: "skipped",
      error: gate.reason,
      relation,
      batchId,
      claimedRowId
    });
    return { ok: true, skipped: true, reason: gate.reason };
  }

  const sender = parseSenderAddress(gate.from);
  if (!sender) {
    // The gate already checked this; the branch stays so a later edit to the
    // environment cannot reach the wire with a broken From address.
    await logOutboundEmail({
      kind,
      toEmail: to,
      subject: message.subject,
      status: "failed",
      error: "VAM_OS_EMAIL_FROM không hợp lệ",
      relation,
      batchId,
      claimedRowId,
      provider: gate.provider
    });
    return { ok: false, skipped: false, reason: "Cấu hình địa chỉ gửi không hợp lệ." };
  }

  const replyTo = normalizeEmailAddress(process.env.VAM_OS_EMAIL_REPLY_TO) ?? null;

  try {
    const sent =
      gate.provider === "brevo"
        ? await sendViaBrevo({ apiKey: gate.apiKey, sender, replyTo, to, message })
        : await sendViaResend({ apiKey: gate.apiKey, from: gate.from, replyTo, to, message });

    if (!sent.ok) {
      await logOutboundEmail({
        kind,
        toEmail: to,
        subject: message.subject,
        status: "failed",
        error: sent.error,
        relation,
        batchId,
        claimedRowId,
        provider: gate.provider
      });
      console.error("[email] send failed", { kind, provider: gate.provider });
      return {
        ok: false,
        skipped: false,
        reason: "Không gửi được email. Vui lòng thử lại sau.",
        providerStatus: sent.status ?? null,
        ...(sent.status === undefined || sent.status >= 500 ? { uncertain: true as const } : {})
      };
    }

    await logOutboundEmail({
      kind,
      toEmail: to,
      subject: message.subject,
      status: "sent",
      providerMessageId: sent.messageId,
      relation,
      batchId,
      claimedRowId,
      provider: gate.provider
    });
    return { ok: true, skipped: false, providerMessageId: sent.messageId };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "unknown";
    await logOutboundEmail({
      kind,
      toEmail: to,
      subject: message.subject,
      status: "failed",
      error: detail,
      relation,
      batchId,
      claimedRowId,
      provider: gate.provider
    });
    console.error("[email] transport threw", { kind, provider: gate.provider });
    return { ok: false, skipped: false, reason: "Không gửi được email. Vui lòng thử lại sau.", uncertain: true };
  }
}

type TransportResult = { ok: true; messageId: string | null } | { ok: false; error: string; status?: number };

const TRANSPORT_TIMEOUT_MS = 20_000;

/**
 * Brevo transactional send — the provider this program uses.
 *
 * Plain fetch rather than an SDK: the request is six fields, and one dependency
 * fewer is one dependency that cannot break a deploy. The timeout is explicit
 * because a batch of fifty is fifty sequential calls, and one provider that
 * hangs must not hold the whole batch.
 */
async function sendViaBrevo(input: {
  apiKey: string;
  sender: { name: string | null; email: string };
  replyTo: string | null;
  to: string;
  message: EmailMessage;
}): Promise<TransportResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSPORT_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": input.apiKey,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({
        sender: input.sender.name
          ? { name: input.sender.name, email: input.sender.email }
          : { email: input.sender.email },
        to: [{ email: input.to }],
        ...(input.message.cc?.length ? { cc: input.message.cc.map((email) => ({ email })) } : {}),
        subject: input.message.subject,
        textContent: input.message.text,
        htmlContent: input.message.html,
        ...(input.message.attachments?.length
          ? {
              attachment: input.message.attachments.map((file) =>
                // Tệp tải lên (VAM00037) đi bằng URL ký sẵn: Brevo tự lấy tệp, thân yêu cầu không phình theo tệp.
                file.url ? { name: file.filename, url: file.url } : { name: file.filename, content: file.contentBase64 }
              )
            }
          : {}),
        ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {})
      }),
      signal: controller.signal,
      cache: "no-store"
    });

    if (!response.ok) {
      // Brevo answers a rejection with { code, message }: the code is what says
      // whether the key, the sender or the daily allowance is the problem.
      const detail = await readProviderError(response);
      return { ok: false, error: `Brevo HTTP ${response.status}: ${detail}`, status: response.status };
    }

    const payload = (await response.json().catch(() => null)) as { messageId?: string } | null;
    return { ok: true, messageId: payload?.messageId ?? null };
  } catch (err) {
    const aborted = (err as { name?: string })?.name === "AbortError";
    return {
      ok: false,
      error: aborted ? "Brevo không phản hồi kịp thời" : String((err as Error)?.message ?? err)
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resend transactional send, kept as the alternative.
 *
 * Same shape as the Brevo call, so moving between providers is a change to
 * VAM_OS_EMAIL_PROVIDER rather than a change to code — which matters on the day
 * one of them suspends an account in the middle of a season.
 */
async function sendViaResend(input: {
  apiKey: string;
  from: string;
  replyTo: string | null;
  to: string;
  message: EmailMessage;
}): Promise<TransportResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSPORT_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${input.apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        ...(input.message.cc?.length ? { cc: input.message.cc } : {}),
        subject: input.message.subject,
        text: input.message.text,
        html: input.message.html,
        ...(input.message.attachments?.length
          ? {
              attachments: input.message.attachments.map((file) => ({
                filename: file.filename,
                // Tệp tải lên (VAM00037): Resend tự lấy theo `path` (URL ký sẵn).
                ...(file.url ? { path: file.url } : { content: file.contentBase64 }),
                // Ảnh nhúng trong thân thư (thân thư trỏ cid:…) — Resend REST nhận content_id.
                ...(file.contentId ? { content_id: file.contentId } : {}),
                ...(file.contentType ? { content_type: file.contentType } : {})
              }))
            }
          : {}),
        ...(input.replyTo ? { reply_to: input.replyTo } : {})
      }),
      signal: controller.signal,
      cache: "no-store"
    });

    if (!response.ok) {
      const detail = await readProviderError(response);
      return { ok: false, error: `Resend HTTP ${response.status}: ${detail}`, status: response.status };
    }

    const payload = (await response.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, messageId: payload?.id ?? null };
  } catch (err) {
    const aborted = (err as { name?: string })?.name === "AbortError";
    return {
      ok: false,
      error: aborted ? "Resend không phản hồi kịp thời" : String((err as Error)?.message ?? err)
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Keep the provider's own reason for an operator to read, bounded. */
async function readProviderError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string; code?: string; name?: string };
    const parts = [body?.code ?? body?.name, body?.message].filter(Boolean);
    return parts.length ? parts.join(" - ").slice(0, 300) : "không rõ lý do";
  } catch {
    return "không đọc được phản hồi";
  }
}

/**
 * Invitation asking a mentor to confirm participation in a season.
 * The link must be one this application generated under its own base URL.
 */
export async function sendMentorConfirmationLink(input: {
  toEmail: string;
  mentorName: string;
  seasonLabel: string;
  confirmUrl: string;
  deadlineLabel?: string | null;
  confirmationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base || !isSafeAppLink(input.confirmUrl, base)) {
    return { ok: false, skipped: false, reason: "Đường dẫn xác nhận không hợp lệ." };
  }

  const built = buildMentorConfirmationLinkEmail({
    mentorName: input.mentorName,
    seasonLabel: input.seasonLabel,
    confirmUrl: input.confirmUrl,
    deadlineLabel: input.deadlineLabel ?? null
  });

  return deliver(
    "mentor_confirmation_link",
    { ...built, to: input.toEmail },
    { table: "mentor_season_confirmations", id: input.confirmationId }
  );
}

/** Receipt for a public mentor/mentee application. */
export async function sendApplicationConfirmation(input: {
  toEmail: string;
  applicantName: string;
  role: "mentor" | "mentee";
  seasonLabel: string;
  applicationId: string;
  // ── main-only (claim-before-send). Giữ trường này khi merge stack. ─────────
  /** Dòng outbound_emails đã đặt chỗ trước; chỉ lượt gửi bù dùng tới. */
  claimedRowId?: string | null;
  /**
   * Mã link đặt lịch phỏng vấn riêng của đơn — chỉ đơn mentor trong đợt
   * phỏng vấn 1:1 mới có. Có mã thì thư xác nhận mang luôn nút "Chọn giờ
   * phỏng vấn"; thiếu base URL thì thư vẫn đi, chỉ vắng nút.
   */
  bookingToken?: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  const bookingLink =
    input.role === "mentor" && input.bookingToken && base
      ? interviewBookingUrl(base, input.bookingToken)
      : null;
  const built = buildApplicationConfirmationEmail({
    applicantName: input.applicantName,
    role: input.role,
    seasonLabel: input.seasonLabel,
    bookingUrl: bookingLink
  });

  // Ba lá thư khác nhau dùng chung một hàm dựng: mentee, mentor có nút chọn
  // giờ, và mentor chưa mở đặt lịch. Thân thư của hai bản mentor khác hẳn nhau
  // (nhánh `if (bookingUrl)`), nên chúng là hai mục sửa riêng.
  const slotId =
    input.role === "mentee"
      ? "mentee_application_confirmation"
      : bookingLink
        ? "mentor_application_confirmation"
        : "mentor_application_confirmation_no_booking";

  const message = await resolveAutomationEmail({
    slotId,
    values: {
      ten_nguoi_nhan: input.applicantName,
      mua: input.seasonLabel,
      link_dat_lich: bookingLink
    },
    fallback: built
  });

  return deliver(
    input.role === "mentor" ? "mentor_application_confirmation" : "mentee_application_confirmation",
    { ...built, ...message, to: input.toEmail },
    { table: "applications", id: input.applicationId },
    null,
    input.claimedRowId ?? null
  );
}

/**
 * Invite a mentor who agreed to score applications or interview, or send a
 * fresh password link to one who has never signed in.
 *
 * Same pipeline as the participant letter: the link is built HERE from the token
 * hash Supabase's `generateLink` returned, points at this application's own
 * /reset-password, and must pass the own-origin check. Supabase sends nothing —
 * when it sent the reviewer invite itself, a refusal left the operator with a
 * generic message and no trace of the reason.
 */
/**
 * Link đặt mật khẩu để đặt VÀO một thư khác (thư xác nhận lịch phỏng vấn cho mentor).
 * Cùng một cửa dựng link với thư mời reviewer: base URL thật của môi trường và
 * isSafeAppLink. Không dựng được link an toàn thì trả null — người gọi bỏ dòng link,
 * không gửi một link hỏng.
 */
export function passwordSetupUrl(input: { tokenHash: string; type: PasswordLinkType; requestOrigin?: string | null }): string | null {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  const url = base ? buildPasswordLinkUrl(base, { tokenHash: input.tokenHash, type: input.type }) : null;
  return base && url && isSafeAppLink(url, base) ? url : null;
}

export async function sendReviewerInvite(input: {
  toEmail: string;
  mentorName: string;
  seasonLabel: string;
  linkType: PasswordLinkType;
  tokenHash: string;
  participationRole: ParticipationRole;
  adminUserId?: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  const linkUrl = base ? buildPasswordLinkUrl(base, { tokenHash: input.tokenHash, type: input.linkType }) : null;
  const relation = input.adminUserId ? { table: "admin_users", id: input.adminUserId } : null;

  if (!base || !linkUrl || !isSafeAppLink(linkUrl, base)) {
    await logOutboundEmail({
      kind: "reviewer_invite",
      toEmail: String(input.toEmail ?? "").slice(0, 200),
      subject: reviewerInviteSubject(input.seasonLabel),
      status: "failed",
      error: "Không dựng được đường dẫn đặt mật khẩu",
      relation
    });
    return { ok: false, skipped: false, reason: "Không dựng được đường dẫn đặt mật khẩu." };
  }

  const built = buildReviewerInviteEmail({
    mentorName: input.mentorName,
    seasonLabel: input.seasonLabel,
    linkUrl,
    linkType: input.linkType,
    loginUrl: `${base}/login`,
    loginEmail: input.toEmail,
    participationRole: input.participationRole
  });

  const message = await resolveAutomationEmail({
    slotId: input.linkType === "recovery" ? "reviewer_invite_recovery" : "reviewer_invite_new",
    values: {
      ten_nguoi_nhan: input.mentorName,
      mua: input.seasonLabel,
      link_dat_mat_khau: linkUrl,
      link_dang_nhap: `${base}/login`,
      email_dang_nhap: input.toEmail
    },
    fallback: built
  });

  return deliver("reviewer_invite", { ...built, ...message, to: input.toEmail }, relation);
}

/**
 * Thư mời một người vào ban tổ chức, thay cho thư mặc định của Supabase.
 *
 * Dựng đường dẫn ở đây chứ không nhận từ nơi gọi: chỉ chỗ này biết base URL
 * thật của môi trường đang chạy, và chỉ chỗ này chạy `isSafeAppLink`. Một
 * đường dẫn sai host mà vẫn gửi đi là một lá thư mời người ta nhập mật khẩu
 * vào một trang không phải của mình.
 *
 * Link hỏng thì ghi sổ `failed` rồi dừng — không gửi thư không có link, vì thư
 * đó chỉ làm người nhận tưởng mình bỏ sót nút bấm.
 */
export async function sendStaffInvite(input: {
  toEmail: string;
  fullName: string;
  roleLabel: string;
  linkType: PasswordLinkType;
  tokenHash: string;
  adminUserId?: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  const linkUrl = base ? buildPasswordLinkUrl(base, { tokenHash: input.tokenHash, type: input.linkType }) : null;
  const relation = input.adminUserId ? { table: "admin_users", id: input.adminUserId } : null;

  if (!base || !linkUrl || !isSafeAppLink(linkUrl, base)) {
    await logOutboundEmail({
      kind: "staff_invite",
      toEmail: String(input.toEmail ?? "").slice(0, 200),
      subject: staffInviteSubject(),
      status: "failed",
      error: "Không dựng được đường dẫn đặt mật khẩu",
      relation
    });
    return { ok: false, skipped: false, reason: "Không dựng được đường dẫn đặt mật khẩu." };
  }

  const built = buildStaffInviteEmail({
    fullName: input.fullName,
    roleLabel: input.roleLabel,
    linkUrl,
    linkType: input.linkType,
    loginUrl: `${base}/login`,
    loginEmail: input.toEmail
  });

  const message = await resolveAutomationEmail({
    slotId: input.linkType === "recovery" ? "staff_invite_recovery" : "staff_invite_new",
    values: {
      ten_nguoi_nhan: input.fullName,
      vai_tro: input.roleLabel,
      link_dat_mat_khau: linkUrl,
      link_dang_nhap: `${base}/login`,
      email_dang_nhap: input.toEmail
    },
    fallback: built
  });

  return deliver("staff_invite", { ...built, ...message, to: input.toEmail }, relation);
}

/** Tell a reviewer that a batch of applications is waiting for them. */
export async function sendReviewBatchAssigned(input: {
  toEmail: string;
  reviewerName: string;
  seasonLabel: string;
  assignmentCount: number;
  dueLabel?: string | null;
  roleApplied?: string | null;
  assignmentBatchId?: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }

  const built = buildReviewBatchAssignedEmail({
    reviewerName: input.reviewerName,
    seasonLabel: input.seasonLabel,
    assignmentCount: input.assignmentCount,
    reviewsUrl: `${base}/reviews`,
    dueLabel: input.dueLabel ?? null,
    roleApplied: input.roleApplied ?? null
  });

  // Cùng phép chọn chữ với hàm dựng thư, không phải một bản đoán lại: gọi hồ sơ
  // mentor là "hồ sơ mentee" thì sai với đúng người đang cầm chúng.
  const role = String(input.roleApplied ?? "").trim().toLowerCase();
  const message = await resolveAutomationEmail({
    slotId: "review_batch_assigned",
    values: {
      ten_nguoi_nhan: input.reviewerName,
      mua: input.seasonLabel,
      so_ho_so: Math.max(0, Math.floor(Number(input.assignmentCount) || 0)),
      loai_ho_so: role === "mentor" || role === "mentee" ? `hồ sơ ${role}` : "hồ sơ",
      link_cham_diem: `${base}/reviews`,
      han_cham: input.dueLabel ?? null
    },
    fallback: built
  });

  return deliver(
    "review_batch_assigned",
    { ...built, ...message, to: input.toEmail },
    input.assignmentBatchId ? { table: "review_assignment_batches", id: input.assignmentBatchId } : null
  );
}

/**
 * Một mentor vừa đặt lịch phỏng vấn — báo cho interviewer của slot đó.
 * Both this and sendInterviewInvite use the `interview_scheduled` kind; the
 * related_table distinguishes the interviewer's copy (a review row) from the
 * candidate's copy (their application). Bản gửi hộp thư ban tổ chức dùng lại
 * đúng hàm này với `reviewId: null` + `applicationId` — cùng nội dung, khác
 * người nhận và khác dòng liên quan trong sổ thư.
 */
export async function sendInterviewSchedule(input: {
  toEmail: string;
  interviewerName: string;
  seasonLabel: string;
  slotLabel: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone?: string | null;
  reviewId?: string | null;
  applicationId?: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }

  // Mở THẲNG vào phiếu phỏng vấn của đúng buổi hẹn này — không phải trang
  // danh sách /reviews. `reviewId` là phiếu vam098/vam099 vừa tạo cho chính
  // interviewer (luôn có với bản gửi interviewer); bản CC ban tổ chức không
  // có phiếu đó nên mở thẳng trang đơn ứng tuyển. Cố ý tách khỏi logic
  // related_table bên dưới: đổi target trong thân thư không được kéo theo đổi
  // outbound_emails.related_table, nơi trang Vận hành → Mail chỉ vẽ nút "Mở
  // đơn" cho related_table = 'applications'.
  const applicationLink = input.reviewId
    ? `${base}/reviews/${input.reviewId}`
    : input.applicationId
      ? `${base}/applications/${input.applicationId}`
      : `${base}/reviews`;

  const built = buildInterviewScheduleEmail({
    interviewerName: input.interviewerName,
    seasonLabel: input.seasonLabel,
    slotLabel: input.slotLabel,
    candidateName: input.candidateName,
    candidateEmail: input.candidateEmail,
    candidatePhone: input.candidatePhone ?? null,
    applicationLink,
    hotlineZalo: HOTLINE_ZALO
  });

  const message = await resolveAutomationEmail({
    slotId: "interview_scheduled_interviewer",
    values: {
      ten_nguoi_nhan: input.interviewerName,
      mua: input.seasonLabel,
      khung_gio: input.slotLabel,
      ten_ung_vien: input.candidateName,
      email_ung_vien: input.candidateEmail,
      sdt_ung_vien: input.candidatePhone ?? null,
      link_cham_diem: applicationLink,
      zalo_ho_tro: HOTLINE_ZALO
    },
    fallback: built
  });

  return deliver(
    "interview_scheduled",
    { ...built, ...message, to: input.toEmail },
    input.reviewId
      ? { table: "application_reviews", id: input.reviewId }
      : input.applicationId
        ? { table: "applications", id: input.applicationId }
        : null
  );
}

/** Thư xác nhận buổi hẹn cho chính mentor vừa đặt lịch. */
export async function sendInterviewInvite(input: {
  toEmail: string;
  candidateName: string;
  seasonLabel: string;
  slotLabel: string;
  interviewerName: string;
  interviewerEmail: string;
  interviewerPhone?: string | null;
  /** Mã link riêng của đơn — đường dẫn quản lý lịch dựng TẠI ĐÂY từ base của app. */
  bookingToken: string;
  applicationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }

  const built = buildInterviewInviteEmail({
    candidateName: input.candidateName,
    seasonLabel: input.seasonLabel,
    slotLabel: input.slotLabel,
    interviewerName: input.interviewerName,
    interviewerEmail: input.interviewerEmail,
    interviewerPhone: input.interviewerPhone ?? null,
    manageUrl: interviewBookingUrl(base, input.bookingToken),
    hotlineZalo: HOTLINE_ZALO
  });

  const message = await resolveAutomationEmail({
    slotId: "interview_scheduled_candidate",
    values: {
      ten_nguoi_nhan: input.candidateName,
      mua: input.seasonLabel,
      khung_gio: input.slotLabel,
      ten_nguoi_trao_doi: input.interviewerName,
      email_nguoi_trao_doi: input.interviewerEmail,
      sdt_nguoi_trao_doi: input.interviewerPhone ?? null,
      link_doi_lich: interviewBookingUrl(base, input.bookingToken),
      zalo_ho_tro: HOTLINE_ZALO
    },
    fallback: built
  });

  return deliver(
    "interview_scheduled",
    { ...built, ...message, to: input.toEmail },
    { table: "applications", id: input.applicationId }
  );
}

/**
 * Thư mời mentor mới tự chọn giờ phỏng vấn, và các thư nhắc 3-6-9 ngày.
 *
 * Đường dẫn đặt lịch dựng tại đây từ base của chính app — không nhận URL từ
 * ngoài, nên không cần isSafeAppLink. `ccBtc` bật ở lượt nhắc thứ ba: ban tổ
 * chức được CC để biết mentor nào đã im lặng chín ngày.
 */
export async function sendInterviewSlotInvite(input: {
  toEmail: string;
  candidateName: string;
  seasonLabel: string;
  bookingToken: string;
  reminderNumber: number;
  windowEndLabel: string;
  ccBtc: boolean;
  applicationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }

  const built = buildInterviewSlotInviteEmail({
    candidateName: input.candidateName,
    seasonLabel: input.seasonLabel,
    bookingUrl: interviewBookingUrl(base, input.bookingToken),
    reminderNumber: input.reminderNumber,
    windowEndLabel: input.windowEndLabel,
    hotlineZalo: HOTLINE_ZALO
  });

  // Thư mời đầu và thư nhắc là hai mục sửa riêng: hàm dựng thư đổi cả tiêu đề
  // lẫn đoạn mở theo `reminderNumber`, nên gộp chúng làm một là sửa bản này thì
  // bản kia âm thầm vẫn là câu chữ cũ.
  const reminder = Math.max(0, Math.floor(Number(input.reminderNumber) || 0));
  const message = await resolveAutomationEmail({
    slotId: reminder > 0 ? "interview_slot_reminder" : "interview_slot_invite",
    values: {
      ten_nguoi_nhan: input.candidateName,
      mua: input.seasonLabel,
      lan_nhac: reminder > 0 ? reminder : null,
      link_dat_lich: interviewBookingUrl(base, input.bookingToken),
      han_chot: input.windowEndLabel,
      zalo_ho_tro: HOTLINE_ZALO
    },
    fallback: built
  });

  return deliver(
    "interview_slot_invite",
    { ...built, ...message, to: input.toEmail, ...(input.ccBtc ? { cc: [BTC_EMAIL] } : {}) },
    { table: "applications", id: input.applicationId }
  );
}

/** Thư báo huỷ một buổi phỏng vấn — gọi hai lần, một cho mỗi bên. */
export async function sendInterviewSlotCancelled(input: {
  toEmail: string;
  audience: "candidate" | "interviewer";
  recipientName: string;
  otherPartyName: string;
  slotLabel: string;
  cancelledByLabel: string;
  /** Chỉ bản gửi mentor mới cần: mã link riêng để đặt lại. */
  bookingToken?: string | null;
  applicationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);

  const rebookUrl =
    input.audience === "candidate" && input.bookingToken && base
      ? interviewBookingUrl(base, input.bookingToken)
      : null;

  const built = buildInterviewSlotCancelledEmail({
    audience: input.audience,
    recipientName: input.recipientName,
    otherPartyName: input.otherPartyName,
    slotLabel: input.slotLabel,
    cancelledByLabel: input.cancelledByLabel,
    rebookUrl,
    hotlineZalo: HOTLINE_ZALO
  });

  const message = await resolveAutomationEmail({
    slotId:
      input.audience === "candidate"
        ? "interview_slot_cancelled_candidate"
        : "interview_slot_cancelled_interviewer",
    values: {
      ten_nguoi_nhan: input.recipientName,
      khung_gio: input.slotLabel,
      nguoi_huy: input.cancelledByLabel,
      zalo_ho_tro: HOTLINE_ZALO,
      // Mỗi bản chỉ dùng một trong hai ô này; ô của bản kia để null cũng không
      // sao, vì nội dung đã lưu của bản này không nhắc tới nó.
      ten_nguoi_trao_doi: input.audience === "candidate" ? input.otherPartyName : null,
      ten_ung_vien: input.audience === "interviewer" ? input.otherPartyName : null,
      link_dat_lai: rebookUrl
    },
    fallback: built
  });

  return deliver(
    "interview_slot_cancelled",
    { ...built, ...message, to: input.toEmail },
    { table: "applications", id: input.applicationId }
  );
}

/**
 * Send a message built from an APPROVED template.
 *
 * The subject and body arrive already rendered — placeholders filled, checked
 * for leftovers — from lib/post-match-emails.ts. This function only turns the
 * text into the HTML half and records the attempt against its batch.
 *
 * It is the only sender whose words are not fixed in code, which is exactly
 * why the template it comes from has to be approved by a person first.
 */
// ── main-only (thư mời vòng phỏng vấn). Giữ hàm này khi merge stack. ────────
/**
 * Báo ứng viên đã qua vòng hồ sơ và được mời phỏng vấn.
 *
 * Tách khỏi `sendInterviewInvite` vì hai thời điểm khác nhau: hàm kia báo một
 * buổi đã có giờ, hàm này báo vừa vào vòng. Trên main chưa có chỗ lưu giờ nên
 * hàm kia hiện không có người gọi.
 */
export async function sendInterviewRoundInvite(input: {
  toEmail: string;
  candidateName: string;
  seasonLabel: string;
  applicationId: string;
}): Promise<SendEmailResult> {
  const built = buildInterviewRoundInviteEmail({
    candidateName: input.candidateName,
    seasonLabel: input.seasonLabel
  });

  const message = await resolveAutomationEmail({
    slotId: "interview_round_invite",
    values: { ten_nguoi_nhan: input.candidateName, mua: input.seasonLabel },
    fallback: built
  });

  return deliver(
    "interview_round_invite",
    { ...built, ...message, to: input.toEmail },
    { table: "applications", id: input.applicationId }
  );
}

/**
 * Thư mời mentee chọn ca phỏng vấn, kèm link riêng.
 *
 * Đường dẫn dựng TẠI ĐÂY từ base của chính app và mã của đơn — không nhận URL
 * từ ngoài, nên một lá thư không thể bị dùng để mang một đường dẫn lạ.
 *
 * Người gọi duy nhất là bộ gửi thư mời (lib/mentee-invite-dispatch.ts), vốn
 * chia lô và dừng khi chạm trần thư trong ngày. `providerStatus` được trả lên
 * nguyên vẹn để nó biết khi nào phải dừng.
 */
export async function sendMenteeSessionInvite(input: {
  toEmail: string;
  candidateName: string;
  seasonLabel: string;
  interviewDaysLabel: string;
  deadlineLabel: string;
  bookingToken: string;
  applicationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }
  const link = menteeBookingUrl(base, input.bookingToken);

  const built = buildMenteeSessionInviteEmail({
    candidateName: input.candidateName,
    seasonLabel: input.seasonLabel,
    interviewDaysLabel: input.interviewDaysLabel,
    bookingUrl: link,
    deadlineLabel: input.deadlineLabel,
    hotlineZalo: HOTLINE_ZALO
  });

  const message = await resolveAutomationEmail({
    slotId: "mentee_session_invite",
    values: {
      ten_nguoi_nhan: input.candidateName,
      mua: input.seasonLabel,
      ngay_phong_van: input.interviewDaysLabel,
      link_dat_ca: link,
      han_chon_ca: input.deadlineLabel,
      zalo_ho_tro: HOTLINE_ZALO
    },
    fallback: built
  });

  return deliver(
    "mentee_session_invite",
    { ...built, ...message, to: input.toEmail },
    { table: "applications", id: input.applicationId }
  );
}

/**
 * Thư báo mở lại chọn ca (xem buildMenteeSessionReopenEmail). Cùng loại sổ thư với
 * thư mời — cùng một việc "mời chọn ca", và không phải nới ràng buộc loại thư.
 *
 * bookingToken = null là bản GỬI THỬ cho BTC: đường dẫn thay bằng một câu giữ chỗ,
 * để link riêng của một mentee thật không nằm trong hộp thư người khác.
 */
export async function sendMenteeSessionReopen(input: {
  toEmail: string;
  candidateName: string;
  seasonLabel: string;
  interviewDaysLabel: string;
  deadlineLabel: string;
  bookingToken: string | null;
  applicationId: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  let link = "(đường dẫn riêng của từng bạn — chỉ có trong thư thật)";
  if (input.bookingToken) {
    const base = resolveEmailBaseUrl(input.requestOrigin);
    if (!base) {
      return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
    }
    link = menteeBookingUrl(base, input.bookingToken);
  }

  const built = buildMenteeSessionReopenEmail({
    candidateName: input.candidateName,
    seasonLabel: input.seasonLabel,
    interviewDaysLabel: input.interviewDaysLabel,
    bookingUrl: link,
    deadlineLabel: input.deadlineLabel,
    hotlineZalo: HOTLINE_ZALO
  });

  return deliver(
    "mentee_session_invite",
    { ...built, to: input.toEmail },
    input.applicationId ? { table: "applications", id: input.applicationId } : null
  );
}

/**
 * Thư mời mentor chọn mentee ở Vòng 2 (BTC 07/10/2026). Đường dẫn dựng từ token ở máy chủ.
 * `token = null` là bản GỬI THỬ cho BTC: đường dẫn thay bằng một câu giữ chỗ, không link
 * thật nào rời khỏi hệ thống.
 */
export async function sendMatchingRound2Invite(input: {
  toEmail: string;
  mentorName: string;
  seasonLabel: string;
  groupLabel: string;
  slots: number;
  opensLabel: string;
  deadlineLabel: string;
  waveNote: string;
  token: string | null;
  linkId: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  let link = "(đường dẫn riêng của từng mentor — chỉ có trong thư thật)";
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (input.token) {
    if (!base) {
      return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
    }
    link = mentorPickUrl(base, input.token);
  }
  const values = {
    ten_nguoi_nhan: input.mentorName,
    mua: input.seasonLabel,
    ghi_chu_dot: input.waveNote,
    nhom_nganh: input.groupLabel,
    so_cho: String(input.slots),
    link_chon_mentee: link,
    gio_mo: input.opensLabel,
    han_chon: input.deadlineLabel,
    zalo_ho_tro: HOTLINE_ZALO,
    // Hướng dẫn là đường dẫn công khai, giống nhau cho mọi mentor — thư thử cũng mang link thật.
    // Bỏ link video khỏi thư (BTC 15/10/2026); video vẫn ở kênh YouTube.
    link_file_huong_dan: base ? round2GuidePdfUrl(base) : ""
  };
  const built = buildMatchingRound2InviteEmail({
    mentorName: values.ten_nguoi_nhan,
    seasonLabel: values.mua,
    waveNote: values.ghi_chu_dot,
    groupLabel: values.nhom_nganh,
    slotsLabel: values.so_cho,
    pickUrl: link,
    opensLabel: values.gio_mo,
    deadlineLabel: values.han_chon,
    hotlineZalo: HOTLINE_ZALO,
    guidePdfUrl: values.link_file_huong_dan,
    timelineImageCid: VONG2_TIMELINE_CID
  });
  const message = await resolveAutomationEmail({ slotId: "matching_round2_invite", values, fallback: built });
  // Hình timeline Mùa 12 (BTC 15/10/2026) nhúng trong thân thư qua cid; thư thử cũng mang hình.
  const outgoing = {
    ...built,
    ...message,
    to: input.toEmail,
    attachments: [
      { filename: "timeline-ueh-mentoring-mua-12.jpg", contentBase64: VONG2_TIMELINE_JPEG_BASE64, contentId: VONG2_TIMELINE_CID, contentType: "image/jpeg" }
    ]
  };
  // Thư thử (không có mã) phải ghi rõ là thư thử và không để lại nút trông như bấm được. Tiêu đề kèm
  // giờ gửi: các thư thử cùng tiêu đề bị Gmail gom vào một cuộc trò chuyện và ẩn phần cuối thư sau
  // nút "•••" — đúng chỗ hình timeline và link PDF — nên BTC tưởng thư thiếu (15/10/2026).
  const testMail = input.token ? null : markAsTestEmail(outgoing, link);
  return deliver(
    "matching_round2_invite",
    testMail ? { ...testMail, subject: `${testMail.subject} (gửi lúc ${formatDateTime(new Date().toISOString())})` } : outgoing,
    input.linkId ? { table: "matching_round2_links", id: input.linkId } : null
  );
}

/**
 * Thư NHẮC mentor chưa chọn mentee (BTC 16/10/2026). Dùng lại đúng đường dẫn đã gửi ở thư mời: `token`
 * là mã của link cũ, KHÔNG sinh mã mới. Ghi sổ theo link (related matching_round2_links) để đếm được ai
 * đã được nhắc gần đây. Không qua mẫu BTC sửa được: BTC đọc thư qua "Gửi thử cho tôi" trước khi gửi thật.
 */
export async function sendMatchingRound2Reminder(input: {
  toEmail: string;
  mentorName: string;
  seasonLabel: string;
  slots: number;
  waitingMentees: number | null;
  deadlineLabel: string;
  token: string | null;
  linkId: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  let link = "(đường dẫn riêng của từng mentor — chỉ có trong thư thật)";
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (input.token) {
    if (!base) {
      return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
    }
    link = mentorPickUrl(base, input.token);
  }
  const built = buildMatchingRound2ReminderEmail({
    mentorName: input.mentorName,
    seasonLabel: input.seasonLabel,
    slotsLabel: String(input.slots),
    waitingMentees: input.waitingMentees,
    pickUrl: link,
    deadlineLabel: input.deadlineLabel,
    hotlineZalo: HOTLINE_ZALO,
    guidePdfUrl: base ? round2GuidePdfUrl(base) : ""
  });
  const outgoing = { ...built, to: input.toEmail };
  // Thư thử: ghi rõ là thư thử, không để nút trông như bấm được; tiêu đề kèm giờ gửi để Gmail không gom
  // các thư thử cùng tiêu đề vào một cuộc trò chuyện rồi ẩn phần cuối thư (15/10/2026).
  const testMail = input.token ? null : markAsTestEmail(outgoing, link);
  return deliver(
    "matching_round2_reminder",
    testMail ? { ...testMail, subject: `${testMail.subject} (gửi lúc ${formatDateTime(new Date().toISOString())})` } : outgoing,
    input.linkId ? { table: "matching_round2_links", id: input.linkId } : null
  );
}

/** Câu giữ chỗ cho link hồ sơ trong thư thử: không link thật nào rời hệ thống. */
const MATCH_RESULT_TEST_LINK = "(đường dẫn hồ sơ riêng của từng người — chỉ có trong thư thật)";
/** Thư thử khi file Handbook chưa có trên VAM OS: câu giữ chỗ, không bấm được. Thư thật bắt buộc có file. */
const MATCH_RESULT_HANDBOOK_PENDING = "(Handbook đang được cập nhật trên VAM OS)";

/** Link Handbook trên VAM OS (lib/handbook.ts); thư thử dùng câu giữ chỗ khi file chưa có. */
function matchResultHandbook(role: "mentor" | "mentee", test: boolean, requestOrigin?: string | null): string | null {
  const base = resolveEmailBaseUrl(requestOrigin);
  const url = base ? handbookUrl(base, role) : null;
  return url ?? (test ? MATCH_RESULT_HANDBOOK_PENDING : null);
}

/**
 * Link hồ sơ cho từng mã; mọi mã null là thư thử (câu giữ chỗ). Lẫn lộn có mã và không mã là lỗi của
 * nơi gọi — không gửi một thư mà một nửa link là câu giữ chỗ.
 */
function matchResultProfileUrls(tokens: ReadonlyArray<string | null>, requestOrigin?: string | null) {
  if (tokens.every((t) => !t)) return { ok: true as const, test: true, urls: tokens.map(() => MATCH_RESULT_TEST_LINK) };
  if (tokens.some((t) => !t)) return { ok: false as const, reason: "Thiếu mã link hồ sơ." };
  const base = resolveEmailBaseUrl(requestOrigin);
  if (!base) return { ok: false as const, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  return { ok: true as const, test: false, urls: tokens.map((t) => profileLinkUrl(base, String(t))) };
}

function matchResultOutgoing(built: EmailMessage & { to: string }, toEmail: string, test: boolean, testFor?: string | null) {
  const outgoing = { ...built, to: toEmail };
  if (!test) return outgoing;
  // Thư thử: ghi rõ là thư thử, gỡ href của mọi link hồ sơ; tiêu đề kèm người nhận thật và giờ gửi để
  // Gmail không gom các thư thử cùng tiêu đề vào một cuộc trò chuyện rồi ẩn phần cuối thư (15/10/2026) —
  // gửi thử một nhóm mentor là 2–4 thư cùng tiêu đề trong cùng một phút.
  const marked = markAsTestEmail(outgoing, MATCH_RESULT_TEST_LINK);
  const testMail = { ...marked, html: marked.html.split(`href="${MATCH_RESULT_HANDBOOK_PENDING}"`).join("") };
  const label = testFor ? ` — bản gửi ${testFor}` : "";
  return { ...testMail, subject: `${testMail.subject}${label} (gửi lúc ${formatDateTime(new Date().toISOString())})` };
}

/**
 * Thư kết quả ghép cặp gửi MENTEE (BTC 22/10/2026), mang link hồ sơ mentor. `mentorToken` null là thư thử
 * cho BTC. Ghi sổ theo dòng match_result_notices. Không qua mẫu BTC sửa được: chữ nguyên văn Doc BTC đã
 * chốt, BTC đọc qua "Gửi thử cho tôi" trước khi gửi thật.
 */
export async function sendMatchResultMentee(input: {
  toEmail: string;
  menteeName: string;
  mentorName: string;
  mentorToken: string | null;
  kickoffRegisterUrl: string | null;
  noticeId: string | null;
  requestOrigin?: string | null;
  /** Thư thử: ghi người nhận thật vào tiêu đề (gửi thử một nhóm mentor). */
  testFor?: string | null;
}): Promise<SendEmailResult> {
  const links = matchResultProfileUrls([input.mentorToken], input.requestOrigin);
  if (!links.ok) return { ok: false, skipped: false, reason: links.reason };
  const handbookUrl = matchResultHandbook("mentee", links.test, input.requestOrigin);
  if (!handbookUrl) return { ok: false, skipped: false, reason: "Chưa có file Handbook mentee trên VAM OS." };
  const built = buildMatchResultMenteeEmail({
    menteeName: input.menteeName,
    mentorName: input.mentorName,
    mentorProfileUrl: links.urls[0],
    handbookUrl,
    kickoffRegisterUrl: input.kickoffRegisterUrl
  });
  return deliver(
    "mentee_mentor_intro",
    matchResultOutgoing(built, input.toEmail, links.test, input.testFor),
    input.noticeId ? { table: "match_result_notices", id: input.noticeId } : null
  );
}

/** Thư kết quả ghép cặp gửi MENTOR, một link hồ sơ cho mỗi mentee. Mọi mã null là thư thử. */
export async function sendMatchResultMentor(input: {
  toEmail: string;
  mentorName: string;
  mentees: ReadonlyArray<{ name: string; token: string | null }>;
  kickoffRegisterUrl: string | null;
  noticeId: string | null;
  requestOrigin?: string | null;
  /** Thư thử: ghi người nhận thật vào tiêu đề (gửi thử một nhóm mentor). */
  testFor?: string | null;
}): Promise<SendEmailResult> {
  if (!input.mentees.length) return { ok: false, skipped: false, reason: "Mentor chưa có mentee nào." };
  const links = matchResultProfileUrls(input.mentees.map((m) => m.token), input.requestOrigin);
  if (!links.ok) return { ok: false, skipped: false, reason: links.reason };
  const handbookUrl = matchResultHandbook("mentor", links.test, input.requestOrigin);
  if (!handbookUrl) return { ok: false, skipped: false, reason: "Chưa có file Handbook mentor trên VAM OS." };
  const built = buildMatchResultMentorEmail({
    mentorName: input.mentorName,
    mentees: input.mentees.map((m, i) => ({ name: m.name, profileUrl: links.urls[i] })),
    handbookUrl,
    kickoffRegisterUrl: input.kickoffRegisterUrl
  });
  return deliver(
    "mentor_mentee_package",
    matchResultOutgoing(built, input.toEmail, links.test, input.testFor),
    input.noticeId ? { table: "match_result_notices", id: input.noticeId } : null
  );
}

/**
 * Thư "MATCHING SAU 15/11" gửi MENTEE của mentor còn phải dự Training 15/11 (BTC 23/10/2026). Không có link
 * hồ sơ nào, nên thư thử phải nói rõ bằng cờ `test` — không suy ra được từ mã như thư thường. Cùng loại
 * thư và cùng sổ thư với thư thường; dòng thông báo là dòng loại "special".
 */
export async function sendMatchResultMenteeLate(input: {
  toEmail: string;
  menteeName: string;
  kickoffRegisterUrl: string | null;
  noticeId: string | null;
  requestOrigin?: string | null;
  test: boolean;
  testFor?: string | null;
}): Promise<SendEmailResult> {
  if (!input.test && !input.noticeId) return { ok: false, skipped: false, reason: "Thiếu dòng thông báo." };
  const handbookUrl = matchResultHandbook("mentee", input.test, input.requestOrigin);
  if (!handbookUrl) return { ok: false, skipped: false, reason: "Chưa có file Handbook mentee trên VAM OS." };
  const built = buildMatchResultMenteeLateEmail({ menteeName: input.menteeName, handbookUrl, kickoffRegisterUrl: input.kickoffRegisterUrl });
  return deliver(
    "mentee_mentor_intro",
    matchResultOutgoing(built, input.toEmail, input.test, input.testFor),
    input.noticeId ? { table: "match_result_notices", id: input.noticeId } : null
  );
}

/** Thư "MATCHING SAU 15/11" gửi MENTOR còn phải dự Training 15/11: chỉ họ tên mentee, không link hồ sơ. */
export async function sendMatchResultMentorLate(input: {
  toEmail: string;
  mentorName: string;
  menteeNames: readonly string[];
  kickoffRegisterUrl: string | null;
  noticeId: string | null;
  requestOrigin?: string | null;
  test: boolean;
  testFor?: string | null;
}): Promise<SendEmailResult> {
  if (!input.menteeNames.length) return { ok: false, skipped: false, reason: "Mentor chưa có mentee nào." };
  if (!input.test && !input.noticeId) return { ok: false, skipped: false, reason: "Thiếu dòng thông báo." };
  const handbookUrl = matchResultHandbook("mentor", input.test, input.requestOrigin);
  if (!handbookUrl) return { ok: false, skipped: false, reason: "Chưa có file Handbook mentor trên VAM OS." };
  const built = buildMatchResultMentorLateEmail({
    mentorName: input.mentorName,
    menteeNames: input.menteeNames,
    handbookUrl,
    kickoffRegisterUrl: input.kickoffRegisterUrl
  });
  return deliver(
    "mentor_mentee_package",
    matchResultOutgoing(built, input.toEmail, input.test, input.testFor),
    input.noticeId ? { table: "match_result_notices", id: input.noticeId } : null
  );
}

/**
 * Thư mời một bạn Support team xác nhận tham gia mentee (đặc cách). `token` null là thư
 * thử gửi cho chính BTC: đường dẫn là câu giữ chỗ, không link thật nào rời hệ thống.
 */
export async function sendMenteeExemptionConfirm(input: {
  toEmail: string;
  recipientName: string;
  seasonLabel: string;
  token: string | null;
  exemptionId: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  let link = "(đường dẫn riêng của từng người — chỉ có trong thư thật)";
  if (input.token) {
    const base = resolveEmailBaseUrl(input.requestOrigin);
    if (!base) {
      return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
    }
    link = menteeConfirmUrl(base, input.token);
  }
  const values = {
    ten_nguoi_nhan: input.recipientName,
    mua: input.seasonLabel,
    link_xac_nhan: link,
    zalo_ho_tro: HOTLINE_ZALO
  };
  const built = buildMenteeExemptionConfirmEmail({
    recipientName: values.ten_nguoi_nhan,
    seasonLabel: values.mua,
    confirmUrl: link,
    hotlineZalo: HOTLINE_ZALO
  });
  const message = await resolveAutomationEmail({ slotId: "mentee_exemption_confirm", values, fallback: built });
  const outgoing = { ...built, ...message, to: input.toEmail };
  return deliver(
    "mentee_exemption_confirm",
    // Thư thử (không có mã) phải ghi rõ là thư thử và không để lại nút trông như bấm được.
    input.token ? outgoing : markAsTestEmail(outgoing, link),
    input.exemptionId ? { table: "mentee_exemptions", id: input.exemptionId } : null
  );
}

/**
 * Thư tự động sau khi gửi form tùy chỉnh (BTC 15/10/2026). Ghi sổ theo FORM (related custom_forms)
 * để đếm được trần thư tự động của từng form. Hạn mức kiểm ở lib/custom-forms.ts trước khi gọi.
 */
export async function sendCustomFormReceipt(input: {
  toEmail: string;
  formId: string;
  formTitle: string;
  subject: string;
  body: string;
  test?: boolean;
}): Promise<SendEmailResult> {
  const built = buildCustomFormReceiptEmail({ formTitle: input.formTitle, subject: input.subject, body: input.body, test: input.test });
  return deliver("custom_form_receipt", { ...built, to: input.toEmail }, { table: "custom_forms", id: input.formId });
}

/**
 * Câu trả lời của mentee gửi mentor (VAM00011). Ghi sổ theo DÒNG theo dõi để khi tiến trình chết giữa chừng,
 * lượt quét tra được đúng lá thư của dòng đó. Thư thử không có dòng theo dõi nên ghi theo form. Người nhận,
 * hạn mức, chống trùng do lib/custom-form-mentor.ts quyết định; hàm này chỉ dựng và gửi.
 */
export async function sendCustomFormMentorSubmission(input: {
  toEmail: string;
  sendId?: string | null;
  formId: string;
  formTitle: string;
  subject: string;
  body: string;
  menteeName: string;
  answers: Array<{ label: string; value: string }>;
  test?: boolean;
}): Promise<SendEmailResult> {
  const built = buildCustomFormMentorSubmissionEmail(input);
  const relation = input.sendId ? { table: "custom_form_mentor_sends", id: input.sendId } : { table: "custom_forms", id: input.formId };
  return deliver("custom_form_mentor_submission", { ...built, to: input.toEmail }, relation);
}

/**
 * Báo lỗi (27/10/2026): báo người gửi rằng ban xử lý cần họ bổ sung. Ghi sổ theo báo lỗi
 * (related bao_loi). Một câu hỏi một lá thư; người hỏi tự bấm nên không cần trần riêng ngoài trần chung.
 */
export async function sendBaoLoiHoiLai(input: {
  toEmail: string;
  recipientName: string;
  baoLoiId: string;
  ma: string;
  tieuDe: string;
  cauHoi: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  // Thiếu địa chỉ thì link thành `/bao-loi…`, trình đọc thư mở ra `http:///bao-loi…` (VAM00012). Người hỏi vẫn
  // còn pop-up trên VAM OS, nên thà không gửi còn hơn gửi một nút bấm không mở được.
  if (!base) return { ok: false, skipped: false, reason: "Chưa biết địa chỉ VAM OS để đặt link trong thư." };
  const replyUrl = `${base}/bao-loi?ticket=${encodeURIComponent(input.ma)}`;
  const built = buildBaoLoiHoiLaiEmail({ recipientName: input.recipientName, ma: input.ma, tieuDe: input.tieuDe, cauHoi: input.cauHoi, replyUrl });
  return deliver("bao_loi_hoi_lai", { ...built, to: input.toEmail }, { table: "bao_loi", id: input.baoLoiId });
}

/** Drop Case (VAM00066): báo người vừa được giao. Một lần giao một lá; thiếu địa chỉ gốc thì không gửi nút hỏng. */
export async function sendDropCaseAssigned(input: {
  toEmail: string;
  recipientName: string;
  caseId: string;
  matchId: string;
  mentorName: string;
  menteeName: string;
  han: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) return { ok: false, skipped: false, reason: "Chưa biết địa chỉ VAM OS để đặt link trong thư." };
  const built = buildDropCaseAssignedEmail({
    recipientName: input.recipientName,
    mentorName: input.mentorName,
    menteeName: input.menteeName,
    hanText: input.han ? formatDate(input.han) : null,
    caseUrl: `${base}/matches/${input.matchId}`
  });
  return deliver("drop_case_assigned", { ...built, to: input.toEmail }, { table: "drop_cases", id: input.caseId });
}

/** Thư xác nhận ca phỏng vấn của mentee — sau khi đặt, và sau khi đổi. */
export async function sendMenteeSessionConfirmed(input: {
  toEmail: string;
  candidateName: string;
  sessionLabel: string;
  venueLabel: string;
  bookingToken: string;
  applicationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }
  const link = menteeBookingUrl(base, input.bookingToken);

  const built = buildMenteeSessionConfirmedEmail({
    candidateName: input.candidateName,
    sessionLabel: input.sessionLabel,
    venueLabel: input.venueLabel,
    manageUrl: link,
    hotlineZalo: HOTLINE_ZALO
  });

  const message = await resolveAutomationEmail({
    slotId: "mentee_session_confirmed",
    values: {
      ten_nguoi_nhan: input.candidateName,
      ca_phong_van: input.sessionLabel,
      dia_diem: input.venueLabel,
      link_doi_ca: link,
      zalo_ho_tro: HOTLINE_ZALO
    },
    fallback: built
  });

  return deliver(
    "mentee_session_confirmed",
    { ...built, ...message, to: input.toEmail },
    { table: "applications", id: input.applicationId }
  );
}

export async function sendTemplatedEmail(input: {
  kind: EmailKind;
  toEmail: string;
  subject: string;
  body: string;
  relation?: EmailRelation | null;
  batchId?: string | null;
  /** Tệp đính kèm người gửi tải lên (Mail, VAM00037). Trống / thiếu thì thư đi y như trước. */
  attachments?: EmailAttachment[];
  /**
   * Thân thư HTML của mẫu soạn bằng trình thiết kế (VAM00038), ĐÃ LỌC và ĐÃ ĐIỀN ô cho người nhận này
   * (`renderTemplateHtml`). Có thì phần HTML dựng từ đây (lọc lần cuối + khung 600px); `body` vẫn là
   * phần chữ thuần. Thiếu / rỗng thì thư đi y như trước, HTML dựng từ chữ bằng `textToHtmlEmail`.
   */
  html?: string | null;
  /**
   * CC của riêng thư này (nhóm "Mentee chưa có recap": mentor của cặp). Thiếu / rỗng thì thư đi y
   * như trước. Địa chỉ hỏng bị bỏ, không làm hỏng cả lá thư gửi người nhận chính.
   */
  cc?: string[];
}): Promise<SendEmailResult> {
  const subject = String(input.subject ?? "").replace(/[\r\n]+/g, " ").trim();
  const body = String(input.body ?? "").trim();
  if (!subject || !body) {
    return { ok: false, skipped: false, reason: "Thư chưa có tiêu đề hoặc nội dung." };
  }
  const to = normalizeEmailAddress(input.toEmail);
  const cc = Array.from(
    new Set((input.cc ?? []).map((email) => normalizeEmailAddress(email)).filter((email): email is string => Boolean(email) && email !== to))
  );

  return deliver(
    input.kind,
    {
      to: input.toEmail,
      subject,
      text: body,
      html: laMauThietKe(input.html) ? dungThanThuHtml(input.html) : textToHtmlEmail(body),
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      ...(cc.length ? { cc } : {})
    },
    input.relation ?? null,
    input.batchId ?? null
  );
}

/**
 * Một thư kết quả ghép nhóm Cross Mentoring. Thân thư do renderCrossMail dựng ở máy chủ (đã thoát HTML); `mailId` là
 * dòng cross_group_mails đã xin chỗ, để lượt gửi bị ngắt còn tra lại được thư đã đi hay chưa.
 */
export async function sendCrossGroupMail(input: {
  role: "mentee" | "mentor";
  toEmail: string;
  mail: { subject: string; text: string; html: string };
  mailId: string;
}): Promise<SendEmailResult> {
  return deliver(
    input.role === "mentor" ? "cross_group_mentor" : "cross_group_mentee",
    { ...input.mail, to: input.toEmail },
    { table: "cross_group_mails", id: input.mailId }
  );
}

/**
 * Tell one organiser that a collection period has closed.
 *
 * `related` points at nothing: the reminder is about a date, not about a row.
 * The log line in `outbound_emails` is still written, so a missed reminder is
 * visible after the fact.
 */
export async function sendRecapPeriodReminder(input: {
  toEmail: string;
  recipientName: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base) {
    return { ok: false, skipped: false, reason: "Chưa cấu hình VAM_OS_PUBLIC_BASE_URL." };
  }

  const built = buildRecapPeriodReminderEmail({
    recipientName: input.recipientName,
    periodLabel: input.periodLabel,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    importUrl: `${base}/operations/recap-import`
  });

  return deliver("recap_period_reminder", { ...built, to: input.toEmail }, null);
}

/**
 * Hand somebody the account that has been waiting for them, or a new password
 * link for one they already hold.
 *
 * The link is built HERE, from the base URL and the token hash Supabase's
 * `generateLink` returned — never taken whole from a caller — and it must pass
 * the same own-origin check every other app link does. A token in a letter
 * that points at somebody else's host is a credential handed to a stranger.
 *
 * `claimedRowId` is the `queued` row the caller reserved before generating the
 * link. The result is written onto that row; when the link cannot be built the
 * row is closed as failed here, so it does not hold the person "in flight" for
 * fifteen minutes over a letter that never left.
 */
export async function sendParticipantInvite(input: {
  toEmail: string;
  recipientName: string;
  linkType: PasswordLinkType;
  tokenHash: string;
  personId: string;
  claimedRowId: string | null;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  const linkUrl = base ? buildPasswordLinkUrl(base, { tokenHash: input.tokenHash, type: input.linkType }) : null;
  const relation = { table: "people", id: input.personId };

  if (!base || !linkUrl || !isSafeAppLink(linkUrl, base)) {
    await logOutboundEmail({
      kind: PARTICIPANT_INVITE_EMAIL_KIND,
      toEmail: String(input.toEmail ?? "").slice(0, 200),
      subject: participantInviteSubject(input.linkType),
      status: "failed",
      error: "Không dựng được đường dẫn đặt mật khẩu",
      relation,
      claimedRowId: input.claimedRowId
    });
    return { ok: false, skipped: false, reason: "Không dựng được đường dẫn đặt mật khẩu." };
  }

  const built = buildParticipantInviteEmail({
    recipientName: input.recipientName,
    linkUrl,
    linkType: input.linkType,
    loginUrl: `${base}/login`,
    loginEmail: input.toEmail
  });

  const message = await resolveAutomationEmail({
    slotId: input.linkType === "recovery" ? "participant_invite_recovery" : "participant_invite_new",
    values: {
      ten_nguoi_nhan: input.recipientName,
      link_dat_mat_khau: linkUrl,
      link_dang_nhap: `${base}/login`,
      email_dang_nhap: input.toEmail
    },
    fallback: built
  });

  return deliver(
    PARTICIPANT_INVITE_EMAIL_KIND,
    { ...built, ...message, to: input.toEmail },
    relation,
    null,
    input.claimedRowId
  );
}

export type ParticipantInviteClaim =
  | { ok: true; claimId: string }
  | { ok: false; reason: "in_flight" | "error" };

/**
 * Reserve the send for one person BEFORE a link is generated.
 *
 * The partial unique index `outbound_emails_participant_invite_inflight_idx`
 * admits one `queued` row per person. A second operator pressing the same
 * button a second later gets 23505 here and stops — before a second link
 * silently kills the first one, and before a second letter goes out.
 */
export async function claimParticipantInviteSend(input: {
  personId: string;
  toEmail: string;
}): Promise<ParticipantInviteClaim> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false, reason: "error" };

  const { data, error } = await client
    .from("outbound_emails")
    .insert({
      kind: PARTICIPANT_INVITE_EMAIL_KIND,
      to_email: input.toEmail,
      subject: null,
      status: "queued",
      provider: configuredEmailProvider(),
      related_table: "people",
      related_id: input.personId
    })
    .select("id")
    .maybeSingle();

  if (error) {
    if ((error as { code?: string }).code === "23505") return { ok: false, reason: "in_flight" };
    console.error("[email] participant invite claim failed", { code: error.code, message: error.message });
    return { ok: false, reason: "error" };
  }
  if (!data?.id) return { ok: false, reason: "error" };
  return { ok: true, claimId: String(data.id) };
}

/**
 * Close a reservation whose send never happened.
 *
 * `.eq("status", "queued")`: a row that already carries a result is never
 * overwritten by a late release.
 */
export async function releaseOutboundEmailClaim(claimId: string, reason: string): Promise<void> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return;

  const { error } = await client
    .from("outbound_emails")
    .update({ status: "failed", error: String(reason ?? "").slice(0, 500) })
    .eq("id", claimId)
    .eq("status", "queued");

  if (error) {
    console.error("[email] participant invite claim release failed", { code: error.code, message: error.message });
  }
}

/**
 * Close reservations left behind by a run that was cut off mid-send.
 *
 * Such a row stays inside the unique index and would block that person from
 * ever being invited again.
 */
export async function expireStaleParticipantInviteClaims(nowMs: number): Promise<void> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return;

  const cutoff = new Date(nowMs - INVITE_CLAIM_STALE_MINUTES * 60_000).toISOString();
  const { error } = await client
    .from("outbound_emails")
    .update({ status: "failed", error: "Claim hết hạn (lượt gửi bị gián đoạn)" })
    .eq("kind", PARTICIPANT_INVITE_EMAIL_KIND)
    .eq("status", "queued")
    .lt("created_at", cutoff);

  if (error) {
    console.error("[email] participant invite stale claim sweep failed", { code: error.code, message: error.message });
  }
}

/**
 * Ask one mentor whether they can take a cross-mentoring session.
 *
 * The link is ours, so it goes through the same base-URL check the other app
 * links use: a token in a letter that points at somebody else's host is a
 * credential handed to a stranger.
 */
export async function sendCrossInvite(input: {
  toEmail: string;
  mentorName: string;
  fieldLabel: string;
  topic?: string | null;
  seasonLabel: string;
  respondUrl: string;
  deadlineLabel?: string | null;
  invitationId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);
  if (!base || !isSafeAppLink(input.respondUrl, base)) {
    return { ok: false, skipped: false, reason: "Đường dẫn trả lời không hợp lệ." };
  }

  const built = buildCrossInviteEmail({
    mentorName: input.mentorName,
    fieldLabel: input.fieldLabel,
    topic: input.topic ?? null,
    seasonLabel: input.seasonLabel,
    respondUrl: input.respondUrl,
    deadlineLabel: input.deadlineLabel ?? null
  });

  return deliver(
    "cross_invite",
    { ...built, to: input.toEmail },
    { table: "cross_invitations", id: input.invitationId }
  );
}

/** Tell a mentor the session is theirs. */
export async function sendCrossSelected(input: {
  toEmail: string;
  mentorName: string;
  fieldLabel: string;
  seasonLabel: string;
  timeLabel?: string | null;
  location?: string | null;
  invitationId: string;
}): Promise<SendEmailResult> {
  const built = buildCrossSelectedEmail({
    mentorName: input.mentorName,
    fieldLabel: input.fieldLabel,
    seasonLabel: input.seasonLabel,
    timeLabel: input.timeLabel ?? null,
    location: input.location ?? null
  });

  return deliver(
    "cross_selected",
    { ...built, to: input.toEmail },
    { table: "cross_invitations", id: input.invitationId }
  );
}

/** Tell a mentor the session went to somebody else. */
export async function sendCrossNotSelected(input: {
  toEmail: string;
  mentorName: string;
  fieldLabel: string;
  seasonLabel: string;
  invitationId: string;
}): Promise<SendEmailResult> {
  const built = buildCrossNotSelectedEmail({
    mentorName: input.mentorName,
    fieldLabel: input.fieldLabel,
    seasonLabel: input.seasonLabel
  });

  return deliver(
    "cross_not_selected",
    { ...built, to: input.toEmail },
    { table: "cross_invitations", id: input.invitationId }
  );
}

/** Tell the mentee their wish became a session. */
export async function sendCrossScheduled(input: {
  toEmail: string;
  menteeName: string;
  fieldLabel: string;
  timeLabel?: string | null;
  location?: string | null;
  registerUrl?: string | null;
  requestId: string;
  requestOrigin?: string | null;
}): Promise<SendEmailResult> {
  const base = resolveEmailBaseUrl(input.requestOrigin);

  // A registration link is optional here — the session may be scheduled before
  // the link is minted — but an unsafe one is dropped rather than sent.
  const registerUrl =
    input.registerUrl && base && isSafeAppLink(input.registerUrl, base) ? input.registerUrl : null;

  const built = buildCrossScheduledEmail({
    menteeName: input.menteeName,
    fieldLabel: input.fieldLabel,
    timeLabel: input.timeLabel ?? null,
    location: input.location ?? null,
    registerUrl
  });

  return deliver(
    "cross_scheduled",
    { ...built, to: input.toEmail },
    { table: "cross_requests", id: input.requestId }
  );
}

/**
 * Gửi vé tham dự cho một người vừa đăng ký sự kiện.
 *
 * Cố ý KHÔNG làm hỏng việc đăng ký khi gửi thư thất bại: người đó ĐÃ đăng ký,
 * chỗ ngồi đã giữ, và báo "đăng ký không thành công" vì một lỗi SMTP là nói
 * dối họ về điều quan trọng hơn. Thư hỏng để lại một dòng trong sổ thư đi, và
 * BTC gửi lại được từ trang sự kiện.
 */
/**
 * Gửi thư báo đổi lịch cho một người đang giữ vé.
 *
 * Ghi sổ gắn với dòng đăng ký, đúng như thư xác nhận: người vận hành tra một
 * địa chỉ trong Nhật ký gửi phải thấy đủ mọi thư đã đi tới họ về buổi này,
 * không phải mỗi thư đầu tiên.
 */
export async function sendEventScheduleChange(input: {
  toEmail: string;
  recipientName: string;
  eventName: string;
  whenLabel: string;
  previousWhenLabel?: string | null;
  placeLabel?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  ticketUrl?: string | null;
  shortCode?: string | null;
  registrationId: string;
}): Promise<SendEmailResult> {
  const built = buildEventScheduleChangeEmail(input);
  return deliver(
    "event_schedule_change",
    { ...built, to: input.toEmail },
    { table: "event_registrations", id: input.registrationId }
  );
}

export async function sendEventRegistrationConfirmation(input: {
  toEmail: string;
  recipientName: string;
  eventName: string;
  whenLabel: string;
  placeLabel?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  /** Null khi sự kiện không dùng mã QR check-in: thư không mang phần vé. */
  ticketUrl?: string | null;
  ticketCode?: string | null;
  shortCode?: string | null;
  qrPngBase64?: string | null;
  pendingApproval?: boolean;
  registrationId: string;
}): Promise<SendEmailResult> {
  const built = buildEventRegistrationConfirmationEmail(input);
  return deliver(
    "event_registration_confirmation",
    { ...built, to: input.toEmail },
    { table: "event_registrations", id: input.registrationId }
  );
}

/**
 * Gửi thư nhắc lịch cho một người đang giữ chỗ.
 *
 * Ghi sổ gắn với dòng đăng ký như thư xác nhận và thư đổi lịch, để tra một địa
 * chỉ trong Nhật ký gửi thấy đủ mọi thư đã đi tới họ về buổi này.
 */
export async function sendEventReminder(input: {
  toEmail: string;
  recipientName: string;
  eventName: string;
  whenLabel: string;
  placeLabel?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  description?: string | null;
  qrCheckin: boolean;
  ticketUrl?: string | null;
  ticketCode?: string | null;
  shortCode?: string | null;
  qrPngBase64?: string | null;
  pendingApproval?: boolean;
  registrationId: string;
}): Promise<SendEmailResult> {
  const built = buildEventReminderEmail(input);
  return deliver(
    "event_reminder",
    { ...built, to: input.toEmail },
    { table: "event_registrations", id: input.registrationId }
  );
}

/**
 * Thư khảo sát cuối buổi.
 *
 * Ghi sổ theo dòng ĐĂNG KÝ chứ không theo sự kiện, giống thư nhắc lịch: câu hỏi
 * hay gặp nhất sau đó là "người này đã nhận thư gì", và nó chỉ trả lời được khi
 * sổ thư trỏ về đúng một người.
 */
export async function sendEventSurvey(input: {
  toEmail: string;
  recipientName: string;
  eventName: string;
  impressionQuestion: string;
  question: string;
  trackingNotice: string;
  surveyUrl: string;
  deadlineLabel?: string | null;
  registrationId: string;
}): Promise<SendEmailResult> {
  const built = buildEventSurveyEmail(input);
  return deliver(
    "event_survey",
    { ...built, to: input.toEmail },
    { table: "event_registrations", id: input.registrationId }
  );
}
