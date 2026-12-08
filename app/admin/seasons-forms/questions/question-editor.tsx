"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import {
  archiveFormQuestionAction,
  moveFormQuestionAction,
  saveFormQuestionAction
} from "@/app/actions/application-form-questions";
import { InlineActionMessage, LoadingButton } from "@/components/action-feedback";
import {
  FORM_QUESTION_TYPES,
  FORM_QUESTION_TYPE_LABELS,
  QUESTION_DESCRIPTION_MAX,
  QUESTION_LABEL_MAX,
  initialFormQuestionActionState,
  isChoiceType,
  type FormQuestion,
  type FormQuestionRole,
  type FormQuestionType
} from "@/lib/application-form-questions-core";
import { BUILTIN_FIELDS } from "@/lib/application-form-catalog";

const FIELD_CLASS =
  "mt-1 w-full rounded-md border border-vam-line bg-white px-3 py-2 text-sm leading-6 text-vam-ink outline-none focus:border-vam-green focus:ring-2 focus:ring-vam-mint";

const LF = String.fromCharCode(10);

const SMALL_BUTTON =
  "rounded-md border border-vam-line bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40";

export function QuestionEditor({
  role,
  question,
  isFirst,
  isLast
}: {
  role: FormQuestionRole;
  question: FormQuestion | null;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [saveState, saveAction] = useFormState(saveFormQuestionAction, initialFormQuestionActionState);
  const [archiveState, archiveAction] = useFormState(archiveFormQuestionAction, initialFormQuestionActionState);
  const [moveState, moveAction] = useFormState(moveFormQuestionAction, initialFormQuestionActionState);
  const [fieldType, setFieldType] = useState<FormQuestionType>(question?.fieldType ?? "short_text");

  return (
    <div className="rounded-md border border-vam-line bg-white p-3">
      <form action={saveAction} className="grid gap-2">
        <input type="hidden" name="role" value={role} />
        {question ? <input type="hidden" name="id" value={question.id} /> : null}
        <label className="text-sm font-medium text-vam-ink">
          Câu hỏi
          <input name="label" defaultValue={question?.label ?? ""} maxLength={QUESTION_LABEL_MAX} required className={FIELD_CLASS} />
        </label>
        <label className="text-sm font-medium text-vam-ink">
          Mô tả (tuỳ chọn)
          <textarea name="description" defaultValue={question?.description ?? ""} maxLength={QUESTION_DESCRIPTION_MAX} rows={2} className={FIELD_CLASS} />
        </label>
        <label className="text-sm font-medium text-vam-ink">
          Vị trí trên form
          <select name="anchor_field" defaultValue={question?.anchorField ?? ""} className={FIELD_CLASS}>
            <option value="">Cuối form, mục “Câu hỏi bổ sung”</option>
            {BUILTIN_FIELDS[role]
              .filter((field) => field.anchor)
              .map((field) => (
                <option key={field.key} value={field.key}>
                  Sau: {field.label}
                </option>
              ))}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm font-medium text-vam-ink">
            Loại
            <select
              name="field_type"
              value={fieldType}
              onChange={(event) => setFieldType(event.target.value as FormQuestionType)}
              className={FIELD_CLASS}
            >
              {FORM_QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {FORM_QUESTION_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-vam-ink">
            <input type="checkbox" name="required" defaultChecked={question?.required ?? false} />
            Bắt buộc
          </label>
        </div>
        {isChoiceType(fieldType) ? (
          <label className="text-sm font-medium text-vam-ink">
            Lựa chọn (mỗi dòng một lựa chọn)
            <textarea name="options" defaultValue={(question?.options ?? []).join(LF)} rows={4} className={FIELD_CLASS} />
          </label>
        ) : null}
        <InlineActionMessage state={saveState} errorFallback="Không lưu được câu hỏi." />
        <LoadingButton
          pendingLabel="Đang lưu…"
          className="w-fit rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white hover:bg-vam-green/90"
        >
          {question ? "Lưu câu hỏi" : "Thêm câu hỏi"}
        </LoadingButton>
      </form>

      {question ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-vam-line pt-3">
          <form action={moveAction}>
            <input type="hidden" name="id" value={question.id} />
            <input type="hidden" name="direction" value="up" />
            <button type="submit" disabled={isFirst} className={SMALL_BUTTON}>
              ↑ Lên
            </button>
          </form>
          <form action={moveAction}>
            <input type="hidden" name="id" value={question.id} />
            <input type="hidden" name="direction" value="down" />
            <button type="submit" disabled={isLast} className={SMALL_BUTTON}>
              ↓ Xuống
            </button>
          </form>
          <form
            action={archiveAction}
            onSubmit={(event) => {
              if (!window.confirm("Xoá câu hỏi này khỏi form? Câu trả lời trong các đơn đã nộp vẫn được giữ.")) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="id" value={question.id} />
            <button type="submit" className={`${SMALL_BUTTON} text-red-700`}>
              Xoá khỏi form
            </button>
          </form>
          <InlineActionMessage state={moveState.message ? moveState : archiveState} errorFallback="Không thực hiện được." />
        </div>
      ) : null}
    </div>
  );
}
