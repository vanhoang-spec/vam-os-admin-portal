"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import {
  BULK_AUDIENCE_LABELS,
  RECIPIENT_ROLE_WORDS,
  buildRecipientValues,
  confirmBulkSend,
  type BulkRecipient,
  describeRunResult,
  resolveAudienceChoice
} from "@/lib/bulk-mail-core";
import { recipientKey, selectCustomRecipients } from "@/lib/bulk-mail-custom-core";
import { RECAP_AUDIENCE, countCcMentors } from "@/lib/bulk-mail-recap-core";
import {
  RECAP_NOTICE_AUDIENCE,
  RECAP_STATS_ELSEWHERE_MESSAGE,
  dropCrossDuplicates,
  filterByRecapStatus,
  includesMentee,
  includesMentor,
  mentorRecapTemplateProblem,
  parseRecapNoticeChoice,
  parseRecapRange,
  recapNoticeSignature,
  recapNoticeTemplateProblem,
  templateUsesRecapStats
} from "@/lib/bulk-mail-recap-notice-core";
import {
  EXTERNAL_CONFIRM_FIELD,
  EXTERNAL_FILE_FIELD,
  externalEntriesToText,
  isExternalRecipient,
  namelessExternals,
  parseExternalRecipientTable,
  templateUsesRecipientName,
  withExternalLabel
} from "@/lib/bulk-mail-external-core";
import { readEmailListXlsx } from "@/lib/ai/uploads";
import { ANH_XA_CHUA_BAT, dungDanhSachTuyChinh } from "@/lib/mail-danh-sach-tuy-chinh";
import { moTaTuFile } from "@/lib/mail-anh-xa-core";
import {
  createCustomEmailBatch,
  createEmailBatch,
  createNoRecapEmailBatch,
  createRecapNoticeEmailBatch,
  listBulkRecipients,
  listEmailBatches,
  listRecapNoticeRecipients,
  runEmailBatch,
  searchCustomListPeople
} from "@/lib/bulk-mail";
import {
  initialCustomListPreviewState,
  initialCustomListSearchState,
  initialExternalFileState,
  initialRecapNoticePreviewState,
  type BulkMailActionState,
  type CustomListPreviewState,
  type CustomListSearchState,
  type ExternalFileState,
  type RecapNoticePreviewState
} from "@/lib/bulk-mail-action-types";
import { getEmailTemplate, getMailSeason } from "@/lib/email-templates";
import { renderTemplate, renderTemplateHtml, sampleValues } from "@/lib/email-templates-core";
import { dungThanThuHtml, laMauThietKe, locHtmlThu } from "@/lib/mail-soan-thao-core";
import { normalizeEmailAddress, textToHtmlEmail } from "@/lib/email-core";
import { toVietnamDateInput } from "@/lib/event-datetime";
import { sendTemplatedEmail } from "@/lib/email";
import { canSendBulkEmail } from "@/lib/permissions";
import { MAIL_DINH_KEM_FIELD, docTepTuForm, type TepDaKiem, type TepKhaiBao } from "@/lib/mail-dinh-kem-core";
import { boTepDaTai, capLinkTaiTep, dinhKemChoThuThu, ganTepVaoLo, kiemTepDaTai, type LinkTaiTep } from "@/lib/mail-dinh-kem";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";

function fail(message: string): BulkMailActionState {
  return { ok: false, message, batchId: null, problems: [] };
}

/**
 * Tiến độ của một lần chạy, để nút "Gửi tiếp tới hết" biết còn đi tiếp hay phải dừng.
 *
 * `processed` chỉ đếm lá ĐÃ GHI SỔ (gửi, bị chặn, lỗi nhà cung cấp). Lá lỗi điền ô không ghi sổ và
 * sẽ quay lại ở lần sau — đếm nó là "tiến được" thì vòng tự gửi chạy rỗng trên cùng nhóm lỗi.
 */
function runProgress(run: {
  sent: number;
  failed: number;
  skipped: number;
  remaining: number;
  rateLimited?: boolean;
  fillFailed?: number;
  providerTrouble?: boolean;
  configBlocked?: boolean;
}) {
  return {
    remaining: run.remaining,
    processed: Math.max(0, run.sent + run.skipped + run.failed - (run.fillFailed ?? 0)),
    ...(run.rateLimited ? { rateLimited: true } : {}),
    ...(run.providerTrouble ? { providerTrouble: true } : {}),
    ...(run.configBlocked ? { configBlocked: true } : {})
  };
}

async function authorize(): Promise<
  | { ok: true; adminUserId: string; adminEmail: string; seasonId: string; seasonCode: string }
  | { ok: false; state: BulkMailActionState }
> {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser?.id) return { ok: false, state: fail("Bạn chưa đăng nhập.") };
  if (!canSendBulkEmail(adminUser.role)) {
    return {
      ok: false,
      state: fail("Bạn không có quyền gửi thư hàng loạt. Chỉ quản trị viên gửi được.")
    };
  }

  const season = await getMailSeason();
  if (!season.ok) return { ok: false, state: fail(season.error) };

  const scopeContext = await getAdminScopeContext();
  if (scopeContext.scopeError) return { ok: false, state: fail(scopeContext.scopeError) };
  if (!(await canOperateSeason(scopeContext, season.id))) {
    return { ok: false, state: fail("Bạn không có phạm vi vận hành trên mùa này.") };
  }

  return {
    ok: true,
    adminUserId: adminUser.id,
    adminEmail: String(adminUser.email ?? ""),
    seasonId: season.id,
    seasonCode: season.code
  };
}

/** Mẫu thư mở được một lô: có thật, đúng mùa, ĐÃ DUYỆT. Dùng chung cho mọi lệnh mở lô. */
async function approvedTemplate(
  templateId: string,
  seasonId: string
): Promise<
  | { ok: true; row: NonNullable<Awaited<ReturnType<typeof getEmailTemplate>>["row"]> }
  | { ok: false; state: BulkMailActionState }
> {
  const { row, error } = await getEmailTemplate(templateId);
  if (error) return { ok: false, state: fail(error) };
  if (!row) return { ok: false, state: fail("Không tìm thấy mẫu thư.") };
  if (row.seasonId !== seasonId) return { ok: false, state: fail("Mẫu thư này thuộc mùa khác.") };
  if (row.status !== "approved") {
    return { ok: false, state: fail("Mẫu thư này chưa được duyệt. Chỉ mẫu đã duyệt mới gửi được.") };
  }
  return { ok: true, row };
}

