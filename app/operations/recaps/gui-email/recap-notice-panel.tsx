"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormState } from "react-dom";
import {
  continueBulkSendAction,
  previewRecapNoticeAction,
  sendTestRecapNoticeAction,
  startRecapNoticeAction
} from "@/app/actions/bulk-mail";
import { GuiTiepControls } from "@/app/operations/mail/gui-tiep-toi-het";
import { MailAttachmentPicker, MailAttachmentsField, type MailAttachment } from "@/app/operations/mail/mail-attachments";
import { Result, SubmitButton } from "@/app/operations/mail/send-panel";
import {
  initialBulkMailActionState,
  initialRecapNoticePreviewState,
  type BulkMailActionState
} from "@/lib/bulk-mail-action-types";
import { BULK_SEND_CHUNK } from "@/lib/bulk-mail-core";
import {
  includesMentee,
  includesMentor,
  recapNoticeSignature,
  type RecapNoticeFilter,
  type RecapNoticeTarget
} from "@/lib/bulk-mail-recap-notice-core";
import { maskVietnamDate } from "@/lib/event-datetime";

export type RecapNoticeTemplate = { id: string; name: string; subject: string; approved: boolean };

const BOX = "w-full rounded-md border border-vam-line bg-white px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-vam-green";

/**
 * Màn hình gửi mail thông báo recap (VAM00044).
 *
 * Nút gửi chính thức chỉ hiện khi bản xem trước khớp ĐÚNG mẫu và khoảng ngày đang chọn: đổi một ô là
 * bản xem trước cũ hết hiệu lực, không gửi được thư chưa ai nhìn thấy.
 */
