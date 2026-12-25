"use server";

/** Cross Mentoring (VAM00061): chỉ chuyển tiếp sang lib/cross-mentoring.ts, nơi tự kiểm quyền và kiểm lại đầu vào. */
import { revalidatePath } from "next/cache";
import { loadCrossMailDraft, saveCrossMailTemplate, sendCrossGroupMails } from "@/lib/cross-mail";
import type { CrossMailRole, CrossMailText } from "@/lib/cross-mail-core";
import type {
  CrossActionResult,
  CrossAnswer,
  CrossMailDraft,
  CrossMailSendInput,
  CrossMailSendResult,
  CrossRead,
  CrossSaveInput
} from "@/lib/cross-mentoring-action-types";
import {
  cancelCrossGroup,
  deleteCrossGroup,
  loadCrossAnswers,
  loadCrossHistory,
  saveCrossFields,
  saveCrossGroup,
  setCrossFormOpen
} from "@/lib/cross-mentoring";
import { CROSS_PATH, type CrossLogEntry } from "@/lib/cross-mentoring-view-core";
import { CUSTOM_FORMS_PATH } from "@/lib/custom-form-core";

/** Lỗi nghiệp vụ thường nghĩa là người khác vừa đổi dữ liệu, nên thất bại cũng làm mới màn hình. */
function refreshed(result: CrossActionResult): CrossActionResult {
  revalidatePath(CROSS_PATH);
  return result;
}

export async function saveCrossGroupAction(input: CrossSaveInput): Promise<CrossActionResult> {
  return refreshed(await saveCrossGroup(input));
}

export async function deleteCrossGroupAction(seasonId: string, groupId: string): Promise<CrossActionResult> {
  return refreshed(await deleteCrossGroup(seasonId, groupId));
}

export async function cancelCrossGroupAction(seasonId: string, groupId: string, reason: string, release: boolean | null): Promise<CrossActionResult> {
  return refreshed(await cancelCrossGroup(seasonId, groupId, reason, release));
}

export async function saveCrossFieldsAction(seasonId: string, names: string[], expected: string[]): Promise<CrossActionResult> {
  return refreshed(await saveCrossFields(seasonId, names, expected));
}

export async function setCrossFormOpenAction(seasonId: string, formId: string, open: boolean): Promise<CrossActionResult> {
  const result = await setCrossFormOpen(seasonId, formId, open === true);
  if (result.ok) {
    revalidatePath(CUSTOM_FORMS_PATH);
    revalidatePath(`${CUSTOM_FORMS_PATH}/${formId}`);
  }
  return refreshed(result);
}

export async function loadCrossAnswersAction(seasonId: string, kind: "mentee" | "mentor", id: string): Promise<CrossRead<CrossAnswer[]>> {
  return loadCrossAnswers(seasonId, kind, id);
}

export async function loadCrossHistoryAction(seasonId: string, groupId: string): Promise<CrossRead<CrossLogEntry[]>> {
  return loadCrossHistory(seasonId, groupId);
}

export async function loadCrossMailDraftAction(seasonId: string, groupIds: string[]): Promise<CrossRead<CrossMailDraft>> {
  return loadCrossMailDraft(seasonId, groupIds);
}

export async function saveCrossMailTemplateAction(seasonId: string, role: CrossMailRole, text: CrossMailText, expectedVersion: number): Promise<CrossActionResult> {
  return saveCrossMailTemplate(seasonId, role, text, expectedVersion);
}

/** Không revalidate ở đây: màn hình gọi một lần cho mỗi nhóm và tự đọc lại khi gửi xong cả lượt. */
export async function sendCrossGroupMailsAction(input: CrossMailSendInput): Promise<CrossMailSendResult> {
  return sendCrossGroupMails(input);
}
