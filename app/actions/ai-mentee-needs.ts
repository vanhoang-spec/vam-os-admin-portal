"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { aiErrorMessage } from "@/lib/ai/ai-core";
import { isAiConfigured } from "@/lib/ai/deepseek";
import { runMenteeNeedsScan } from "@/lib/mentee-needs/scan";
import { MissingTableError, supabaseMenteeNeedsDeps } from "@/lib/mentee-needs/db";
import { AiError } from "@/lib/ai/types";
import { canRunAiMenteeNeeds } from "@/lib/permissions";
import { seasonLabel } from "@/lib/season-labels";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

export type MenteeNeedsScanState = { error?: string; message?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nút "Quét" — chỉ Admin. Mỗi lần bấm là một lần gọi DeepSeek có tính phí. */
export async function scanMenteeNeedsAction(_prev: MenteeNeedsScanState, formData: FormData): Promise<MenteeNeedsScanState> {
  let actor: Awaited<ReturnType<typeof getCurrentAdminUser>>;
  try {
    actor = await getCurrentAdminUser();
  } catch (error) {
    console.error("[AI nhu cầu] không đọc được người dùng:", error);
    return { error: "Không kiểm tra được phiên đăng nhập. Thử tải lại trang." };
  }
  if (!actor?.id) return { error: "Bạn cần đăng nhập." };
  if (!canRunAiMenteeNeeds(actor.role)) return { error: "Chỉ Admin được dùng công cụ này." };
  if (!isAiConfigured()) return { error: aiErrorMessage("NOT_CONFIGURED") };

  const db = getSupabaseServiceRoleClient();
  if (!db) return { error: "Máy chủ chưa cấu hình quyền đọc dữ liệu." };

  // Ô chọn mùa do người gửi tự đặt được: kiểm lại mùa có thật trong DB.
  const raw = String(formData.get("season_id") ?? "all");
  let seasonId: string | null = null;
  let label = "Tất cả mùa";
  if (raw !== "all") {
    if (!UUID.test(raw)) return { error: "Mùa không hợp lệ." };
    const { data, error } = await db.from("seasons").select("id,code,name").eq("id", raw).maybeSingle();
    if (error || !data) return { error: "Không tìm thấy mùa đã chọn." };
    seasonId = data.id as string;
    label = seasonLabel(data.code as string, (data.name as string | null) ?? null);
  }

  try {
    const out = await runMenteeNeedsScan(supabaseMenteeNeedsDeps(db), { seasonId, seasonLabel: label, actorId: actor.id });
    revalidatePath("/ai/nhu-cau-mentee");
    const parts = [`Đã phân tích ${out.newProfiles} hồ sơ và ${out.newRecaps} recap (${label}), đã cập nhật Insight.`];
    if (out.failed > 0) parts.push(`${out.failed} mục AI chưa đọc được, lần quét sau sẽ làm lại.`);
    if (out.failedGroups > 0) parts.push(`${out.failedGroups} nhóm chưa tổng hợp được Insight do AI lỗi.`);
    if (out.remaining > 0) parts.push(`Còn ${out.remaining} hồ sơ / recap chưa phân tích — bấm Quét lần nữa.`);
    return { message: parts.join(" ") };
  } catch (error) {
    if (error instanceof MissingTableError) return { error: "Cơ sở dữ liệu chưa được cập nhật cho công cụ này (thiếu migration ai_need_signals)." };
    if (error instanceof AiError) {
      if (error.detail) console.error(`[AI nhu cầu] ${error.code}:`, error.detail.slice(0, 500));
      return { error: aiErrorMessage(error.code) };
    }
    console.error("[AI nhu cầu] lỗi:", error);
    return { error: aiErrorMessage("UNKNOWN") };
  }
}