export function RecapNoticePanel({
  seasonId,
  templates,
  runningBatches
}: {
  seasonId: string;
  templates: RecapNoticeTemplate[];
  runningBatches: Array<{ id: string; note: string | null; requestedCount: number; sentCount: number; createdAt: string }>;
}) {
  const [templateChoice, setTemplateChoice] = useState("");
  const [mentorTemplateChoice, setMentorTemplateChoice] = useState("");
  const [target, setTarget] = useState<RecapNoticeTarget>("mentee");
  const [filter, setFilter] = useState<RecapNoticeFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [attachments, setAttachments] = useState<MailAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [preview, previewAction] = useFormState(previewRecapNoticeAction, initialRecapNoticePreviewState);
  const [testState, testAction] = useFormState(sendTestRecapNoticeAction, initialBulkMailActionState);
  const [sendState, sendAction] = useFormState(startRecapNoticeAction, initialBulkMailActionState);
  const [continueState, continueAction] = useFormState(continueBulkSendAction, initialBulkMailActionState);
  const [autoEnd, setAutoEnd] = useState<BulkMailActionState>(initialBulkMailActionState);

  const selected = templates.find((row) => row.id === templateChoice) ?? templates[0] ?? null;
  const mentorSelected = templates.find((row) => row.id === mentorTemplateChoice) ?? templates[0] ?? null;
  const wantMentee = includesMentee(target);
  const wantMentor = includesMentor(target);
  const signature = recapNoticeSignature({
    templateId: selected?.id ?? "",
    mentorTemplateId: mentorSelected?.id ?? "",
    from,
    to,
    target,
    filter
  });
  const fresh = preview.ok && preview.signature === signature;
  const approved = (!wantMentee || Boolean(selected?.approved)) && (!wantMentor || Boolean(mentorSelected?.approved));
  const fields = (
    <>
      <input type="hidden" name="season_id" value={seasonId} />
      <input type="hidden" name="template_id" value={selected?.id ?? ""} />
      <input type="hidden" name="mentor_template_id" value={wantMentor ? mentorSelected?.id ?? "" : ""} />
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="recap_filter" value={filter} />
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
    </>
  );
  const templateOptions = templates.map((row) => (
    <option key={row.id} value={row.id}>
      {row.name}
      {row.approved ? "" : " (chưa duyệt)"}
    </option>
  ));

  return (
    <section className="flex flex-col gap-5 rounded-md border border-vam-line bg-white p-4">
      <div>
        <h2 className="text-sm font-semibold text-vam-ink">1. Nội dung và khoảng ngày</h2>
        <p className="mt-1 text-xs text-slate-600">
          Soạn phần chung (Monthly News, người đạt giải) bằng trình soạn thảo ở{" "}
          <Link href="/operations/mail" className="text-vam-green hover:underline">
            trang Mail
          </Link>
          , chèn ô <code>{"{{ten_nguoi_nhan}}"}</code> và <code>{"{{so_recap}}"}</code> (có thể thêm{" "}
          <code>{"{{tu_ngay}}"}</code>, <code>{"{{den_ngay}}"}</code>) cho phần cá nhân. Thư gửi Mentor dùng một mẫu riêng có ô{" "}
          <code>{"{{tong_hop_recap}}"}</code>: tên từng mentee đang được mentor hướng dẫn, số recap, ngày đăng và link từng bài
          trong khoảng ngày. Mẫu phải được duyệt trước khi gửi chính thức.
        </p>
      </div>

      {selected ? (
        <form action={previewAction} className="grid gap-4 sm:grid-cols-4" data-testid="recap-notice-preview-form">
          {fields}
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block font-medium text-vam-ink">Gửi cho</span>
            <select value={target} onChange={(event) => setTarget(event.target.value as RecapNoticeTarget)} className={BOX} aria-label="Gửi cho">
              <option value="mentee">Mentee</option>
              <option value="mentor">Mentor (thư tổng hợp recap của các mentee)</option>
              <option value="both">Cả Mentee và Mentor</option>
            </select>
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block font-medium text-vam-ink">Tình trạng Recap trong khoảng</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value as RecapNoticeFilter)} className={BOX} aria-label="Tình trạng Recap">
              <option value="all">Tất cả</option>
              <option value="has">Đã có Recap</option>
              <option value="none">Chưa có Recap</option>
            </select>
          </label>
          {wantMentee ? (
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-medium text-vam-ink">{wantMentor ? "Mẫu thư cho mentee" : "Mẫu thư"}</span>
              <select value={selected.id} onChange={(event) => setTemplateChoice(event.target.value)} className={BOX} aria-label="Mẫu thư">
                {templateOptions}
              </select>
            </label>
          ) : null}
          {wantMentor && mentorSelected ? (
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-medium text-vam-ink">Mẫu thư cho mentor</span>
              <select
                value={mentorSelected.id}
                onChange={(event) => setMentorTemplateChoice(event.target.value)}
                className={BOX}
                aria-label="Mẫu thư cho mentor"
              >
                {templateOptions}
              </select>
            </label>
          ) : null}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-vam-ink">Từ ngày</span>
            <input value={from} onChange={(event) => setFrom(maskVietnamDate(event.target.value))} placeholder="dd/mm/yyyy" inputMode="numeric" autoComplete="off" className={BOX} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-vam-ink">Đến ngày (tính cả ngày này)</span>
            <input value={to} onChange={(event) => setTo(maskVietnamDate(event.target.value))} placeholder="dd/mm/yyyy" inputMode="numeric" autoComplete="off" className={BOX} />
          </label>
          {fresh ? (
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-medium text-vam-ink">{preview.mentorRows ? "Xem thư của" : "Xem thư của mentee"}</span>
              <select key={preview.personId ?? ""} name="person_id" defaultValue={preview.personId ?? ""} className={BOX}>
                {preview.rows.map((row) => (
                  <option key={row.personId} value={row.personId}>
                    {preview.mentorRows ? "Mentee · " : ""}
                    {row.fullName} — {row.count} recap
                  </option>
                ))}
                {(preview.mentorRows ?? []).map((row) => (
                  <option key={`mentor:${row.personId}`} value={`mentor:${row.personId}`}>
                    Mentor · {row.fullName} — {row.mentees} mentee, {row.count} recap
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="self-end">
            <SubmitButton label="Xem trước" busyLabel="Đang đếm…" tone="quiet" />
          </div>
        </form>
      ) : (
        <p className="text-sm text-slate-600">Chưa có mẫu thư nào. Soạn một mẫu ở trang Mail trước.</p>
      )}

      {preview.message ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {preview.message}
        </p>
      ) : null}
      {preview.ok && !fresh ? (
        <p className="text-sm text-amber-800">Mẫu thư, đối tượng, bộ lọc hoặc khoảng ngày đã đổi. Bấm “Xem trước” lại.</p>
      ) : null}

      {fresh && preview.stats ? (
        <div className="flex flex-col gap-3 border-t border-vam-line pt-4" data-testid="recap-notice-preview">
          <h2 className="text-sm font-semibold text-vam-ink">2. Xem trước</h2>
          {preview.mentorRows ? (
            <p className="text-sm text-vam-ink" data-testid="recap-notice-counts">
              <strong>{preview.menteeSendable ?? 0}</strong> thư mentee và <strong>{preview.mentorSendable ?? 0}</strong> thư tổng hợp
              cho mentor sẽ được gửi (đã áp bộ lọc tình trạng recap). Mỗi mentor chỉ thấy recap của các mentee đang được mình hướng dẫn.
            </p>
          ) : (
            <p className="text-sm text-vam-ink" data-testid="recap-notice-counts">
              <strong>{preview.sendable}</strong> mentee nhận thư
              {filter === "all" ? (
                <>
                  , tổng <strong>{preview.stats.recaps}</strong> recap trong khoảng; <strong>{preview.stats.zero}</strong> mentee có 0 recap.
                </>
              ) : (
                <> ({filter === "has" ? "chỉ người đã có recap" : "chỉ người chưa có recap"} trong khoảng).</>
              )}
            </p>
          )}
          {preview.crossDuplicates?.length ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="recap-notice-duplicates">
              {preview.crossDuplicates.length} người vừa là mentee vừa là mentor nên chỉ nhận thư mentee, không nhận thêm thư mentor:{" "}
              {preview.crossDuplicates.join(", ")}.
            </p>
          ) : null}
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="recap-notice-fallback">
            {preview.stats.fallbackInRange} recap trong khoảng thiếu ngày đăng nên phải dùng ngày gặp thay thế (cả mùa có{" "}
            {preview.stats.missingPosted} recap thiếu ngày đăng). Bài của đợt quét Facebook trước 01/12/2026 luôn tính trong tháng
            11/2026: gặp trước tháng 11 thì tính ngày 08/11/2026.
            {preview.stats.noDate ? ` ${preview.stats.noDate} recap không có ngày nào nên không được tính.` : ""}
            {preview.stats.unlinked ? ` ${preview.stats.unlinked} recap trong khoảng chưa nối với mentee nên không được tính.` : ""}
          </p>
          {preview.unreachable.length ? (
            <details className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <summary className="cursor-pointer">{preview.unreachable.length} người không nhận được thư</summary>
              <ul className="mt-2">
                {preview.unreachable.map((row, index) => (
                  <li key={index}>{row}</li>
                ))}
              </ul>
            </details>
          ) : null}
          <p className="text-sm font-semibold text-vam-ink">{preview.subject}</p>
          <iframe title="Xem trước thư hoàn chỉnh" sandbox="" srcDoc={preview.html} className="h-[480px] w-full rounded border border-vam-line bg-white" />
        </div>
      ) : null}

      {selected ? (
        <div className="flex flex-col gap-3 border-t border-vam-line pt-4">
          <MailAttachmentPicker files={attachments} onChange={setAttachments} onBusyChange={setUploading} />
          <h2 className="text-sm font-semibold text-vam-ink">3. Gửi thử</h2>
          <form action={testAction} className="flex flex-wrap items-center gap-3">
            {fields}
            <MailAttachmentsField files={attachments} />
            <SubmitButton label="Gửi thử cho tôi" busyLabel="Đang gửi thử…" tone="quiet" disabled={uploading} />
            <p className="text-xs text-slate-500">
              Chỉ tới email của bạn. Bạn là mentee (hay mentor) trong mùa thì dùng số liệu thật của bạn, không thì dữ liệu mẫu. Chọn cả
              hai đối tượng thì nhận hai bản thử.
            </p>
          </form>
          <Result state={testState} />
        </div>
      ) : null}

      {fresh && selected ? (
        <div className="flex flex-col gap-3 border-t border-vam-line pt-4">
          <h2 className="text-sm font-semibold text-vam-ink">4. Gửi chính thức</h2>
          {approved ? (
            <form action={sendAction} className="flex flex-col gap-3" data-testid="recap-notice-send-form">
              {fields}
              <MailAttachmentsField files={attachments} />
              <p className="text-sm text-vam-ink">
                Sắp gửi <strong>{preview.sendable}</strong> lá thư. Mỗi lần chạy tối đa {BULK_SEND_CHUNK} thư, phần còn lại bấm “Gửi
                tiếp”. Số liệu chốt lúc bấm gửi. Thư đã gửi không thu hồi được.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-medium text-vam-ink">
                  <span className="mb-1 block">Gõ lại số {preview.sendable} để xác nhận</span>
                  <input name="confirm_count" inputMode="numeric" autoComplete="off" className="w-40 rounded-md border border-vam-line px-3 py-2 text-sm" />
                </label>
                <SubmitButton label="Bắt đầu gửi" busyLabel="Đang gửi…" disabled={uploading} />
              </div>
            </form>
          ) : (
            <p className="text-sm text-amber-800">Mẫu thư đang chọn chưa được duyệt. Duyệt ở trang Mail rồi mới gửi chính thức được.</p>
          )}
        </div>
      ) : null}
      <Result state={sendState} />

      {runningBatches.length ? (
        <div className="border-t border-vam-line pt-4">
          <h2 className="text-sm font-semibold text-vam-ink">Lô thông báo recap đang gửi dở</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {runningBatches.map((batch) => (
              <li key={batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-vam-line px-3 py-2 text-sm">
                <span>
                  {batch.note ?? "Lô gửi"} · {batch.createdAt} · đã gửi {batch.sentCount}/{batch.requestedCount}
                </span>
                <GuiTiepControls batchId={batch.id} continueAction={continueAction} onEnd={setAutoEnd} />
              </li>
            ))}
          </ul>
          <Result state={continueState} />
        </div>
      ) : null}
      <Result state={autoEnd} />
    </section>
  );
}
