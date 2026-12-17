/**
 * lib/application-form-questions-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Câu hỏi bổ sung trên form đăng ký mentor / mentee (VAM00047).
 *
 * Phần thuần (không đụng database) để test được:
 *   - ai được sửa (`canManageApplicationFormQuestions`): ĐỒNG THỜI vai vận hành
 *     đúng `admin` VÀ phạm vi mùa đúng `full_access`. Không vai nào khác, kể cả
 *     super_admin hay core_team có full_access.
 *   - kiểm nội dung một câu hỏi admin nhập.
 *   - đọc câu trả lời từ FormData và đóng băng (snapshot) câu hỏi lúc nộp.
 *
 * BẢO TOÀN DỮ LIỆU CŨ: mỗi câu trả lời được lưu vào `raw_payload.custom_answers`
 * KÈM bản chụp nhãn / loại / lựa chọn của câu hỏi tại lúc nộp. Sửa hay xoá câu hỏi
 * về sau chỉ đổi bảng cấu hình, không bao giờ đụng đơn đã nộp; trang xem đơn đọc
 * bản chụp nên câu đã xoá / đã đổi vẫn hiện đúng như người nộp đã thấy.
 */

import { findBuiltinField } from "@/lib/application-form-catalog";

export const APPLICATION_FORM_QUESTIONS_PATH = "/admin/seasons-forms/questions";

export const CUSTOM_ANSWERS_PAYLOAD_KEY = "custom_answers";

/** "mentee_bo_sung" = form đăng ký mentee bổ sung (VAM00054 đợt 2), cùng danh mục câu với "mentee". */
export const FORM_QUESTION_ROLES = ["mentor", "mentee", "mentee_bo_sung"] as const;
export type FormQuestionRole = (typeof FORM_QUESTION_ROLES)[number];

export const FORM_QUESTION_TYPES = ["short_text", "long_text", "single_choice", "multi_choice"] as const;
export type FormQuestionType = (typeof FORM_QUESTION_TYPES)[number];

export const FORM_QUESTION_TYPE_LABELS: Readonly<Record<FormQuestionType, string>> = Object.freeze({
  short_text: "Trả lời ngắn",
  long_text: "Đoạn văn",
  single_choice: "Chọn một",
  multi_choice: "Chọn nhiều"
});

export const QUESTION_LABEL_MAX = 300;
export const QUESTION_DESCRIPTION_MAX = 2000;
export const QUESTION_OPTION_MAX = 200;
export const QUESTION_OPTIONS_MAX_COUNT = 30;
export const ANSWER_SHORT_MAX = 500;
export const ANSWER_LONG_MAX = 5000;

export type FormQuestion = {
  id: string;
  role: FormQuestionRole;
  label: string;
  description: string;
  fieldType: FormQuestionType;
  options: string[];
  required: boolean;
  sortOrder: number;
  /** Chèn ngay sau câu có sẵn này; null = mục "Câu hỏi bổ sung" cuối form. */
  anchorField: string | null;
};

/** Chữ đã sửa của câu có sẵn, theo mã trường. Thiếu = dùng chữ mặc định trong form. */
export type BuiltinWording = Record<string, { label?: string; description?: string }>;

/** Một câu trả lời đã nộp, kèm bản chụp câu hỏi lúc nộp. */
export type CustomAnswerSnapshot = {
  question_id: string;
  label: string;
  description: string;
  field_type: FormQuestionType;
  options: string[];
  answer: string | string[];
};

export type FormQuestionActionState = { ok: boolean; message: string | null };
export const initialFormQuestionActionState: FormQuestionActionState = { ok: false, message: null };

/**
 * Nửa vai trò + nửa phạm vi, cả hai phải đúng. Chủ ghi rõ: chỉ `admin` + `full_access`.
 */
export function canManageApplicationFormQuestions(input: {
  role: string | null | undefined;
  status: string | null | undefined;
  seasonScopeLevel: string | null | undefined;
}): boolean {
  return input.status === "active" && input.role === "admin" && input.seasonScopeLevel === "full_access";
}

export function isFormQuestionRole(value: unknown): value is FormQuestionRole {
  return typeof value === "string" && (FORM_QUESTION_ROLES as readonly string[]).includes(value);
}

