"use server";

import { revalidatePath } from "next/cache";
import {
  APPLICATION_FORM_QUESTIONS_PATH,
  validateQuestionDraft,
  type FormQuestionActionState
} from "@/lib/application-form-questions-core";
import {
  archiveFormQuestion,
  createFormQuestion,
  moveFormQuestion,
  updateFormQuestion
} from "@/lib/application-form-questions";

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
      required: formData.get("required")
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
