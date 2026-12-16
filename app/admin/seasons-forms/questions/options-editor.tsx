"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { saveBuiltinOptionsAction } from "@/app/actions/application-form-questions";
import { InlineActionMessage, LoadingButton } from "@/components/action-feedback";
import { initialFormQuestionActionState, type FormQuestionRole } from "@/lib/application-form-questions-core";
import {
  OPTION_COUNT_MAX,
  OPTION_LABEL_MAX,
  type OptionEditPolicy,
  type OptionEditorRow
} from "@/lib/application-form-option-edits-core";

const FIELD_CLASS =
  "w-full rounded-md border border-vam-line bg-white px-2 py-1 text-sm leading-6 text-vam-ink outline-none focus:border-vam-green focus:ring-2 focus:ring-vam-mint";

const SMALL_BUTTON =
  "rounded-md border border-vam-line bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40";

type Row = OptionEditorRow & { key: string };

/**
 * VAM00055: sửa lựa chọn trả lời của một câu có sẵn — sửa chữ, đổi thứ tự, ẩn / hiện,
 * thêm / xoá lựa chọn mới (chỉ câu "open"). Danh sách gửi lên server dạng JSON và được
 * kiểm lại ở validateOptionEdit; nút ở đây không phải phép kiểm.
 */
export function OptionsEditor({
  role,
  fieldKey,
  policy,
  rows,
  customized,
  unavailable
}: {
  role: FormQuestionRole;
  fieldKey: string;
  policy: OptionEditPolicy;
  rows: OptionEditorRow[];
  customized: boolean;
  /** Bảng lựa chọn chưa có (migration chưa áp): chỉ hiện, không cho lưu. */
  unavailable: boolean;
}) {
  const [state, action] = useFormState(saveBuiltinOptionsAction, initialFormQuestionActionState);
  const [list, setList] = useState<Row[]>(() => rows.map((row, i) => ({ ...row, key: `${i}-${row.value}` })));
  const [counter, setCounter] = useState(0);

  const update = (index: number, patch: Partial<Row>) =>
    setList((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const move = (index: number, delta: number) =>
    setList((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const remove = (index: number) => setList((current) => current.filter((_, i) => i !== index));
  const add = () => {
    setCounter((n) => n + 1);
    setList((current) => [
      ...current,
      { value: "", label: "", hidden: false, builtin: false, defaultLabel: "", key: `new-${counter}` }
    ]);
  };

  const payload = JSON.stringify(list.map((row) => ({ value: row.value, label: row.label, hidden: row.hidden })));

  return (
    <div className="mt-3 border-t border-vam-line pt-3" data-options-editor={fieldKey}>
      <p className="text-sm font-medium text-vam-ink">Lựa chọn trả lời</p>
      <p className="mt-1 text-xs text-slate-500">
        {policy === "codes"
          ? "Câu này dùng cho ghép cặp / báo cáo: sửa chữ, ẩn hoặc đổi thứ tự được, không thêm lựa chọn mới."
          : "Sửa chữ, đổi thứ tự, ẩn lựa chọn có sẵn, thêm hoặc xoá lựa chọn mới."}{" "}
        Ẩn / xoá chỉ áp cho đơn nộp từ lúc lưu; đơn đã nộp giữ nguyên câu trả lời. Khi xem đơn và xuất file, lựa
        chọn có sẵn vẫn hiện tên gốc.
      </p>
      {unavailable ? (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Chưa sửa được lựa chọn: bảng lựa chọn chưa được tạo (migration 20261216150000).
        </p>
      ) : null}
      <form action={action} className="mt-2 grid gap-2">
        <input type="hidden" name="role" value={role} />
        <input type="hidden" name="field_key" value={fieldKey} />
        <input type="hidden" name="options_json" value={payload} />
        <ol className="grid gap-1">
          {list.map((row, index) => (
            <li key={row.key} className={`flex flex-wrap items-center gap-2 ${row.hidden ? "opacity-60" : ""}`}>
              <span className="w-5 text-right text-xs text-slate-400">{index + 1}.</span>
              <input
                aria-label={`Lựa chọn ${index + 1}`}
                value={row.label}
                maxLength={OPTION_LABEL_MAX}
                onChange={(event) => update(index, { label: event.target.value })}
                className={`${FIELD_CLASS} min-w-[12rem] flex-1`}
                disabled={unavailable}
              />
              <button type="button" className={SMALL_BUTTON} disabled={unavailable || index === 0} onClick={() => move(index, -1)} aria-label="Lên">
                ↑
              </button>
              <button
                type="button"
                className={SMALL_BUTTON}
                disabled={unavailable || index === list.length - 1}
                onClick={() => move(index, 1)}
                aria-label="Xuống"
              >
                ↓
              </button>
              {row.builtin ? (
                <button type="button" className={SMALL_BUTTON} disabled={unavailable} onClick={() => update(index, { hidden: !row.hidden })}>
                  {row.hidden ? "Hiện lại" : "Ẩn"}
                </button>
              ) : (
                <button type="button" className={`${SMALL_BUTTON} text-red-700`} disabled={unavailable} onClick={() => remove(index)}>
                  Xoá
                </button>
              )}
              {row.hidden ? <span className="text-xs text-amber-700">đang ẩn</span> : null}
              {!row.builtin ? <span className="text-xs text-vam-green">thêm mới</span> : null}
              {row.builtin && row.label.trim() !== row.defaultLabel ? (
                <span className="text-xs text-slate-400">gốc: {row.defaultLabel}</span>
              ) : null}
            </li>
          ))}
        </ol>
        {policy === "open" ? (
          <button
            type="button"
            className={`${SMALL_BUTTON} w-fit`}
            disabled={unavailable || list.length >= OPTION_COUNT_MAX}
            onClick={add}
          >
            + Thêm lựa chọn
          </button>
        ) : null}
        <InlineActionMessage state={state} errorFallback="Không lưu được lựa chọn." />
        <div className="flex flex-wrap gap-2">
          <LoadingButton
            pendingLabel="Đang lưu…"
            disabled={unavailable}
            className="rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white hover:bg-vam-green/90"
          >
            Lưu lựa chọn
          </LoadingButton>
          {customized ? (
            <button
              type="submit"
              name="intent"
              value="reset"
              disabled={unavailable}
              className="rounded-md border border-vam-line px-3 py-2 text-sm text-slate-700"
            >
              Lựa chọn mặc định
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
