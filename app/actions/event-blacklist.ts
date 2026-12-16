"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  addBlacklistEntriesBulk,
  addBlacklistEntry,
  removeBlacklistEntry,
  updateBlacklistReason,
  type BlacklistResult,
  type BulkBlacklistResult
} from "@/lib/event-blacklist";
import { isValidUuid } from "@/lib/events";

const PAGE = "/events/black-list";

function done(result: BlacklistResult, formData?: FormData): never {
  revalidatePath(PAGE);
  const params = new URLSearchParams({
    [result.ok ? "ok" : "err"]: result.message
  });
  // Giữ Event đang lọc (VAM00052) để admin xử lý tiếp cùng danh sách.
  const eventId = String(formData?.get("event") ?? "").trim();
  if (isValidUuid(eventId)) params.set("event", eventId);
  redirect(`${PAGE}?${params.toString()}`);
}

export async function addBlacklistEntryAction(formData: FormData) {
  done(
    await addBlacklistEntry({
      registrationId: formData.get("registration_id"),
      blockedCount: formData.get("blocked_count"),
      reason: formData.get("reason")
    }),
    formData
  );
}

/** VAM00052: chỉ gọi sau bước xác nhận. Quyền và điều kiện vắng kiểm lại từng lượt ở server. */
export async function addBlacklistEntriesBulkAction(
  items: Array<{
    registrationId: string;
    blockedCount: string;
    reason: string;
  }>
): Promise<BulkBlacklistResult> {
  try {
    const result = await addBlacklistEntriesBulk({ items });
    if (result.added) revalidatePath(PAGE);
    return result;
  } catch (error) {
    console.error("[addBlacklistEntriesBulkAction] unhandled error", error);
    return {
      ok: false,
      message: "Lỗi hệ thống, chưa rõ đã đưa được bao nhiêu người. Tải lại trang để kiểm tra.",
      added: 0,
      skipped: []
    };
  }
}

export async function updateBlacklistReasonAction(formData: FormData) {
  done(
    await updateBlacklistReason({
      id: formData.get("id"),
      reason: formData.get("reason")
    }),
    formData
  );
}

export async function removeBlacklistEntryAction(formData: FormData) {
  done(await removeBlacklistEntry({ id: formData.get("id") }), formData);
}
