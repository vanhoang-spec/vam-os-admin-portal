import "server-only";

import { readApplicationFormTextOverrides } from "@/lib/application-form-texts";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import {
  parseSupplementaryState,
  SUPPLEMENTARY_STATE_TEXT_KEY,
  type SupplementaryState
} from "@/lib/supplementary-intake-core";

export type SupplementaryStateView = {
  ok: boolean;
  state: SupplementaryState;
  seasonId: string | null;
  updatedAt: string | null;
  updatedByName: string | null;
};

/** Đọc hỏng ở bất kỳ bước nào = ĐÓNG. */
export async function readSupplementaryMenteeState(): Promise<SupplementaryStateView> {
  try {
    const lookup = await readApplicationFormTextOverrides();
    if (!lookup.ok) return { ok: false, state: "closed", seasonId: null, updatedAt: null, updatedByName: null };
    const row = lookup.overrides[SUPPLEMENTARY_STATE_TEXT_KEY];
    return {
      ok: true,
      state: parseSupplementaryState(row?.body),
      seasonId: lookup.seasonId,
      updatedAt: row?.updatedAt ?? null,
      updatedByName: row?.updatedByName ?? null
    };
  } catch (error) {
    console.error("[supplementary-intake] read failed", error);
    return { ok: false, state: "closed", seasonId: null, updatedAt: null, updatedByName: null };
  }
}

export async function isSupplementaryMenteeOpen(): Promise<boolean> {
  return (await readSupplementaryMenteeState()).state === "open";
}

export async function writeSupplementaryMenteeState(
  next: SupplementaryState,
  adminUserId: string
): Promise<{ ok: boolean }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false };
  const lookup = await readApplicationFormTextOverrides(client);
  if (!lookup.ok) return { ok: false };
  const { error } = await client.from("application_form_texts").upsert(
    {
      intake_batch_id: lookup.intakeBatchId,
      text_key: SUPPLEMENTARY_STATE_TEXT_KEY,
      body: next,
      updated_at: new Date().toISOString(),
      updated_by: adminUserId
    },
    { onConflict: "intake_batch_id,text_key" }
  );
  if (error) {
    console.error("[supplementary-intake] write failed", { code: (error as { code?: string }).code });
    return { ok: false };
  }
  return { ok: true };
}