export function isFormQuestionType(value: unknown): value is FormQuestionType {
  return typeof value === "string" && (FORM_QUESTION_TYPES as readonly string[]).includes(value);
}

export function isChoiceType(type: FormQuestionType) {
  return type === "single_choice" || type === "multi_choice";
}

function clean(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, max + 1);
}

export function parseOptionLines(value: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of String(value ?? "").split(/\r?\n/)) {
    const option = line.trim();
    if (!option || seen.has(option)) continue;
    seen.add(option);
    out.push(option);
  }
  return out;
}

export type QuestionDraft = {
  role: FormQuestionRole;
  label: string;
  description: string;
  fieldType: FormQuestionType;
  options: string[];
  required: boolean;
  anchorField: string | null;
};

export function validateQuestionDraft(input: {
  role: unknown;
  label: unknown;
  description: unknown;
  fieldType: unknown;
  options: unknown;
  required: unknown;
  anchorField?: unknown;
}): { ok: true; draft: QuestionDraft } | { ok: false; message: string } {
  if (!isFormQuestionRole(input.role)) return { ok: false, message: "Form không hợp lệ (mentor / mentee)." };
  if (!isFormQuestionType(input.fieldType)) return { ok: false, message: "Loại câu hỏi không hợp lệ." };
  const label = clean(input.label, QUESTION_LABEL_MAX);
  if (!label) return { ok: false, message: "Câu hỏi cần có nội dung." };
  if (label.length > QUESTION_LABEL_MAX) return { ok: false, message: `Câu hỏi tối đa ${QUESTION_LABEL_MAX} ký tự.` };
  const description = clean(input.description, QUESTION_DESCRIPTION_MAX);
  if (description.length > QUESTION_DESCRIPTION_MAX) {
    return { ok: false, message: `Mô tả tối đa ${QUESTION_DESCRIPTION_MAX} ký tự.` };
  }
  const rawOptions = Array.isArray(input.options) ? input.options.map(String) : parseOptionLines(input.options);
  const options = isChoiceType(input.fieldType) ? rawOptions.map((o) => o.trim()).filter(Boolean) : [];
  if (isChoiceType(input.fieldType)) {
    if (options.length < 2) return { ok: false, message: "Câu hỏi chọn cần ít nhất 2 lựa chọn (mỗi dòng một lựa chọn)." };
    if (options.length > QUESTION_OPTIONS_MAX_COUNT) {
      return { ok: false, message: `Tối đa ${QUESTION_OPTIONS_MAX_COUNT} lựa chọn.` };
    }
    if (options.some((o) => o.length > QUESTION_OPTION_MAX)) {
      return { ok: false, message: `Mỗi lựa chọn tối đa ${QUESTION_OPTION_MAX} ký tự.` };
    }
    if (new Set(options).size !== options.length) return { ok: false, message: "Có lựa chọn bị trùng." };
  }
  const required = input.required === true || input.required === "on" || input.required === "true";
  const anchorField = String(input.anchorField ?? "").trim() || null;
  if (anchorField && !findBuiltinField(input.role, anchorField)?.anchor) {
    return { ok: false, message: "Vị trí chèn không hợp lệ." };
  }
  return { ok: true, draft: { role: input.role, label, description, fieldType: input.fieldType, options, required, anchorField } };
}

export function customQuestionFieldName(questionId: string) {
  return `cq_${questionId}`;
}

/**
 * Đọc câu trả lời cho các câu hỏi bổ sung ĐANG HIỆN lúc nộp, kiểm bắt buộc / lựa
 * chọn hợp lệ, và trả về bản chụp để lưu vào raw_payload.
 *
 * Câu hỏi không còn trong danh sách đang hiện (đã xoá giữa lúc người nộp mở form)
 * thì bỏ qua, không báo lỗi.
 */
