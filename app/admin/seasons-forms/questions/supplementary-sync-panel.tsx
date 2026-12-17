"use client";

import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/submit-button";
import {
  applySupplementarySyncAction,
  copyMainToSupplementaryAction,
  type SupplementaryActionState
} from "@/app/actions/supplementary-intake";
import type { SyncPlanEntry } from "@/lib/supplementary-form-sync-core";

const INITIAL: SupplementaryActionState = { ok: false, message: "" };

function preview(value: unknown): string {
  if (value === null || value === undefined) return "(mặc định / không có)";
  if (Array.isArray(value)) {
    return value
      .map((o) => (o && typeof o === "object" ? `${(o as { label?: string }).label ?? ""}${(o as { hidden?: boolean }).hidden ? " (ẩn)" : ""}` : String(o)))
      .join(" · ");
  }
  const v = value as Record<string, unknown>;
  const parts = [v.label, v.description].filter((x) => typeof x === "string" && x) as string[];
  if (Array.isArray(v.options) && v.options.length > 0) parts.push(`Lựa chọn: ${(v.options as string[]).join(" · ")}`);
  if (typeof v.required === "boolean") parts.push(v.required ? "Bắt buộc" : "Không bắt buộc");
  return parts.join(" — ") || "(trống)";
}

function Message({ state }: { state: SupplementaryActionState }) {
  if (!state.message) return null;
  return <p className={`mt-2 text-sm ${state.ok ? "text-vam-green" : "text-red-700"}`}>{state.message}</p>;
}

export function CopyFromMainForm({ initialized }: { initialized: boolean }) {
  const [state, action] = useFormState(copyMainToSupplementaryAction, INITIAL);
  return (
    <form action={action} className="rounded-md border border-dashed border-vam-line p-3 text-sm">
      <p className="text-slate-600">
        {initialized
          ? "Làm lại từ đầu: chép đè TOÀN BỘ form chính sang form bổ sung, bỏ mọi tuỳ chỉnh riêng (kể cả câu hỏi chỉ có ở form bổ sung). Đơn đã nộp giữ nguyên."
          : "Form bổ sung đang dùng chung câu hỏi với form mentee chính. Bấm sao để tách riêng: form bổ sung nhận bản sao của form chính, sau đó sửa độc lập."}
      </p>
      <label className="mt-2 flex items-center gap-2">
        <input type="checkbox" name="confirm" value="yes" required />
        <span>{initialized ? "Tôi hiểu mọi tuỳ chỉnh riêng của form bổ sung sẽ mất" : "Tách form bổ sung khỏi form chính"}</span>
      </label>
      <SubmitButton className="mt-2" pendingText="Đang sao…">
        {initialized ? "Sao lại từ form chính" : "Sao từ form chính"}
      </SubmitButton>
      <Message state={state} />
    </form>
  );
}

const STATUS_TEXT: Record<SyncPlanEntry["status"], string> = {
  auto: "Chưa tuỳ chỉnh riêng → sẽ áp",
  same: "Form bổ sung đã giống → chỉ ghi nhận",
  conflict: "XUNG ĐỘT: form bổ sung đã tuỳ chỉnh riêng"
};

export function SyncPanel({ plan }: { plan: SyncPlanEntry[] }) {
  const [state, action] = useFormState(applySupplementarySyncAction, INITIAL);
  if (plan.length === 0) {
    return <p className="text-sm text-slate-600">Form bổ sung đã nhận đủ thay đổi của form chính.</p>;
  }
  const conflicts = plan.filter((p) => p.status === "conflict").length;
  return (
    <form
      action={action}
      className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm"
      onSubmit={(event) => {
        if (!window.confirm("Áp các thay đổi đã liệt kê sang form bổ sung?")) event.preventDefault();
      }}
    >
      <p className="font-semibold text-amber-900">
        Form chính có {plan.length} thay đổi chưa đồng bộ sang form bổ sung
        {conflicts > 0 ? ` (${conflicts} xung đột)` : ""}.
      </p>
      <p className="mt-1 text-slate-700">
        Mục chưa tuỳ chỉnh riêng sẽ được áp. Mục xung đột mặc định GIỮ bản của form bổ sung; tick “Ghi đè” ở mục nào
        muốn lấy bản của form chính.
      </p>
      <ul className="mt-3 grid gap-2">
        {plan.map((entry) => (
          <li key={entry.key} className="rounded border border-vam-line bg-white p-2">
            <input type="hidden" name="item" value={entry.key} />
            <p className="font-medium text-vam-ink">
              {entry.title} <span className="text-xs font-normal text-slate-500">· {entry.summary}</span>
            </p>
            <p className={`text-xs ${entry.status === "conflict" ? "font-semibold text-red-700" : "text-slate-600"}`}>
              {STATUS_TEXT[entry.status]}
            </p>
            <p className="mt-1 text-xs text-slate-600">Form chính: {preview(entry.main)}</p>
            {entry.status === "conflict" ? (
              <>
                <p className="text-xs text-slate-600">Form bổ sung: {preview(entry.variant)}</p>
                <label className="mt-1 flex items-center gap-2 text-xs">
                  <input type="checkbox" name="overwrite" value={entry.key} />
                  <span>Ghi đè bằng bản của form chính</span>
                </label>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <SubmitButton className="mt-3" pendingText="Đang đồng bộ…">
        Xác nhận đồng bộ
      </SubmitButton>
      <Message state={state} />
    </form>
  );
}
