"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useFormState } from "react-dom";
import { recapUploadAction, type RecapPreviewRowView, type RecapUploadState } from "@/app/actions/recap-upload";
import { RECAP_FILE_FIELD, type DuplicateRef } from "@/lib/recap-upload-core";
import type { Season } from "@/lib/types";

const initialState: RecapUploadState = { ok: false, message: null, stage: "idle" };

function displayDate(value: string | null) {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function SubmitButton({ intent, label, onPick, primary, pending }: { intent: "preview" | "confirm"; label: string; onPick: (intent: string) => void; primary?: boolean; pending: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={() => onPick(intent)}
      className={
        primary
          ? "rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          : "rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-vam-ink disabled:opacity-50"
      }
    >
      {pending ? "Đang xử lý…" : label}
    </button>
  );
}

function duplicateText(dup: DuplicateRef) {
  const why = dup.reason === "link" ? "cùng link Facebook" : "cùng cặp, cùng ngày";
  if (dup.kind === "file") return `Dòng ${dup.excelRow} trong file (${why}): ${dup.link}`;
  return `Bài đã có ngày ${displayDate(dup.date)} (${why}): ${dup.link ?? "không có link"}`;
}

function PreviewTable({ rows }: { rows: RecapPreviewRowView[] }) {
  return (
    <div className="vam-table-frame">
      <table className="min-w-full text-left text-xs" data-testid="recap-upload-preview">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            <th className="px-2 py-1">Dòng</th>
            <th className="px-2 py-1">Mã mentee</th>
            <th className="px-2 py-1">Mentor / Mentee</th>
            <th className="px-2 py-1">Ngày đăng</th>
            <th className="px-2 py-1">Kết quả</th>
            <th className="px-2 py-1">Giữ?</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.excelRow} className="border-t border-slate-100 align-top" data-row={row.excelRow}>
              <td className="px-2 py-1">{row.excelRow}</td>
              <td className="px-2 py-1">{row.menteeCode || "—"}</td>
              <td className="px-2 py-1">
                {row.mentorName || "—"} / {row.menteeName || "—"}
                <p className="break-all text-slate-500">{row.link}</p>
              </td>
              <td className="px-2 py-1">{displayDate(row.postedDate)}</td>
              <td className="px-2 py-1">
                {!row.valid ? (
                  <ul className="text-red-700">
                    {row.errors.map((error) => (
                      <li key={error}>Lỗi — không ghi: {error}</li>
                    ))}
                  </ul>
                ) : (
                  <>
                    {row.duplicates.length ? (
                      <ul className="text-amber-700">
                        {row.duplicates.map((dup) => (
                          <li key={dup.kind === "db" ? dup.recapId : `f${dup.excelRow}`}>Nghi trùng: {duplicateText(dup)}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-emerald-700">Hợp lệ — sẽ ghi</span>
                    )}
                    {row.warnings.map((warning) => (
                      <p key={warning} className="text-amber-700">
                        Cảnh báo (ghi ở trạng thái cần xem lại): {warning}
                      </p>
                    ))}
                  </>
                )}
              </td>
              <td className="px-2 py-1">
                {row.valid && row.duplicates.length ? (
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" name="keep" value={row.keepValue} defaultChecked={row.defaultKeep} />
                    Giữ
                  </label>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Tải lên nhiều recap bằng một file Excel (VAM00042). Hai bước trên cùng một biểu mẫu: "Xem trước"
 * không ghi gì; "Xác nhận ghi" gửi lại chính file đó để máy chủ đọc và kiểm lại từ đầu.
 */
export function RecapUploadForm({ seasons, defaultSeasonCode }: { seasons: Season[]; defaultSeasonCode?: string }) {
  const [state, formAction] = useFormState(recapUploadAction, initialState);
  const intentRef = useRef<HTMLInputElement>(null);
  const pick = (intent: string) => {
    if (intentRef.current) intentRef.current.value = intent;
  };
  const [pending, startTransition] = useTransition();
  // Gọi action bằng tay thay vì <form action>: form action tự xoá biểu mẫu sau khi chạy, và bước xác
  // nhận CẦN chính file đã chọn còn nằm trong ô để máy chủ đọc lại.
  const [choice, setChoice] = useState<{ token?: string; kept: number } | null>(null);
  const rows = state.rows ?? [];
  const clean = rows.filter((row) => row.valid && !row.duplicates.length).length;
  const defaultKept = rows.filter((row) => row.valid && row.duplicates.length && row.defaultKeep).length;
  const planned = clean + (choice && choice.token === state.previewToken ? choice.kept : defaultKept);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  const preview = state.stage === "preview" && state.summary && state.rows;

  return (
    <form
      onSubmit={submit}
      onChange={(event) => setChoice({ token: state.previewToken, kept: event.currentTarget.querySelectorAll('input[name="keep"]:checked').length })}
      className="space-y-3" data-testid="recap-upload-form">
      <p className="text-sm text-slate-600">
        Mỗi dòng một recap của một mentee. Cột: STT, Thời gian đăng, Mã code Mentee, Hình thức mentoring, Tên Mentor, Tên Mentee,
        Nội dung bài đăng, Link Facebook.{" "}
        <a href="/api/exports/recap-mau" className="font-semibold text-vam-green underline">
          Tải file mẫu
        </a>
      </p>
      <input ref={intentRef} type="hidden" name="intent" defaultValue="preview" />
      {preview && state.fingerprint ? <input type="hidden" name="fingerprint" value={state.fingerprint} /> : null}
      {preview && state.previewToken ? <input type="hidden" name="preview_token" value={state.previewToken} /> : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-vam-ink">Mùa</span>
          <select name="season_code" defaultValue={defaultSeasonCode} className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {seasons.map((season) => (
              <option key={season.id} value={season.code ?? ""}>
                {season.code} {season.name ? `— ${season.name}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-vam-ink">File Excel (.xlsx)</span>
          <input type="file" name={RECAP_FILE_FIELD} accept=".xlsx" className="text-sm" />
        </label>
        <SubmitButton intent="preview" label="Xem trước" onPick={pick} pending={pending} />
      </div>

      {state.message ? (
        <p role="status" className={state.ok ? "text-sm text-emerald-700" : "text-sm text-red-700"}>
          {state.message}
        </p>
      ) : null}

      {preview ? (
        <div className="space-y-3" key={state.previewToken}>
          <ul className="grid gap-2 text-sm sm:grid-cols-4" data-testid="recap-upload-summary">
            <li>Tổng dòng: <strong>{state.summary!.total}</strong></li>
            <li>Hợp lệ, dự kiến ghi: <strong data-testid="recap-upload-planned">{planned}</strong></li>
            <li>Không hợp lệ (tự loại): <strong>{state.summary!.invalidCount}</strong></li>
            <li>Nghi trùng: <strong>{state.summary!.duplicateCount}</strong></li>
          </ul>
          <PreviewTable rows={state.rows!} />
          <p className="text-xs text-slate-500">
            Dòng nghi trùng chỉ được ghi khi đánh dấu &quot;Giữ&quot;. Giữ nguyên file đã chọn khi bấm xác nhận — máy chủ đọc lại file và kiểm lại toàn bộ.
          </p>
          <SubmitButton intent="confirm" label="Xác nhận ghi" onPick={pick} pending={pending} primary />
        </div>
      ) : null}
    </form>
  );
}
