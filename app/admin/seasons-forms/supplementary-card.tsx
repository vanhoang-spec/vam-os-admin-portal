"use client";

import { useFormState } from "react-dom";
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
      ? "Mở link đăng ký mentee bổ sung? Ai có link đều nộp được (trừ người đã từng là mentee)."
      : "Đóng link đăng ký mentee bổ sung?";

  return (
    <div>
      <p className="text-sm text-slate-600">
        Link riêng <code className="font-mono">{SUPPLEMENTARY_MENTEE_PATH}</code>, dùng chung câu hỏi với form mentee
        chính, mở / đóng độc lập. Chặn người đã từng là mentee (theo cùng luật chặn của form chính); mỗi người nộp
        một lần trong mùa. Hồ sơ vào chung danh sách hồ sơ mentee, có nhãn “Đợt bổ sung”.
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
