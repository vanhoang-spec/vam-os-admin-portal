import "server-only";

import { readApplicationFormTextOverrides } from "@/lib/application-form-texts";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { SUPPLEMENTARY_FORM_ROLE, type SyncValue } from "@/lib/supplementary-form-sync-core";

/**
 * VAM00054 đợt 2 — đường ĐỌC nhẹ cho form công khai / hàm nộp (không kéo module nhật ký / quyền).
 * Bảng mốc đọc hỏng (migration 20261217200000 chưa áp) = form bổ sung chưa tách, dùng chung form chính.
 */

type Client = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

const SYNC_TABLE = "application_form_variant_sync";
const MAIN_ROLE = "mentee" as const;
const VARIANT = SUPPLEMENTARY_FORM_ROLE;

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string };
  console.error("[supplementary-form-variant-read]", scope, { code: err?.code, message: err?.message ?? String(error) });
}

export type Baseline = Map<string, { main: SyncValue; ref: string | null }>;

export type VariantState =
  | { available: false }
  | { available: true; initialized: boolean; baseline: Baseline };

export async function readVariantState(client: Client, intakeBatchId: string): Promise<VariantState> {
  const { data, error } = await client
    .from(SYNC_TABLE)
    .select("item_key, main_value, variant_ref")
    .eq("intake_batch_id", intakeBatchId)
    .eq("variant", VARIANT);
  if (error) {
    log("readVariantState", error);
    return { available: false };
  }
  const baseline: Baseline = new Map();
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    baseline.set(String(row.item_key), {
      main: (row.main_value ?? null) as SyncValue,
      ref: typeof row.variant_ref === "string" ? row.variant_ref : null
    });
  }
  return { available: true, initialized: baseline.size > 0, baseline };
}

/** Form công khai / hàm nộp: role câu hỏi của link bổ sung. Đọc hỏng = dùng chung form chính. */
export async function supplementaryQuestionRole(): Promise<"mentee" | typeof VARIANT> {
  try {
    const client = getSupabaseServiceRoleClient();
    if (!client) return MAIN_ROLE;
    const lookup = await readApplicationFormTextOverrides(client);
    if (!lookup.ok) return MAIN_ROLE;
    const state = await readVariantState(client, lookup.intakeBatchId);
    return state.available && state.initialized ? VARIANT : MAIN_ROLE;
  } catch (error) {
    log("supplementaryQuestionRole", error);
    return MAIN_ROLE;
  }
}