function refresh() {
  revalidatePath("/operations/mail");
  revalidatePath("/operations/emails");
  revalidatePath("/operations/recaps/gui-email");
}

/**
 * Tệp đính kèm form gửi lên (VAM00037), đã kiểm lại với kho: đường dẫn của chính người bấm ở mùa
 * này, tệp có thật, đúng loại, cỡ và tổng trong giới hạn. Form không có tệp → mảng rỗng (hành vi cũ),
 * và khi đó không chạm tới kho hay bảng tệp — gửi thư không đính kèm chạy được cả khi migration chưa áp.
 */
async function attachmentsFromForm(
  formData: FormData,
  auth: { seasonId: string; adminUserId: string }
): Promise<{ ok: true; files: TepDaKiem[] } | { ok: false; state: BulkMailActionState }> {
  const refs = docTepTuForm(formData.get(MAIL_DINH_KEM_FIELD), { seasonId: auth.seasonId, actorId: auth.adminUserId });
  if (!refs.ok) return { ok: false, state: fail(refs.message) };
  if (!refs.files.length) return { ok: true, files: [] };
  const checked = await kiemTepDaTai(refs.files);
  if (!checked.ok) return { ok: false, state: fail(checked.message) };
  return { ok: true, files: checked.files };
}

/** Thứ làm hai lượt gửi khác nhau dù cùng mẫu và cùng người: chữ của mẫu (đã sửa chưa) và tệp kèm. */
function noiDungLuotGui(
  template: { subject: string; body: string; bodyHtml?: string | null },
  files: TepDaKiem[]
): unknown[] {
  return [template.subject, template.body, template.bodyHtml ?? null, files.map((file) => [file.name, file.size])];
}

function withAttachmentNote(message: string, count: number): string {
  return count ? `${message} Mỗi thư kèm ${count} tệp.` : message;
}

export type MailUploadLinksResult =
  | { ok: true; links: LinkTaiTep[]; problems: string[] }
  | { ok: false; message: string };

/**
 * Xin link tải lên cho các tệp vừa chọn. Cùng cổng quyền với nút gửi (chỉ người gửi được thư hàng
 * loạt mới tải tệp lên được). Trình duyệt PUT thẳng tệp lên kho; máy chủ không nhận byte nào.
 */
export async function requestMailAttachmentUploadAction(input: {
  files: TepKhaiBao[];
  current: Array<{ size: number }>;
}): Promise<MailUploadLinksResult> {
  try {
    const auth = await authorize();
    if (!auth.ok) return { ok: false, message: auth.state.message ?? "Không có quyền." };
    const files = Array.isArray(input?.files) ? input.files.slice(0, 50) : [];
    const current = Array.isArray(input?.current) ? input.current.slice(0, 50) : [];
    return await capLinkTaiTep({
      seasonId: auth.seasonId,
      actorId: auth.adminUserId,
      current: current.map((row) => ({ size: Number(row?.size) || 0 })),
      files: files.map((row) => ({ name: String(row?.name ?? ""), size: Number(row?.size) }))
    });
  } catch (error) {
    console.error("[requestMailAttachmentUploadAction]", error);
    return { ok: false, message: "Lỗi hệ thống. Vui lòng thử lại." };
  }
}

/** Bỏ một tệp chưa gửi khỏi kho (người dùng bấm "Bỏ"). Không xoá được thì tệp chỉ nằm lại trong kho riêng. */
export async function removeMailAttachmentAction(path: string): Promise<{ ok: boolean }> {
  try {
    const auth = await authorize();
    if (!auth.ok) return { ok: false };
    return await boTepDaTai({ seasonId: auth.seasonId, actorId: auth.adminUserId, path: String(path ?? "") });
  } catch (error) {
    console.error("[removeMailAttachmentAction]", error);
    return { ok: false };
  }
}

/**
 * Gửi một bản thử cho chính người đang bấm.
 *
 * Bước này có mặt vì xem trước trên màn hình không trả lời được câu hỏi thật:
 * thư này trông thế nào trong Gmail, chữ ký ra sao, có rơi vào Spam không. Gửi
 * cho chính mình trả lời được, và nó không chạm tới một người tham gia nào.
 *
 * Bản thử KHÔNG mang `batchId`: nó không thuộc lô nào, không được đếm vào lô
 * nào, và nó vẫn để lại một dòng trong sổ thư — bản thử cũng là thư thật đi qua
 * nhà cung cấp, giấu nó đi là làm sổ nói dối.
 */
