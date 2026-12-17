"use server";

/**
 * Kiểm tra trước khi gửi (VAM00057 đợt 1) cho các nhóm nhận cố định của trang Mail.
 *
 * Chỉ ĐỌC: dựng danh sách người nhận bằng đúng hàm của lượt gửi (`listBulkRecipients`), điền mẫu
 * cho từng người bằng đúng hàm của lượt gửi (`buildRecipientValues` + `renderTemplate`), rồi trả về
 * ai thiếu ô nào và một bản xem trước thư đã điền. Không mở lô, không gửi, không ghi gì.
 *
 * Cùng cổng quyền với lệnh gửi (chép lại `authorize` của app/actions/bulk-mail.ts thay vì sửa file
 * đó, để không đụng PR #337 đang mở): người không gửi được thì cũng không xem được danh sách.
 */
import { getCurrentAdminUser } from "@/lib/admin-auth";
import {
  buildRecipientValues,
  resolveAudienceChoice,
  type BulkRecipient,
} from "@/lib/bulk-mail-core";
import {
  recipientKey,
  selectCustomRecipients,
} from "@/lib/bulk-mail-custom-core";
import { RECAP_AUDIENCE } from "@/lib/bulk-mail-recap-core";
import {
  RECAP_STATS_ELSEWHERE_MESSAGE,
  templateUsesRecapStats,
} from "@/lib/bulk-mail-recap-notice-core";
import { listBulkRecipients } from "@/lib/bulk-mail";
import { getEmailTemplate, getMailSeason } from "@/lib/email-templates";
import { renderTemplate, renderTemplateHtml } from "@/lib/email-templates-core";
import { textToHtmlEmail } from "@/lib/email-core";
import {
  KIEM_TRUOC_MAX_DONG,
  initialKiemTruocState,
  kiemTruocNguoiNhan,
  type KiemTruocState,
} from "@/lib/mail-kiem-truoc-core";
import {
  ANH_XA_CHUA_BAT,
  dungDanhSachTuyChinh,
} from "@/lib/mail-danh-sach-tuy-chinh";
import {
  dungThanThuHtml,
  laMauThietKe,
  locHtmlThu,
} from "@/lib/mail-soan-thao-core";
import { canSendBulkEmail } from "@/lib/permissions";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";

function fail(message: string): KiemTruocState {
  return { ...initialKiemTruocState, message };
}

async function authorize(): Promise<
  | { ok: true; seasonId: string; seasonCode: string }
  | { ok: false; message: string }
> {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser?.id) return { ok: false, message: "Bạn chưa đăng nhập." };
  if (!canSendBulkEmail(adminUser.role)) {
    return {
      ok: false,
      message:
        "Bạn không có quyền gửi thư hàng loạt. Chỉ quản trị viên gửi được.",
    };
  }
  const season = await getMailSeason();
  if (!season.ok) return { ok: false, message: season.error };
  const scopeContext = await getAdminScopeContext();
  if (scopeContext.scopeError)
    return { ok: false, message: scopeContext.scopeError };
  if (!(await canOperateSeason(scopeContext, season.id))) {
    return {
      ok: false,
      message: "Bạn không có phạm vi vận hành trên mùa này.",
    };
  }
  return { ok: true, seasonId: season.id, seasonCode: season.code };
}

