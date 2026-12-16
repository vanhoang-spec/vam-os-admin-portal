"use server";

import { revalidatePath } from "next/cache";
import {
  APPLICATION_FORM_QUESTIONS_PATH,
  validateBuiltinWording,
  validateQuestionDraft,
  type FormQuestionActionState
} from "@/lib/application-form-questions-core";
import {
  archiveFormQuestion,
  createFormQuestion,
  moveFormQuestion,
  saveBuiltinOptions,
  saveBuiltinWording,
  updateFormQuestion
} from "@/lib/application-form-questions";
import { validateOptionEdit } from "@/lib/application-form-option-edits-core";

/**
 * Quyền nằm ở lib/application-form-questions.ts (`gate`), chạy lại cho MỌI lệnh
 * ghi — ẩn nút trên trang không phải một phép kiểm.
 */

function refresh() {
  revalidatePath("/apply/mentor");
  revalidatePath("/apply/mentee");
  revalidatePath(APPLICATION_FORM_QUESTIONS_PATH);
}

export async function saveFormQuestionAction(
  _previous: FormQuestionActionState,
  formData: FormData
): Promise<FormQuestionActionState> {
  try {
    const checked = validateQuestionDraft({
      role: formData.get("role"),
      label: formData.get("label"),
      description: formData.get("description"),
      fieldType: formData.get("field_type"),
      options: formData.get("options"),
      required: formData.get("required"),
      anchorField: formData.get("anchor_field")
    });
    if (!checked.ok) return { ok: false, message: checked.message };
    const id = String(formData.get("id") ?? "").trim();
    const result = id ? await updateFormQuestion(id, checked.draft) : await createFormQuestion(checked.draft);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error("[application-form-questions] saveFormQuestionAction", error);
    return { ok: false, message: "Lỗi hệ thống. Thử lưu lại." };
  }
}

export async function archiveFormQuestionAction(
  _previous: FormQuestionActionState,
  formData: FormData
): Promise<FormQuestionActionState> {
  try {
    const id = String(formData.get("id") ?? "").trim();
    if (!id) return { ok: false, message: "Thiếu câu hỏi." };
    const result = await archiveFormQuestion(id);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error("[application-form-questions] archiveFormQuestionAction", error);
    return { ok: false, message: "Lỗi hệ thống." };
  }
}

export async function moveFormQuestionAction(
  _previous: FormQuestionActionState,
  formData: FormData
): Promise<FormQuestionActionState> {
  try {
    const id = String(formData.get("id") ?? "").trim();
    const direction = formData.get("direction") === "up" ? "up" : "down";
    if (!id) return { ok: false, message: "Thiếu câu hỏi." };
    const result = await moveFormQuestion(id, direction);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error("[application-form-questions] moveFormQuestionAction", error);
    return { ok: false, message: "Lỗi hệ thống." };
  }
}

export async function saveBuiltinWordingAction(
  _previous: FormQuestionActionState,
  formData: FormData
): Promise<FormQuestionActionState> {
  try {
    const reset = formData.get("intent") === "reset";
    const checked = validateBuiltinWording({
      role: formData.get("role"),
      fieldKey: formData.get("field_key"),
      label: reset ? "" : formData.get("label"),
      description: reset ? "" : formData.get("description")
    });
    if (!checked.ok) return { ok: false, message: checked.message };
    const result = await saveBuiltinWording(checked);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error("[application-form-questions] saveBuiltinWordingAction", error);
    return { ok: false, message: "Lỗi hệ thống. Thử lưu lại." };
  }
}

export async function saveBuiltinOptionsAction(
  _previous: FormQuestionActionState,
  formData: FormData
): Promise<FormQuestionActionState> {
  try {
    const reset = formData.get("intent") === "reset";
    const role = formData.get("role");
    const fieldKey = formData.get("field_key");
    // Về mặc định: gửi danh sách rỗng qua cùng một phép kiểm (câu khoá vẫn bị chặn), rồi xoá dòng.
    const checked = validateOptionEdit({ role, fieldKey, options: reset ? "[]" : formData.get("options_json") });
    if (!checked.ok) return { ok: false, message: checked.message };
    const result = await saveBuiltinOptions({ role: checked.role, fieldKey: checked.fieldKey, options: reset ? null : checked.options });
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error("[application-form-questions] saveBuiltinOptionsAction", error);
    return { ok: false, message: "Lỗi hệ thống. Thử lưu lại." };
  }
}
