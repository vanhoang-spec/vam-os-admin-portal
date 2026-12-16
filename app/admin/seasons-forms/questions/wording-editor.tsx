"use client";

import { useFormState } from "react-dom";
import { saveBuiltinWordingAction } from "@/app/actions/application-form-questions";
import { InlineActionMessage, LoadingButton } from "@/components/action-feedback";
import type { BuiltinField } from "@/lib/application-form-catalog";
import type { OptionEditPolicy, OptionEditorRow } from "@/lib/application-form-option-edits-core";
import { OptionsEditor } from "./options-editor";
import {
  QUESTION_DESCRIPTION_MAX,
  QUESTION_LABEL_MAX,
  initialFormQuestionActionState,
  type BuiltinWording,
  type FormQuestionRole
} from "@/lib/application-form-questions-core";

const FIELD_CLASS =
  "mt-1 w-full rounded-md border border-vam-line bg-white px-3 py-2 text-sm leading-6 text-vam-ink outline-none focus:border-vam-green focus:ring-2 focus:ring-vam-mint";

/** Lựa chọn trả lời của câu (VAM00055); thiếu = câu không có / không sửa được lựa chọn. */
export type WordingEditorOptions = {
  policy: OptionEditPolicy;
  rows: OptionEditorRow[];
  customized: boolean;
  unavailable: boolean;
};

/** Một câu có sẵn: câu khoá chỉ hiện, câu còn lại sửa được câu chữ (và lựa chọn, nếu có). */
export function WordingEditor({
  role,
  field,
  current,
  options
}: {
  role: FormQuestionRole;
  field: BuiltinField;
  current?: BuiltinWording[string];
  options?: WordingEditorOptions;
}) {
  const [state, action] = useFormState(saveBuiltinWordingAction, initialFormQuestionActionState);
  const label = current?.label ?? field.label;
  if (field.locked) {
    return (
      <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-500">
        🔒 {label}
      </p>
    );
  }
  const description = current?.description ?? field.description;
  return (
    <details className="rounded-md border border-vam-line bg-white px-3 py-2">
      <summary className="cursor-pointer text-sm text-vam-ink">
        {label}
        {current ? <span className="ml-2 text-xs text-amber-700">đã sửa chữ</span> : null}
        {options?.customized ? <span className="ml-2 text-xs text-amber-700">đã sửa lựa chọn</span> : null}
      </summary>
      <form action={action} key={`${label}|${description}`} className="mt-3 grid gap-2">
        <input type="hidden" name="role" value={role} />
        <input type="hidden" name="field_key" value={field.key} />
        <label className="text-sm font-medium text-vam-ink">
          Câu hỏi
          <input name="label" defaultValue={label} maxLength={QUESTION_LABEL_MAX} className={FIELD_CLASS} />
        </label>
        <label className="text-sm font-medium text-vam-ink">
          Mô tả (để trống = mặc định)
          <textarea name="description" defaultValue={description} maxLength={QUESTION_DESCRIPTION_MAX} rows={2} className={FIELD_CLASS} />
        </label>
        <InlineActionMessage state={state} errorFallback="Không lưu được." />
        <div className="flex flex-wrap gap-2">
          <LoadingButton
            pendingLabel="Đang lưu…"
            className="rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white hover:bg-vam-green/90"
          >
            Lưu chữ
          </LoadingButton>
          {current ? (
            <button type="submit" name="intent" value="reset" className="rounded-md border border-vam-line px-3 py-2 text-sm text-slate-700">
              Về mặc định
            </button>
          ) : null}
        </div>
      </form>
      {options ? (
        <OptionsEditor
          // Lưu xong trang tải lại dữ liệu: dựng lại trình sửa để lựa chọn mới mang đúng mã server đã gán.
          key={JSON.stringify(options.rows)}
          role={role}
          fieldKey={field.key}
          policy={options.policy}
          rows={options.rows}
          customized={options.customized}
          unavailable={options.unavailable}
        />
      ) : null}
    </details>
  );
}
