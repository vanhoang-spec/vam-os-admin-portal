"use client";

// useFormState của react-dom, không phải useActionState: dự án chạy React 18.3.1.
import { useFormState, useFormStatus } from "react-dom";
import { scanMenteeNeedsAction, type MenteeNeedsScanState } from "@/app/actions/ai-mentee-needs";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-vam-green px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
    >
      {pending ? "Đang quét…" : "Quét"}
    </button>
  );
}

export function MenteeNeedsScanForm({ seasons }: { seasons: { id: string; label: string }[] }) {
  const [state, action] = useFormState<MenteeNeedsScanState, FormData>(scanMenteeNeedsAction, {});
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-vam-ink">Phạm vi</span>
          <select name="season_id" defaultValue="all" className="rounded-md border border-vam-line px-3 py-2 text-sm">
            <option value="all">Tất cả mùa</option>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <SubmitButton />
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