export async function sendTestEmailAction(
  _previousState: BulkMailActionState,
  formData: FormData
): Promise<BulkMailActionState> {
  try {
    const auth = await authorize();
    if (!auth.ok) return auth.state;
    if (!auth.adminEmail) {
      return fail("Tài khoản của bạn chưa có địa chỉ email để nhận bản thử.");
    }

    const templateId = String(formData.get("template_id") ?? "").trim();
    if (!templateId) return fail("Chưa chọn mẫu thư.");

    const files = await attachmentsFromForm(formData, auth);
    if (!files.ok) return files.state;

    const { row, error } = await getEmailTemplate(templateId);
    if (error) return fail(error);
    if (!row) return fail("Không tìm thấy mẫu thư.");
    if (row.seasonId !== auth.seasonId) return fail("Mẫu thư này thuộc mùa khác.");

    // Bản thử dùng dữ liệu mẫu, không mượn dữ liệu của một người tham gia nào.
    const filled = renderTemplate({
      kind: row.kind,
      subject: row.subject,
      body: row.body,
      values: sampleValues(row.kind)
    });
    if (!filled.ok) return fail(filled.message);
    // Mẫu thiết kế (VAM00038): bản thử mang đúng thân thư HTML sẽ đi, để mở trong Gmail / Outlook xem.
    const html = row.bodyHtml
      ? renderTemplateHtml({ kind: row.kind, html: locHtmlThu(row.bodyHtml), values: sampleValues(row.kind) })
      : null;
    if (html && !html.ok) return fail(html.message);

    // Bản thử mang đúng bộ tệp đang chọn: mở thư thử là thấy tệp có đến và mở được không.
    const linked = files.files.length ? await dinhKemChoThuThu(files.files) : null;
    if (linked && !linked.ok) return fail(linked.message);

    const result = await sendTemplatedEmail({
      kind: row.kind,
      toEmail: auth.adminEmail,
      subject: `[THỬ] ${filled.subject}`,
      body: filled.body,
      ...(html?.ok ? { html: html.html } : {}),
      ...(linked?.attachments.length ? { attachments: linked.attachments } : {})
    });

    refresh();
    if (result.skipped) {
      return fail(`Chưa gửi được bản thử: ${result.reason ?? "cấu hình đang chặn gửi thư."}`);
    }
    if (!result.ok) return fail(result.reason ?? "Không gửi được bản thử.");

    return {
      ok: true,
      message: withAttachmentNote(`Đã gửi bản thử tới ${auth.adminEmail}. Kiểm cả hộp thư rác.`, files.files.length),
      batchId: null,
      problems: []
    };
  } catch (error) {
    console.error("[sendTestEmailAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

/**
 * Mở một lô mới và gửi phần đầu tiên của nó.
 *
 * Ba hàng rào trước khi một lá thư nào rời khỏi hệ thống:
 *   1. mẫu thư phải ở trạng thái ĐÃ DUYỆT — chữ chưa ai đọc thì không đi;
 *   2. người bấm phải gõ lại đúng số người nhận;
 *   3. đối tượng nhận thư được chốt vào lô, nên lần chạy sau không đổi được.
 */
export async function startBulkSendAction(
  _previousState: BulkMailActionState,
  formData: FormData
): Promise<BulkMailActionState> {
  // Ngân sách thời gian của lần chạy tính từ ĐÂY (BULK_TIME_BUDGET_MS): phần kiểm quyền, dựng danh
  // sách và mở lô cũng nằm trong `maxDuration` của trang.
  const startedAt = Date.now();
  try {
    const auth = await authorize();
    if (!auth.ok) return auth.state;

    const templateId = String(formData.get("template_id") ?? "").trim();
    if (!templateId) return fail("Chưa chọn mẫu thư.");

    const resolved = resolveAudienceChoice({
      audience: formData.get("audience"),
      eventId: formData.get("event_id"),
      coversSeries: formData.get("covers_series"),
      month: formData.get("audience_month")
    });
    if (!resolved.ok) return fail(resolved.message);
    const { audience, eventId, coversSeries, month } = resolved.choice;

    const template = await approvedTemplate(templateId, auth.seasonId);
    if (!template.ok) return template.state;
    const row = template.row;
    if (templateUsesRecapStats(row)) return fail(RECAP_STATS_ELSEWHERE_MESSAGE);

    // Tham số của nhóm `event` chỉ đi kèm khi nhóm là `event`. Nhóm khác nhận
    // đúng hai trường như trước, để không lô nào mang một sự kiện nó không dùng.
    const recipients = await listBulkRecipients(
      audience === "event"
        ? { seasonId: auth.seasonId, audience, eventId, coversSeries }
        : audience === RECAP_AUDIENCE
        ? { seasonId: auth.seasonId, audience, month: month ?? null }
        : { seasonId: auth.seasonId, audience }
    );
    if (recipients.error) return fail(recipients.error);

    const expected = recipients.partition.sendable.length;
    const confirmation = confirmBulkSend({ typed: formData.get("confirm_count"), expected });
    if (!confirmation.ok) return fail(confirmation.message);

    // Kiểm tệp TRƯỚC khi mở lô: tệp hỏng thì không lô nào được mở.
    const files = await attachmentsFromForm(formData, auth);
    if (!files.ok) return files.state;

    const note = `${recipients.label ?? BULK_AUDIENCE_LABELS[audience]} · ${row.name}`;
    // Nhóm "chưa có recap" chốt danh sách + CC từng thư vào lô ĐÚNG như vừa đếm và xác nhận.
    const created =
      audience === RECAP_AUDIENCE
        ? await createNoRecapEmailBatch({
            seasonId: auth.seasonId,
            kind: row.kind,
            templateId: row.id,
            month: month ?? "",
            recipients: recipients.partition.sendable,
            noiDungLuot: noiDungLuotGui(row, files.files),
            note,
            actorAdminUserId: auth.adminUserId
          })
        : await createEmailBatch({
            seasonId: auth.seasonId,
            kind: row.kind,
            templateId: row.id,
            audience,
            ...(audience === "event" ? { audienceEventId: eventId, audienceCoversSeries: coversSeries } : {}),
            requestedCount: expected,
            luotGui: { noiDung: noiDungLuotGui(row, files.files), recipients: recipients.partition.sendable },
            note,
            actorAdminUserId: auth.adminUserId
          });
    if (created.error || !created.batch) return fail(created.error ?? "Không mở được lô gửi.");

    const bound = await ganTepVaoLo({
      batchId: created.batch.id,
      seasonId: auth.seasonId,
      actorId: auth.adminUserId,
      files: files.files
    });
    if (bound.error) {
      refresh();
      return fail(bound.error);
    }

    const run = await runEmailBatch({
      batch: created.batch,
      seasonCode: auth.seasonCode,
      subject: row.subject,
      body: row.body,
      bodyHtml: row.bodyHtml,
      startedAt
    });

    refresh();
    if (run.error) {
      return { ok: false, message: run.error, batchId: created.batch.id, problems: run.problems };
    }

    // Người thiếu địa chỉ hoặc thiếu tên chưa từng nằm trong lô. Nói ra ở đây,
    // vì "đã gửi cho tất cả" mà thật ra là thiếu vài người là câu trả lời sai
    // cho câu hỏi quan trọng nhất sau một lượt gửi.
    // Thư đi mà thiếu CC (mentor chưa có email) cũng nói ra: mentee vẫn nhận, nhưng mentor không biết.
    const ccMissing = recipients.partition.sendable.filter((row_) => row_.ccWarning);
    const problems = [
      ...run.problems,
      ...recipients.partition.unreachable
        .slice(0, 10)
        .map((row_) => `${row_.fullName}: ${row_.reason}`)
    ];
    // Không đưa vào `problems`: danh sách đó là "người chưa nhận được thư", còn mentee này VẪN nhận.
    const ccNote =
      audience === RECAP_AUDIENCE
        ? ` Lô CC ${countCcMentors(recipients.partition.sendable)} mentor.${
            ccMissing.length
              ? ` Cảnh báo: ${ccMissing.length} thư gửi không CC (${ccMissing
                  .slice(0, 5)
                  .map((row_) => `${row_.fullName}: ${row_.ccWarning}`)
                  .join("; ")}${ccMissing.length > 5 ? "; …" : ""}).`
              : ""
          }`
        : "";

    return {
      ok: true,
      message: withAttachmentNote(describeRunResult(run) + ccNote, files.files.length),
      batchId: created.batch.id,
      problems,
      ...runProgress(run)
    };
  } catch (error) {
    console.error("[startBulkSendAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

/** Gửi tiếp một lô đang chạy dở. */
export async function continueBulkSendAction(
  _previousState: BulkMailActionState,
  formData: FormData
): Promise<BulkMailActionState> {
  // Ngân sách thời gian của lần chạy tính từ ĐÂY (BULK_TIME_BUDGET_MS): phần kiểm quyền, dựng danh
  // sách và mở lô cũng nằm trong `maxDuration` của trang.
  const startedAt = Date.now();
  try {
    const auth = await authorize();
    if (!auth.ok) return auth.state;

    const batchId = String(formData.get("batch_id") ?? "").trim();
    if (!batchId) return fail("Chưa chọn lô gửi.");

    // Đọc lại lô từ database chứ không tin con số nào trên màn hình: màn hình
    // có thể đã cũ hơn một lần chạy khác.
    const { rows, error } = await listEmailBatches(auth.seasonId, 50);
    if (error) return fail(error);

    const batch = rows.find((row) => row.id === batchId);
    if (!batch) return fail("Không tìm thấy lô gửi trong mùa này.");
    if (batch.status !== "running") return fail("Lô này đã kết thúc.");
    if (!batch.templateId) return fail("Lô này không còn mẫu thư để gửi.");

    const template = await getEmailTemplate(batch.templateId);
    if (template.error) return fail(template.error);
    if (!template.row) return fail("Mẫu thư của lô này không còn nữa.");
    if (template.row.status !== "approved") {
      return fail("Mẫu thư của lô này đã bị sửa và cần được duyệt lại trước khi gửi tiếp.");
    }

    const run = await runEmailBatch({
      batch,
      seasonCode: auth.seasonCode,
      subject: template.row.subject,
      body: template.row.body,
      bodyHtml: template.row.bodyHtml,
      startedAt
    });

    // Vòng "Gửi tiếp tới hết" (tu_dong=1) không vẽ lại trang sau mỗi lần chạy: phần vẽ lại (đếm
    // người nhận của mọi nhóm) chạy trong CÙNG request, ăn vào `maxDuration` của lần gửi. Vòng đó tự
    // làm mới trang một lần khi dừng. Bấm tay thì vẽ lại như cũ.
    if (String(formData.get("tu_dong") ?? "") !== "1") refresh();
    if (run.error) return { ok: false, message: run.error, batchId, problems: run.problems };

    return { ok: true, message: describeRunResult(run), batchId, problems: run.problems, ...runProgress(run) };
  } catch (error) {
    console.error("[continueBulkSendAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Danh sách tùy chỉnh (VAM00026)
//
// Ba lệnh dưới đây qua đúng cổng `authorize()` của các lệnh gửi cũ — chỉ người gửi được thư
// hàng loạt, trên mùa mình được vận hành. Bản xem trước và ô tìm người cũng qua cổng đó: chúng
// trả về họ tên và email của hàng trăm người, nên không được rộng hơn nút gửi.
// ─────────────────────────────────────────────────────────────────────────────

function failPreview(message: string, signature: string | null = null): CustomListPreviewState {
  return { ...initialCustomListPreviewState, message, signature };
}

/** Dựng bản xem trước: ai sẽ nhận, tính từ các nguồn đã tick và người thêm tay. Không ghi gì. */
export async function previewCustomListAction(
  _previousState: CustomListPreviewState,
  formData: FormData
): Promise<CustomListPreviewState> {
  const signature = String(formData.get("signature") ?? "") || null;
  try {
    const auth = await authorize();
    if (!auth.ok) return failPreview(auth.state.message ?? "Không có quyền.", signature);

    const built = await dungDanhSachTuyChinh(formData, auth.seasonId);
    if (!built.ok) return failPreview(built.message, signature);
    const { external, label: universeLabel } = built.value;
    const universe = { label: universeLabel, partition: { unreachable: built.value.partition.unreachable } };
    const merged = { overlap: built.value.overlap, added: built.value.added };

    const hasExternal = external.entries.length > 0 || external.invalidCount > 0;
    const rows = built.value.partition.sendable;

    // Chỉ khi có người ngoài mới cần biết mẫu thư có dùng ô tên không. Không đọc được mẫu thì coi
    // như CÓ dùng: khoá nút gửi với người trống tên là lỗi an toàn, gửi "Xin chào ," thì không.
    const templateId = String(formData.get("template_id") ?? "").trim() || null;
    let nameRequired = false;
    if (hasExternal) {
      const template = templateId ? await getEmailTemplate(templateId) : { row: null, error: null };
      nameRequired = template.row ? templateUsesRecipientName(template.row.subject, template.row.body) : true;
    }

    return {
      ok: true,
      message: null,
      signature,
      label: withExternalLabel(universe.label, merged.added),
      rows: rows.map((row) => ({
        key: recipientKey(row),
        fullName: row.fullName,
        email: row.email,
        roleWord: RECIPIENT_ROLE_WORDS[row.role],
        ...(isExternalRecipient(row) ? { external: true } : {}),
        ...(row.hoSoId ? { khopHoSo: true } : {}),
        ...(row.doiChieu?.trangThai === "canh_bao" ? { canhBao: row.doiChieu.lyDo } : {}),
        ...(row.fileValues ? { tuFile: moTaTuFile(row.fileValues) } : {})
      })),
      unreachable: universe.partition.unreachable.slice(0, 30).map((row) => `${row.fullName}: ${row.reason}`),
      unreachableCount: universe.partition.unreachable.length,
      external: hasExternal
        ? {
            count: merged.added,
            problems: external.problems,
            invalidCount: external.invalidCount,
            duplicates: external.duplicates,
            overlap: merged.overlap,
            nameless: namelessExternals(rows).length,
            khopHoSo: rows.filter((row) => row.hoSoId).length,
            canhBao: rows.filter((row) => row.doiChieu?.trangThai === "canh_bao").length,
            anhXaTat: built.value.anhXaBiTat ? ANH_XA_CHUA_BAT : null
          }
        : null,
      nameRequired,
      templateId
    };
  } catch (error) {
    console.error("[previewCustomListAction]", error);
    return failPreview("Lỗi hệ thống. Vui lòng thử lại.", signature);
  }
}

/** Tìm người trong danh bạ (thuộc mùa) để thêm tay vào danh sách. */
export async function searchCustomListPeopleAction(
  _previousState: CustomListSearchState,
  formData: FormData
): Promise<CustomListSearchState> {
  try {
    const auth = await authorize();
    if (!auth.ok) return { ...initialCustomListSearchState, message: auth.state.message };

    const found = await searchCustomListPeople({ seasonId: auth.seasonId, query: String(formData.get("q") ?? "") });
    if (found.error) return { ...initialCustomListSearchState, message: found.error };
    return {
      ok: true,
      message: found.rows.length ? null : "Không tìm thấy ai thuộc mùa này.",
      results: found.rows.map((row) => ({
        personId: row.personId,
        fullName: row.fullName,
        email: row.email,
        memberCode: row.memberCode,
        roleWord: RECIPIENT_ROLE_WORDS[row.role]
      }))
    };
  } catch (error) {
    console.error("[searchCustomListPeopleAction]", error);
    return { ...initialCustomListSearchState, message: "Lỗi hệ thống. Vui lòng thử lại." };
  }
}

/**
 * Mở một lô "Danh sách tùy chỉnh", chốt danh sách vào lô, và gửi phần đầu.
 *
 * Form gửi lên nguồn, id người thêm tay và khoá của từng dòng còn giữ tick — KHÔNG gửi email.
 * Máy chủ dựng lại tập ứng viên từ database, và mọi khoá phải nằm trong đó (lib/bulk-mail-custom-core.ts):
 * id bịa, người ngoài mùa, hay dữ liệu đã đổi từ lúc xem trước đều làm cả lượt bị từ chối.
 * Con số người bấm gõ phải bằng đúng số dòng sẽ chốt vào lô.
 */
export async function startCustomBulkSendAction(
  _previousState: BulkMailActionState,
  formData: FormData
): Promise<BulkMailActionState> {
  // Ngân sách thời gian của lần chạy tính từ ĐÂY (BULK_TIME_BUDGET_MS): phần kiểm quyền, dựng danh
  // sách và mở lô cũng nằm trong `maxDuration` của trang.
  const startedAt = Date.now();
  try {
    const auth = await authorize();
    if (!auth.ok) return auth.state;

    const templateId = String(formData.get("template_id") ?? "").trim();
    if (!templateId) return fail("Chưa chọn mẫu thư.");

    const template = await approvedTemplate(templateId, auth.seasonId);
    if (!template.ok) return template.state;
    const row = template.row;
    if (templateUsesRecapStats(row)) return fail(RECAP_STATS_ELSEWHERE_MESSAGE);

    // Email ngoài VAM (VAM00027) đọc lại từ chữ form mang theo, bằng đúng bộ đọc của bước xem
    // trước; mọi khoá `external:` gửi lên phải nằm trong danh sách đọc lại đó.
    const built = await dungDanhSachTuyChinh(formData, auth.seasonId);
    if (!built.ok) return fail(built.message);
    const universe = { label: built.value.label };
    const selected = selectCustomRecipients(built.value.partition.sendable, formData.getAll("recipient_key"));
    if (!selected.ok) return fail(selected.message);

    const externals = selected.rows.filter(isExternalRecipient);
    if (externals.length) {
      const nameless = namelessExternals(externals);
      if (nameless.length && templateUsesRecipientName(row.subject, row.body)) {
        return fail(
          `${nameless.length} email ngoài VAM chưa có tên (vd. ${nameless[0].email}) mà mẫu thư dùng {{ten_nguoi_nhan}}. Thêm tên (cột “Họ tên” trong Excel, hoặc “email, Họ tên” khi gõ tay), bỏ tick họ, hoặc dùng mẫu thư không có ô tên.`
        );
      }
      // Xác nhận riêng cho người ngoài: gửi nhầm cho người lạ đắt hơn gửi nhầm cho thành viên.
      if (String(formData.get(EXTERNAL_CONFIRM_FIELD) ?? "").trim() !== String(externals.length)) {
        return fail(`Tick ô xác nhận đã kiểm ${externals.length} email ngoài VAM trước khi gửi.`);
      }
    }

    const expected = selected.rows.length;
    const confirmation = confirmBulkSend({ typed: formData.get("confirm_count"), expected });
    if (!confirmation.ok) return fail(confirmation.message);

    const files = await attachmentsFromForm(formData, auth);
    if (!files.ok) return files.state;

    const created = await createCustomEmailBatch({
      seasonId: auth.seasonId,
      kind: row.kind,
      templateId: row.id,
      recipients: selected.rows,
      noiDungLuot: noiDungLuotGui(row, files.files),
      note: `${withExternalLabel(universe.label, externals.length)} · ${row.name}`,
      actorAdminUserId: auth.adminUserId
    });
    if (created.error || !created.batch) return fail(created.error ?? "Không mở được lô gửi.");

    const bound = await ganTepVaoLo({
      batchId: created.batch.id,
      seasonId: auth.seasonId,
      actorId: auth.adminUserId,
      files: files.files
    });
    if (bound.error) {
      refresh();
      return fail(bound.error);
    }

    const run = await runEmailBatch({
      batch: created.batch,
      seasonCode: auth.seasonCode,
      subject: row.subject,
      body: row.body,
      bodyHtml: row.bodyHtml,
      startedAt
    });

    refresh();
    if (run.error) {
      return { ok: false, message: run.error, batchId: created.batch.id, problems: run.problems };
    }
    return {
      ok: true,
      message: withAttachmentNote(describeRunResult(run), files.files.length),
      batchId: created.batch.id,
      problems: run.problems,
      ...runProgress(run)
    };
  } catch (error) {
    console.error("[startCustomBulkSendAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

/**
 * Đọc một file Excel danh sách email ngoài VAM (VAM00027). Không ghi gì, không gửi gì: trả về
 * danh sách đã đọc dưới dạng chữ để màn hình nối vào ô "Email ngoài VAM", cùng các dòng lỗi.
 * Byte của file chỉ đi qua lib/ai/uploads.ts › readEmailListXlsx. Cùng cổng quyền với nút gửi.
 */
export async function readExternalEmailFileAction(
  _previousState: ExternalFileState,
  formData: FormData
): Promise<ExternalFileState> {
  const failFile = (message: string): ExternalFileState => ({ ...initialExternalFileState, message });
  try {
    const auth = await authorize();
    if (!auth.ok) return failFile(auth.state.message ?? "Không có quyền.");

    const upload = await readEmailListXlsx(formData, EXTERNAL_FILE_FIELD);
    if (!upload.ok) return failFile(upload.message);

    const table = parseExternalRecipientTable(upload.table, formData);
    if (!table.ok) return failFile(`${upload.name}: ${table.message}`);
    if (!table.entries.length) {
      return {
        ...failFile(`${upload.name}: không có email hợp lệ nào.`),
        problems: table.problems,
        invalidCount: table.invalidCount
      };
    }

    const nameless = table.entries.filter((entry) => !entry.name).length;
    return {
      ok: true,
      message: `Đã đọc ${table.entries.length} email từ ${upload.name}.`,
      token: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      fileName: upload.name,
      text: externalEntriesToText(table.entries),
      columns: table.columns ?? [],
      mapping: table.mapping ?? {},
      count: table.entries.length,
      nameless,
      problems: table.problems,
      invalidCount: table.invalidCount,
      duplicates: table.duplicates
    };
  } catch (error) {
    console.error("[readExternalEmailFileAction]", error);
    return failFile("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mail thông báo recap (VAM00044) — cùng cổng `authorize()`, cùng đường lô với mọi lượt gửi khác
// ─────────────────────────────────────────────────────────────────────────────

type RecapNoticeTemplate = NonNullable<Awaited<ReturnType<typeof getEmailTemplate>>["row"]>;

/** Mẫu thư của lượt gửi: đúng mùa đang gửi, đúng ô cần có. Id đến từ form nên kiểm lại ở đây. */
async function loadRecapTemplate(
  templateId: unknown,
  seasonId: string,
  problemOf: (row: RecapNoticeTemplate) => string | null,
  label: string
): Promise<{ ok: true; row: RecapNoticeTemplate } | { ok: false; message: string }> {
  const id = String(templateId ?? "").trim();
  if (!id) return { ok: false, message: `Chưa chọn ${label}.` };
  const { row, error } = await getEmailTemplate(id);
  if (error) return { ok: false, message: error };
  if (!row) return { ok: false, message: `Không tìm thấy ${label}.` };
  if (row.seasonId !== seasonId) return { ok: false, message: `${label[0].toUpperCase()}${label.slice(1)} này thuộc mùa khác.` };
  const problem = problemOf(row);
  if (problem) return { ok: false, message: problem };
  return { ok: true, row };
}

/**
 * Kiểm lại toàn bộ ô của form rồi dựng danh sách + số liệu; dùng chung cho xem trước, gửi thử, gửi.
 * Đối tượng nhận, bộ lọc tình trạng recap và mùa đều quyết ở ĐÂY, trên máy chủ (VAM00056): ô chọn trên
 * màn hình chỉ là gợi ý của người bấm.
 */
async function prepareRecapNotice(formData: FormData) {
  const auth = await authorize();
  if (!auth.ok) return { ok: false as const, message: auth.state.message ?? "Không có quyền." };
  // Mẫu thư, lô và "Gửi tiếp" đều thuộc mùa của màn hình Mail. Form đang xem mùa khác thì từ chối,
  // không lặng lẽ đổi sang mùa Mail: người bấm đang nhìn danh sách của một mùa khác.
  if (String(formData.get("season_id") ?? "").trim() !== auth.seasonId) {
    return { ok: false as const, message: `Chỉ gửi được cho mùa đang vận hành (${auth.seasonCode}).` };
  }
  const parsed = parseRecapRange(formData.get("from"), formData.get("to"));
  if (!parsed.ok) return { ok: false as const, message: parsed.message };
  const choice = parseRecapNoticeChoice(formData.get("target"), formData.get("recap_filter"));
  if (!choice.ok) return { ok: false as const, message: choice.message };
  const wantMentee = includesMentee(choice.target);
  const wantMentor = includesMentor(choice.target);

  let row: RecapNoticeTemplate | null = null;
  if (wantMentee) {
    const loaded = await loadRecapTemplate(formData.get("template_id"), auth.seasonId, recapNoticeTemplateProblem, "mẫu thư");
    if (!loaded.ok) return { ok: false as const, message: loaded.message };
    row = loaded.row;
  }
  let mentorRow: RecapNoticeTemplate | null = null;
  if (wantMentor) {
    const loaded = await loadRecapTemplate(formData.get("mentor_template_id"), auth.seasonId, mentorRecapTemplateProblem, "mẫu thư cho mentor");
    if (!loaded.ok) return { ok: false as const, message: loaded.message };
    mentorRow = loaded.row;
  }

  const list = await listRecapNoticeRecipients({ seasonId: auth.seasonId, range: parsed.range, ...(wantMentor ? { withMentors: true } : {}) });
  if (list.error || !list.stats) return { ok: false as const, message: list.error ?? "Không dựng được danh sách người nhận." };
  if (wantMentor && !list.mentors) return { ok: false as const, message: "Không dựng được danh sách mentor." };

  const mentees: BulkRecipient[] = wantMentee ? filterByRecapStatus(list.partition.sendable, choice.filter) : [];
  const deduped = dropCrossDuplicates(mentees, wantMentor && list.mentors ? filterByRecapStatus(list.mentors.sendable, choice.filter) : []);
  const signature = recapNoticeSignature({
    templateId: row?.id ?? "",
    mentorTemplateId: mentorRow?.id ?? "",
    from: toVietnamDateInput(parsed.range.from),
    to: toVietnamDateInput(parsed.range.to),
    target: choice.target,
    filter: choice.filter
  });
  return {
    ok: true as const,
    auth,
    range: parsed.range,
    target: choice.target,
    filter: choice.filter,
    signature,
    row,
    mentorRow,
    mentees,
    mentors: deduped.mentors,
    crossDuplicates: deduped.dropped,
    menteeUnreachable: wantMentee ? list.partition.unreachable : [],
    mentorUnreachable: wantMentor && list.mentors ? list.mentors.unreachable : [],
    stats: list.stats
  };
}

/** Điền mẫu đúng như `runEmailBatch` điền cho một người nhận. */
function fillTemplate(row: RecapNoticeTemplate, values: Record<string, string>) {
  const text = renderTemplate({ kind: row.kind, subject: row.subject, body: row.body, values });
  if (!text.ok) return { ok: false as const, message: text.message };
  const html = laMauThietKe(row.bodyHtml) ? renderTemplateHtml({ kind: row.kind, html: locHtmlThu(row.bodyHtml), values }) : null;
  if (html && !html.ok) return { ok: false as const, message: html.message };
  return { ok: true as const, subject: text.subject, body: text.body, html: html?.ok ? html.html : null };
}

const MENTOR_OPTION = "mentor:";

export async function previewRecapNoticeAction(
  _previousState: RecapNoticePreviewState,
  formData: FormData
): Promise<RecapNoticePreviewState> {
  const failNotice = (message: string): RecapNoticePreviewState => ({ ...initialRecapNoticePreviewState, message });
  try {
    const ready = await prepareRecapNotice(formData);
    if (!ready.ok) return failNotice(ready.message);
    const { mentees, mentors } = ready;
    if (!mentees.length && !mentors.length) {
      return failNotice(
        ready.target === "mentee" && ready.filter === "all"
          ? "Mùa này chưa có mentee nào nhận được thư."
          : "Không có ai khớp đối tượng nhận và bộ lọc tình trạng recap đã chọn."
      );
    }
    const wanted = String(formData.get("person_id") ?? "").trim();
    const pick = wanted.startsWith(MENTOR_OPTION)
      ? { recipient: mentors.find((item) => item.personId === wanted.slice(MENTOR_OPTION.length)), row: ready.mentorRow, option: wanted }
      : wanted
        ? { recipient: mentees.find((item) => item.personId === wanted), row: ready.row, option: wanted }
        : mentees.length
          ? { recipient: mentees[0], row: ready.row, option: mentees[0].personId }
          : { recipient: mentors[0], row: ready.mentorRow, option: `${MENTOR_OPTION}${mentors[0].personId}` };
    if (!pick.recipient || !pick.row) return failNotice("Người chọn xem trước không có trong danh sách nhận thư.");

    const filled = fillTemplate(
      pick.row,
      buildRecipientValues({ kind: pick.row.kind, recipient: pick.recipient, seasonCode: ready.auth.seasonCode })
    );
    if (!filled.ok) return failNotice(filled.message);
    const withMentors = ready.target !== "mentee";
    return {
      ok: true,
      message: null,
      signature: ready.signature,
      sendable: mentees.length + mentors.length,
      unreachable: [...ready.menteeUnreachable, ...ready.mentorUnreachable].map((item) => `${item.fullName}: ${item.reason}`),
      stats: ready.stats,
      rows: mentees.map((item) => ({ personId: item.personId, fullName: item.fullName, count: item.recapStats?.count ?? 0 })),
      personId: pick.option,
      subject: filled.subject,
      html: filled.html ? dungThanThuHtml(filled.html) : textToHtmlEmail(filled.body),
      ...(withMentors
        ? {
            menteeSendable: mentees.length,
            mentorSendable: mentors.length,
            mentorRows: mentors.map((item) => ({
              personId: item.personId,
              fullName: item.fullName,
              count: item.recapStats?.count ?? 0,
              mentees: item.mentorRecap?.length ?? 0
            })),
            mentorUnreachable: ready.mentorUnreachable.map((item) => `${item.fullName}: ${item.reason}`),
            crossDuplicates: ready.crossDuplicates
          }
        : {})
    };
  } catch (error) {
    console.error("[previewRecapNoticeAction]", error);
    return failNotice("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

/**
 * Gửi thử tới chính người bấm. Không mở lô, không ghi gì ngoài dòng sổ thư của lá thử (như mọi bản thử).
 * Người bấm là mentee (hay mentor) trong mùa thì lá thử mang số liệu thật của họ; không thì dữ liệu mẫu —
 * không bao giờ mượn dữ liệu của người khác. Chọn cả hai đối tượng thì nhận hai lá thử, mỗi mẫu một lá.
 */
export async function sendTestRecapNoticeAction(
  _previousState: BulkMailActionState,
  formData: FormData
): Promise<BulkMailActionState> {
  try {
    const ready = await prepareRecapNotice(formData);
    if (!ready.ok) return fail(ready.message);
    const adminEmail = normalizeEmailAddress(ready.auth.adminEmail);
    if (!adminEmail) return fail("Tài khoản của bạn chưa có địa chỉ email để nhận bản thử.");

    const files = await attachmentsFromForm(formData, ready.auth);
    if (!files.ok) return files.state;

    const sampleFor = (row: RecapNoticeTemplate) => ({
      ...sampleValues(row.kind),
      mua: ready.auth.seasonCode,
      tu_ngay: toVietnamDateInput(ready.range.from),
      den_ngay: toVietnamDateInput(ready.range.to)
    });
    const letters: Array<{ row: RecapNoticeTemplate; prefix: string; self: BulkRecipient | undefined }> = [];
    if (ready.row) letters.push({ row: ready.row, prefix: "[THỬ]", self: ready.mentees.find((item) => item.email === adminEmail) });
    if (ready.mentorRow) {
      letters.push({ row: ready.mentorRow, prefix: "[THỬ · Mentor]", self: ready.mentors.find((item) => item.email === adminEmail) });
    }

    const filledLetters = [];
    for (const letter of letters) {
      const values = letter.self
        ? buildRecipientValues({ kind: letter.row.kind, recipient: letter.self, seasonCode: ready.auth.seasonCode })
        : sampleFor(letter.row);
      const filled = fillTemplate(letter.row, values);
      if (!filled.ok) return fail(filled.message);
      filledLetters.push({ ...letter, filled });
    }

    const linked = files.files.length ? await dinhKemChoThuThu(files.files) : null;
    if (linked && !linked.ok) return fail(linked.message);

    const notes: string[] = [];
    for (const letter of filledLetters) {
      const result = await sendTemplatedEmail({
        kind: letter.row.kind,
        toEmail: adminEmail,
        subject: `${letter.prefix} ${letter.filled.subject}`,
        body: letter.filled.body,
        ...(letter.filled.html ? { html: letter.filled.html } : {}),
        ...(linked?.attachments.length ? { attachments: linked.attachments } : {})
      });
      if (result.skipped) return fail(`Chưa gửi được bản thử: ${result.reason ?? "cấu hình đang chặn gửi thư."}`);
      if (!result.ok) return fail(result.reason ?? "Không gửi được bản thử.");
      notes.push(letter.self ? "số liệu thật của bạn" : "dữ liệu mẫu");
    }
    const message =
      filledLetters.length === 1
        ? `Đã gửi bản thử tới ${adminEmail} (${notes[0]}). Kiểm cả hộp thư rác.`
        : `Đã gửi 2 bản thử tới ${adminEmail}: thư mentee (${notes[0]}) và thư mentor (${notes[1]}). Kiểm cả hộp thư rác.`;
    return { ok: true, message: withAttachmentNote(message, files.files.length), batchId: null, problems: [] };
  } catch (error) {
    console.error("[sendTestRecapNoticeAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}

/**
 * Mở lô thông báo recap, chốt số liệu từng người, gửi phần đầu. Phần còn lại đi bằng "Gửi tiếp".
 * Chọn cả mentee và mentor thì mở HAI lô (mỗi mẫu một lô, cùng nhóm lô thông báo recap), danh sách đã
 * bỏ trùng địa chỉ giữa hai bên.
 */
export async function startRecapNoticeAction(
  _previousState: BulkMailActionState,
  formData: FormData
): Promise<BulkMailActionState> {
  const startedAt = Date.now();
  try {
    const ready = await prepareRecapNotice(formData);
    if (!ready.ok) return fail(ready.message);
    const { auth } = ready;
    const used = [ready.row, ready.mentorRow].filter((row): row is RecapNoticeTemplate => Boolean(row));
    if (used.some((row) => row.status !== "approved")) return fail("Mẫu thư này chưa được duyệt. Chỉ mẫu đã duyệt mới gửi được.");

    const plans = [
      ...(ready.row && ready.mentees.length
        ? [{ row: ready.row, recipients: ready.mentees, note: `Thông báo recap ${toVietnamDateInput(ready.range.from)}–${toVietnamDateInput(ready.range.to)} · ${ready.row.name}` }]
        : []),
      ...(ready.mentorRow && ready.mentors.length
        ? [{ row: ready.mentorRow, recipients: ready.mentors, note: `Tổng hợp recap cho mentor ${toVietnamDateInput(ready.range.from)}–${toVietnamDateInput(ready.range.to)} · ${ready.mentorRow.name}` }]
        : [])
    ];
    const total = plans.reduce((sum, plan) => sum + plan.recipients.length, 0);
    const confirmation = confirmBulkSend({ typed: formData.get("confirm_count"), expected: total });
    if (!confirmation.ok) return fail(confirmation.message);

    // Mở lô thứ hai cùng mẫu khi lô đầu còn dở là mỗi người nhận hai lá. Không đọc được lô thì không mở.
    const open = await listEmailBatches(auth.seasonId, 50);
    if (open.error) return fail(open.error);
    if (open.rows.some((item) => item.audience === RECAP_NOTICE_AUDIENCE && item.status === "running" && used.some((row) => row.id === item.templateId))) {
      return fail("Đang có một lô thông báo recap dùng mẫu này gửi dở. Bấm “Gửi tiếp” ở lô đó, không mở lô mới.");
    }

    const files = await attachmentsFromForm(formData, auth);
    if (!files.ok) return files.state;

    const messages: string[] = [];
    const problems: string[] = [];
    let firstBatchId: string | null = null;
    let lastRun: Awaited<ReturnType<typeof runEmailBatch>> | null = null;
    for (const plan of plans) {
      const label = plans.length > 1 ? (plan.row === ready.mentorRow ? "Thư mentor: " : "Thư mentee: ") : "";
      const created = await createRecapNoticeEmailBatch({
        seasonId: auth.seasonId,
        kind: plan.row.kind,
        templateId: plan.row.id,
        recipients: plan.recipients,
        noiDungLuot: noiDungLuotGui(plan.row, files.files),
        note: plan.note,
        actorAdminUserId: auth.adminUserId
      });
      if (created.error || !created.batch) {
        refresh();
        const message = created.error ?? "Không mở được lô gửi.";
        if (!firstBatchId) return fail(message);
        return { ok: false, message: [...messages, `${label}${message}`].join(" "), batchId: firstBatchId, problems };
      }
      firstBatchId ??= created.batch.id;

      const bound = await ganTepVaoLo({ batchId: created.batch.id, seasonId: auth.seasonId, actorId: auth.adminUserId, files: files.files });
      if (bound.error) {
        refresh();
        return { ok: false, message: [...messages, `${label}${bound.error}`].join(" "), batchId: firstBatchId, problems };
      }

      // Lần chạy trước đã dừng vì lỗi (hạn mức, nhà cung cấp): lô sau đã chốt, chờ "Gửi tiếp".
      if (lastRun?.error) {
        messages.push(`${label}đã mở lô, chưa gửi — bấm “Gửi tiếp” ở lô đó.`);
        continue;
      }
      const run = await runEmailBatch({
        batch: created.batch,
        seasonCode: auth.seasonCode,
        subject: plan.row.subject,
        body: plan.row.body,
        bodyHtml: plan.row.bodyHtml,
        startedAt
      });
      lastRun = run;
      problems.push(...run.problems);
      messages.push(`${label}${run.error ?? describeRunResult(run)}`);
    }
    refresh();
    problems.push(
      ...[...ready.menteeUnreachable, ...ready.mentorUnreachable].slice(0, 10).map((item) => `${item.fullName}: ${item.reason}`)
    );
    if (plans.length === 1 && lastRun) {
      if (lastRun.error) return { ok: false, message: lastRun.error, batchId: firstBatchId, problems: lastRun.problems };
      return { ok: true, message: withAttachmentNote(messages[0], files.files.length), batchId: firstBatchId, problems, ...runProgress(lastRun) };
    }
    const failed = Boolean(lastRun?.error);
    return { ok: !failed, message: withAttachmentNote(messages.join(" "), files.files.length), batchId: firstBatchId, problems };
  } catch (error) {
    console.error("[startRecapNoticeAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}
