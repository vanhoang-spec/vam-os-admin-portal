"use client";

import { ExternalLink } from "lucide-react";
import { useFormState } from "react-dom";
import { CopyLinkButton } from "./form-control-card";
import { SubmitButton } from "@/components/submit-button";
import { setSupplementaryMenteeStateAction, type SupplementaryActionState } from "@/app/actions/supplementary-intake";
import { SUPPLEMENTARY_MENTEE_PATH, type SupplementaryState } from "@/lib/supplementary-intake-core";
import { formatDateTime } from "@/lib/utils";

const INITIAL: SupplementaryActionState = { ok: false, message: "" };

export function SupplementaryCard({
  state,
  updatedAt,
  updatedByName,
  canToggle
}: {
  state: SupplementaryState;
  updatedAt: string | null;
  updatedByName: string | null;
  canToggle: boolean;
}) {
  const [result, formAction] = useFormState(setSupplementaryMenteeStateAction, INITIAL);
  const next: SupplementaryState = state === "open" ? "closed" : "open";
  const confirmText =
    next === "open"
      ? "Mở link đăng ký mentee bổ sung? Ai có link đều nộp được một lần (trừ người đã từng là mentee)."
      : "Đóng link đăng ký mentee bổ sung?";

  return (
    <div>
      <p className="text-sm text-slate-600">
        Link riêng <code className="font-mono">{SUPPLEMENTARY_MENTEE_PATH}</code>, mở / đóng độc lập. Câu hỏi: dùng
        chung form mentee chính cho tới khi bấm “Sao từ form chính” ở trang{" "}
        <a href="/admin/seasons-forms/questions#form-bo-sung" className="text-vam-green underline">
          Câu hỏi trên form đăng ký
        </a>
        ; sau đó form bổ sung sửa độc lập và nhận thay đổi của form chính qua bước đồng bộ có xác nhận. Chặn người đã
        từng là mentee; mỗi người nộp form bổ sung một lần trong mùa — người đã nộp form chính vẫn nộp được form bổ
        sung. Hồ sơ vào chung danh sách hồ sơ mentee, có nhãn “Đợt bổ sung”.
      </p>
      <p className="mt-3 text-sm">
        Trạng thái:{" "}
        <span
          className={
            state === "open"
              ? "rounded border border-vam-green bg-vam-mint px-2 py-0.5 font-semibold text-vam-green"
              : "rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-semibold text-slate-700"
          }
        >
          {state === "open" ? "MỞ" : "ĐÓNG"}
        </span>
        {updatedAt ? (
          <span className="ml-2 text-xs text-slate-500">
            {formatDateTime(updatedAt)}
            {updatedByName ? ` · ${updatedByName}` : ""}
          </span>
        ) : null}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CopyLinkButton path={SUPPLEMENTARY_MENTEE_PATH} />
        <a
          href={SUPPLEMENTARY_MENTEE_PATH}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-vam-line bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          Mở form
        </a>
      </div>
      {canToggle ? (
        <form
          action={formAction}
          className="mt-3"
          onSubmit={(event) => {
            if (!window.confirm(confirmText)) event.preventDefault();
          }}
        >
          <input type="hidden" name="next_state" value={next} />
          <SubmitButton>{next === "open" ? "Mở link bổ sung" : "Đóng link bổ sung"}</SubmitButton>
        </form>
      ) : (
        <p className="mt-3 text-xs text-amber-800">
          Chỉ Super Admin, hoặc Admin có quyền full_access trên mùa, mới bật / tắt được.
        </p>
      )}
      {result.message ? (
        <p className={`mt-2 text-sm ${result.ok ? "text-vam-green" : "text-red-700"}`}>{result.message}</p>
      ) : null}
    </div>
  );
}
