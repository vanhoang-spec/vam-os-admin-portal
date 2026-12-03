"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { addBlacklistEntry, removeBlacklistEntry, updateBlacklistReason, type BlacklistResult } from "@/lib/event-blacklist";

const PAGE = "/events/black-list";

function done(result: BlacklistResult): never {
  revalidatePath(PAGE);
  const params = new URLSearchParams({ [result.ok ? "ok" : "err"]: result.message });
  redirect(`${PAGE}?${params.toString()}`);
}

export async function addBlacklistEntryAction(formData: FormData) {
  done(
    await addBlacklistEntry({
      registrationId: formData.get("registration_id"),
      blockedCount: formData.get("blocked_count"),
      reason: formData.get("reason")
    })
  );
}

export async function updateBlacklistReasonAction(formData: FormData) {
  done(await updateBlacklistReason({ id: formData.get("id"), reason: formData.get("reason") }));
}

export async function removeBlacklistEntryAction(formData: FormData) {
  done(await removeBlacklistEntry({ id: formData.get("id") }));
}