export async function kiemTruocThuAction(
  _previous: KiemTruocState,
  formData: FormData,
): Promise<KiemTruocState> {
  try {
    const auth = await authorize();
    if (!auth.ok) return fail(auth.message);

    const templateId = String(formData.get("template_id") ?? "").trim();
    if (!templateId) return fail("Chưa chọn mẫu thư.");
    const { row, error } = await getEmailTemplate(templateId);
    if (error) return fail(error);
    if (!row) return fail("Không tìm thấy mẫu thư.");
    if (row.seasonId !== auth.seasonId)
      return fail("Mẫu thư này thuộc mùa khác.");
    if (templateUsesRecapStats(row)) return fail(RECAP_STATS_ELSEWHERE_MESSAGE);

    const resolved = resolveAudienceChoice({
      audience: formData.get("audience"),
      eventId: formData.get("event_id"),
      coversSeries: formData.get("covers_series"),
      month: formData.get("audience_month"),
    });
    if (!resolved.ok) return fail(resolved.message);
    const { audience, eventId, coversSeries, month } = resolved.choice;

    // Danh sách tùy chỉnh (VAM00057 đợt 2): dựng bằng đúng hàm của xem trước và gửi, chỉ những người
    // đang tick; kèm cảnh báo đối chiếu với Database.
    let sendable: BulkRecipient[];
    const canhBao: string[] = [];
    if (audience === "custom") {
      const built = await dungDanhSachTuyChinh(formData, auth.seasonId);
      if (!built.ok) return fail(built.message);
      const selected = selectCustomRecipients(
        built.value.partition.sendable,
        formData.getAll("recipient_key"),
      );
      if (!selected.ok) return fail(selected.message);
      sendable = selected.rows;
      if (built.value.anhXaBiTat) canhBao.push(ANH_XA_CHUA_BAT);
      for (const person of sendable) {
        if (person.doiChieu?.trangThai === "canh_bao" && person.doiChieu.lyDo) {
          canhBao.push(
            `${person.fullName || person.email}: ${person.doiChieu.lyDo}`,
          );
        }
      }
    } else {
      const recipients = await listBulkRecipients(
        audience === "event"
          ? { seasonId: auth.seasonId, audience, eventId, coversSeries }
          : audience === RECAP_AUDIENCE
            ? { seasonId: auth.seasonId, audience, month: month ?? null }
            : { seasonId: auth.seasonId, audience },
      );
      if (recipients.error) return fail(recipients.error);
      sendable = recipients.partition.sendable;
    }
    if (!sendable.length) return fail("Nhóm này chưa có ai nhận được thư.");

    const bodyHtml = laMauThietKe(row.bodyHtml)
      ? locHtmlThu(row.bodyHtml)
      : null;
    const rows = sendable.map((person) => ({
      key: recipientKey(person),
      fullName: person.fullName,
      values: buildRecipientValues({
        kind: row.kind,
        recipient: person,
        seasonCode: auth.seasonCode,
      }),
    }));
    const ketQua = kiemTruocNguoiNhan({
      kind: row.kind,
      subject: row.subject,
      body: row.body,
      bodyHtml,
      rows,
    });

    // Xem trước: người admin chọn; chưa chọn thì người đầu tiên có vấn đề, không có thì người đầu tiên.
    const wanted = String(formData.get("preview_key") ?? "").trim();
    const target =
      rows.find((item) => item.key === wanted) ??
      rows.find((item) => item.key === ketQua.dong[0]?.key) ??
      rows[0];
    const text = renderTemplate({
      kind: row.kind,
      subject: row.subject,
      body: row.body,
      values: target.values,
    });
    const html = bodyHtml
      ? renderTemplateHtml({
          kind: row.kind,
          html: bodyHtml,
          values: target.values,
        })
      : null;
    const loi = !text.ok
      ? text.message
      : html && !html.ok
        ? html.message
        : null;

    return {
      ok: true,
      message: null,
      ketQua,
      xemTruoc:
        text.ok && (!html || html.ok)
          ? {
              key: target.key,
              fullName: target.fullName,
              subject: text.subject,
              html: html?.ok
                ? dungThanThuHtml(html.html)
                : textToHtmlEmail(text.body),
            }
          : null,
      canhBao: canhBao.slice(0, KIEM_TRUOC_MAX_DONG),
      xemTruocLoi: loi
        ? `${target.fullName}: ${loi} Thư của người này sẽ không được gửi.`
        : null,
    };
  } catch (caught) {
    console.error("[kiemTruocThuAction]", caught);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}
