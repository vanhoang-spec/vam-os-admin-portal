"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import type { CrossProfileState, CrossRegistrationState } from "@/lib/cross-mentoring-core";
import { CROSS_PROFILE_STATE_LABELS, CROSS_REGISTRATION_STATE_LABELS } from "@/lib/cross-mentoring-core";
import { cn } from "@/lib/utils";

export const inputClass =
  "h-10 w-full rounded-md border border-vam-line bg-white px-3 text-sm text-vam-ink outline-none focus:border-vam-green focus:ring-2 focus:ring-vam-mint";
const button = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";
export const primaryButton = `${button} bg-vam-green text-white hover:bg-vam-green/90`;
export const outlineButton = `${button} border border-vam-line bg-white text-vam-green hover:bg-vam-mint`;
export const dangerButton = `${button} bg-red-600 text-white hover:bg-red-700`;
export const smallButton = "rounded-md border border-vam-line bg-white px-2.5 py-1.5 text-xs font-medium text-vam-green hover:bg-vam-mint disabled:opacity-50";

/** Cửa sổ: kín màn hình trên điện thoại, nổi giữa trang trên máy tính. Esc để đóng. */
export function Modal({ title, onClose, children, footer, alert, size = "lg" }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Lỗi / câu hỏi: nằm ngoài phần cuộn để luôn thấy được. */
  alert?: React.ReactNode;
  size?: "sm" | "lg";
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    panel.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 sm:p-4">
      <div
        ref={panel}
        tabIndex={-1}
        className={cn("flex h-full w-full flex-col bg-white shadow-xl outline-none sm:h-auto sm:max-h-[92vh] sm:rounded-lg", size === "sm" ? "sm:max-w-lg" : "sm:max-w-6xl")}
      >
        <div className="flex items-center justify-between gap-3 border-b border-vam-line px-4 py-3">
          <h2 id={titleId} className="text-lg font-semibold text-vam-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng cửa sổ" className="rounded-md p-2 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {alert ? <div className="max-h-[40vh] overflow-y-auto border-t border-vam-line px-4 py-3">{alert}</div> : null}
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-vam-line px-4 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

/** Bộ lọc chọn nhiều giá trị. Không chọn gì = không lọc. */
export function MultiFilter<T extends string>({ label, options, value, onChange, labels }: {
  label: string;
  options: readonly T[];
  value: readonly T[];
  onChange: (next: T[]) => void;
  labels?: Partial<Record<T, string>>;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (box.current?.open && !box.current.contains(event.target as Node)) box.current.open = false;
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);
  return (
    <details ref={box} className="relative">
      <summary
        className={cn(
          "flex h-10 cursor-pointer list-none items-center rounded-md border px-3 text-sm [&::-webkit-details-marker]:hidden",
          value.length ? "border-vam-green bg-vam-mint font-medium text-vam-ink" : "border-vam-line bg-white text-slate-600"
        )}
      >
        {label}{value.length ? ` (${value.length})` : ""} ▾
      </summary>
      <fieldset className="z-20 max-h-72 overflow-y-auto max-sm:fixed max-sm:inset-x-4 max-sm:bottom-4 sm:absolute sm:left-0 sm:mt-1 sm:w-64 rounded-md border border-vam-line bg-white p-2 shadow-lg">
        <legend className="sr-only">{label}</legend>
        {options.length ? null : <p className="px-2 py-1 text-sm text-slate-500">Chưa có lựa chọn.</p>}
        {options.map((option) => (
          <label key={option} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={value.includes(option)}
              onChange={(event) => onChange(event.target.checked ? [...value, option] : value.filter((v) => v !== option))}
            />
            <span>{labels?.[option] ?? option}</span>
          </label>
        ))}
      </fieldset>
    </details>
  );
}

const tag = "inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium";

export function StateTag({ state }: { state: CrossRegistrationState }) {
  const tone = state === "long_waiting" ? "bg-amber-100 text-amber-800" : state === "grouped" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700";
  return <span className={cn(tag, tone)}>{CROSS_REGISTRATION_STATE_LABELS[state]}</span>;
}

/** Chỉ hiện khi có điều cần để ý: "Có hồ sơ" là bình thường. */
export function ProfileTag({ profile }: { profile: CrossProfileState }) {
  if (profile === "linked") return null;
  return <span className={cn(tag, profile === "deleted" ? "bg-red-100 text-red-800" : "bg-orange-100 text-orange-800")}>{CROSS_PROFILE_STATE_LABELS[profile]}</span>;
}

export function Notice({ tone, children }: { tone: "ok" | "error" | "warn"; children: React.ReactNode }) {
  const color = tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-700";
  return <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-md border px-3 py-2 text-sm", color)}>{children}</div>;
}
