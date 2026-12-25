"use client";

import { useRouter } from "next/navigation";
// useFormState của react-dom, không phải useActionState: dự án chạy React 18.3.1.
import { useFormState, useFormStatus } from "react-dom";
import { scanMenteeNeedsAction, type MenteeNeedsScanState } from "@/app/actions/ai-mentee-needs";

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="rounded-md bg-vam-green px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
    >
      {pending ? "Đang quét… (1–2 phút)" : "Quét"}
    </button>
  );
}

export function MenteeNeedsScanForm({
  seasons,
  selected,
  disabled
}: {
  seasons: { id: string; label: string }[];
  /** id mùa, hoặc "all". Thống kê và Insight trên trang theo đúng phạm vi này. */
  selected: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const [state, action] = useFormState<MenteeNeedsScanState, FormData>(scanMenteeNeedsAction, {});
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-vam-ink">Phạm vi</span>
          <select
            key={selected}
            name="season_id"
            defaultValue={selected}
            onChange={(e) => router.push(`/ai/nhu-cau-mentee?mua=${encodeURIComponent(e.target.value)}`)}
            className="rounded-md border border-vam-line px-3 py-2 text-sm"
          >
            <option value="all">Tất cả mùa</option>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <SubmitButton disabled={disabled} />
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p role="status" className="text-sm text-green-800">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
