"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canEditRecaps } from "@/lib/auth-constants";
import { ghepResultMessage } from "@/lib/recap-sync-core";
import { getSupabaseServerClient } from "@/lib/supabase-server";

export type GhepRecapState = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ghép tay hoặc bỏ qua một bài ở thẻ "Chờ ghép". Quyền và mùa được RPC kiểm lại theo phiên người dùng. */
export async function ghepRecapChoAction(_prev: GhepRecapState, formData: FormData): Promise<GhepRecapState> {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser || !canEditRecaps(adminUser)) return { ok: false, message: "Bạn không có quyền ghép recap." };

  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return { ok: false, message: ghepResultMessage("") };
  const skip = formData.get("intent") === "bo_qua";
  const code = String(formData.get("ma_mentee") ?? "").trim();
  if (!skip && !code) return { ok: false, message: "Nhập mã mentee của cặp cần ghép." };

  const client = await getSupabaseServerClient();
  if (!client) return { ok: false, message: ghepResultMessage("") };
  const { data, error } = await client.rpc("ghep_recap_cho", { p_id: id, p_ma_mentee: skip ? null : code });
  if (error) {
    console.error("[ghepRecapChoAction]", error.code);
    return { ok: false, message: ghepResultMessage("") };
  }
  const result = data as { ok?: boolean; code?: string } | null;
  if (result?.ok) revalidatePath("/operations/monthly");
  return { ok: Boolean(result?.ok), message: ghepResultMessage(result?.code ?? "") };
}