export function collectCustomAnswers(
  questions: readonly FormQuestion[],
  formData: Pick<FormData, "get" | "getAll">
):
  | { ok: true; answers: CustomAnswerSnapshot[] }
  | { ok: false; message: string; fieldName: string; fieldLabel: string } {
  const answers: CustomAnswerSnapshot[] = [];
  for (const question of [...questions].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const name = customQuestionFieldName(question.id);
    let answer: string | string[];
    if (question.fieldType === "multi_choice") {
      const picked = formData
        .getAll(name)
        .map((v) => String(v).trim())
        .filter((v) => question.options.includes(v));
      answer = Array.from(new Set(picked));
    } else {
      const max = question.fieldType === "long_text" ? ANSWER_LONG_MAX : ANSWER_SHORT_MAX;
      const text = String(formData.get(name) ?? "").trim();
      if (text.length > max) {
        return { ok: false, message: `${question.label}: tối đa ${max} ký tự.`, fieldName: name, fieldLabel: question.label };
      }
      answer = question.fieldType === "single_choice" && !question.options.includes(text) ? "" : text;
    }
    const empty = Array.isArray(answer) ? answer.length === 0 : answer === "";
    if (empty && question.required) {
      return { ok: false, message: `Thiếu câu trả lời bắt buộc: ${question.label}`, fieldName: name, fieldLabel: question.label };
    }
    if (empty) continue;
    answers.push({
      question_id: question.id,
      label: question.label,
      description: question.description,
      field_type: question.fieldType,
      options: [...question.options],
      answer
    });
  }
  return { ok: true, answers };
}

/** Đọc lại bản chụp từ raw_payload của đơn đã nộp (để hiện trên trang xem đơn). */
export function readCustomAnswerSnapshots(payload: unknown): Array<{ label: string; answer: string }> {
  if (!payload || typeof payload !== "object") return [];
  const list = (payload as Record<string, unknown>)[CUSTOM_ANSWERS_PAYLOAD_KEY];
  if (!Array.isArray(list)) return [];
  const out: Array<{ label: string; answer: string }> = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const label = typeof row.label === "string" && row.label ? row.label : "Câu hỏi bổ sung";
    const raw = row.answer;
    const answer = Array.isArray(raw) ? raw.map(String).join(", ") : raw == null ? "" : String(raw);
    if (!answer) continue;
    out.push({ label, answer });
  }
  return out;
}

/**
 * Kiểm chữ mới của một câu có sẵn. Để trống (hoặc trùng mặc định) = trả về mặc định.
 * Câu khoá và mã lạ bị từ chối ở đây, không chỉ ẩn nút trên trang.
 */
export function validateBuiltinWording(input: { role: unknown; fieldKey: unknown; label: unknown; description: unknown }):
  | { ok: true; role: FormQuestionRole; fieldKey: string; label: string | null; description: string | null }
  | { ok: false; message: string } {
  if (!isFormQuestionRole(input.role)) return { ok: false, message: "Form không hợp lệ (mentor / mentee)." };
  const field = findBuiltinField(input.role, String(input.fieldKey ?? ""));
  if (!field) return { ok: false, message: "Không có câu này trên form." };
  if (field.locked) return { ok: false, message: "Câu này bị khoá, không sửa được." };
  const label = clean(input.label, QUESTION_LABEL_MAX);
  if (label.length > QUESTION_LABEL_MAX) return { ok: false, message: `Câu hỏi tối đa ${QUESTION_LABEL_MAX} ký tự.` };
  const description = clean(input.description, QUESTION_DESCRIPTION_MAX);
  if (description.length > QUESTION_DESCRIPTION_MAX) {
    return { ok: false, message: `Mô tả tối đa ${QUESTION_DESCRIPTION_MAX} ký tự.` };
  }
  return {
    ok: true,
    role: input.role,
    fieldKey: field.key,
    label: label && label !== field.label ? label : null,
    description: description && description !== field.description ? description : null
  };
}

/** Hoán vị thứ tự: trả về cặp (id, sort_order mới) cần ghi, hoặc null nếu không đổi được. */
export function planQuestionMove(
  questions: readonly Pick<FormQuestion, "id" | "role" | "sortOrder" | "anchorField">[],
  questionId: string,
  direction: "up" | "down"
): Array<{ id: string; sortOrder: number }> | null {
  const target = questions.find((q) => q.id === questionId);
  if (!target) return null;
  const siblings = questions.filter((q) => q.role === target.role && q.anchorField === target.anchorField).sort((a, b) => a.sortOrder - b.sortOrder);
  const index = siblings.findIndex((q) => q.id === questionId);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= siblings.length) return null;
  // Đánh số lại liền mạch để hai câu trùng sort_order cũng đổi chỗ được.
  const reordered = siblings.map((q) => q.id);
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  return reordered.map((id, i) => ({ id, sortOrder: (i + 1) * 10 }));
}
