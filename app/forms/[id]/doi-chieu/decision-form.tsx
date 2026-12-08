"use client";

// React 18.3: useFormState của react-dom, KHÔNG phải useActionState (qua cả bốn cổng rồi trắng trang).
import { useFormState, useFormStatus } from "react-dom";
import { saveRosterDecisionAction } from "./actions";
import { INITIAL_ROSTER_DECISION_STATE } from "./decision-state";

export type DecisionOption = { value: string; label: string };

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-vam-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-vam-green/90 disabled:opacity-60"
    >
      {pending ? "Đang lưu…" : label}
    </button>
  );
}

/** Một ô chọn + nút lưu cho một dòng; options rỗng = nút "Bỏ duyệt". */
export function RosterDecisionForm(props: {
  formId: string;
  role: string;
  season: string;
  responseId: string;
  options: DecisionOption[];
}) {
  const [state, action] = useFormState(saveRosterDecisionAction.bind(null, props.formId), INITIAL_ROSTER_DECISION_STATE);
  const undo = props.options.length === 0;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2" data-testid={undo ? "roster-undo-form" : "roster-decision-form"}>
      <input type="hidden" name="role" value={props.role} />
      <input type="hidden" name="season" value={props.season} />
      <input type="hidden" name="responseId" value={props.responseId} />
      {undo ? (
        <input type="hidden" name="choice" value="bo" />
      ) : (
        <select name="choice" required defaultValue="" className="rounded-md border border-vam-line px-2 py-1 text-xs" aria-label="Quyết định">
          <option value="" disabled>
            Chọn…
          </option>
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      <SubmitButton label={undo ? "Bỏ duyệt" : "Lưu"} />
      {state.message ? (
        <span role="status" className={state.ok ? "text-xs text-vam-green" : "text-xs text-red-700"}>
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
