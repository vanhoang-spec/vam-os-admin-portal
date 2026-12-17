"use client";

import { useFormState, useFormStatus } from "react-dom";
import { ghepRecapChoAction, type GhepRecapState } from "@/app/actions/recap-sync";

function Buttons({ edited }: { edited: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      {edited ? null : (
        <button type="submit" name="intent" value="ghep" disabled={pending} className="rounded-md bg-vam-green px-3 py-2 text-xs font-medium text-white hover:bg-vam-green/90 disabled:opacity-50">
          Ghép vào cặp
        </button>
      )}
      <button type="submit" name="intent" value="bo_qua" disabled={pending} className="rounded-md border border-vam-line bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">
        {edited ? "Đã xem" : "Bỏ qua"}
      </button>
    </>
  );
}

export function GhepRecapForm({ id, menteeCode, edited }: { id: string; menteeCode: string; edited: boolean }) {
  const [state, action] = useFormState<GhepRecapState, FormData>(ghepRecapChoAction, { ok: false, message: "" });
  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      {edited ? null : (
        <input
          name="ma_mentee"
          defaultValue={menteeCode}
          placeholder="Mã mentee"
          aria-label="Mã mentee"
          className="w-36 rounded-md border border-vam-line bg-white px-3 py-2 text-base text-vam-ink sm:text-sm"
        />
      )}
      <Buttons edited={edited} />
      {state.message ? (
        <p role="status" className={`w-full text-xs ${state.ok ? "text-emerald-700" : "text-red-700"}`}>{state.message}</p>
      ) : null}
    </form>
  );
}
