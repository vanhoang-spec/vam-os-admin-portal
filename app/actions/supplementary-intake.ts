"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getAdminScopeContext, getScopeLevelForSeason } from "@/lib/program-scope";
import { readSupplementaryMenteeState, writeSupplementaryMenteeState } from "@/lib/supplementary-intake";
import {
  canToggleSupplementaryForm,
  isSupplementaryState,
  SUPPLEMENTARY_MENTEE_PATH
} from "@/lib/supplementary-intake-core";

export type SupplementaryActionState = { ok: boolean; message: string };

const DENIED = "Chỉ Super Admin, hoặc Admin có quyền full_access trên mùa này, mới bật / tắt được link bổ sung.";

/** VAM00054 đợt 1: bật / tắt link đăng ký mentee bổ sung. */
export async function setSupplementaryMenteeStateAction(
  _previous: SupplementaryActionState,
  formData: FormData
): Promise<SupplementaryActionState> {
  try {
    const next = String(formData.get("next_state") ?? "").trim();
    if (!isSupplementaryState(next)) return { ok: false, message: "Yêu cầu không hợp lệ." };

    const ctx = await getAdminScopeContext();
    if (ctx.scopeError) return { ok: false, message: DENIED };
    const admin = ctx.adminUser ?? (await getCurrentAdminUser());
    if (!admin?.id || admin.status !== "active") return { ok: false, message: DENIED };

    const current = await readSupplementaryMenteeState();
    if (!current.ok || !current.seasonId) {
      return { ok: false, message: "Chưa đọc được đợt tuyển. Tải lại trang và thử lại." };
    }
    const scope = await getScopeLevelForSeason(ctx, current.seasonId);
    if (!canToggleSupplementaryForm(admin.role, scope)) return { ok: false, message: DENIED };

    const written = await writeSupplementaryMenteeState(next, admin.id);
    if (!written.ok) return { ok: false, message: "Không lưu được. Tải lại trang và thử lại." };

    revalidatePath("/admin/seasons-forms");
    revalidatePath(SUPPLEMENTARY_MENTEE_PATH);
    return {
      ok: true,
      message: next === "open" ? "Đã MỞ link đăng ký bổ sung." : "Đã ĐÓNG link đăng ký bổ sung."
    };
  } catch (error) {
    console.error("[supplementary-intake] action failed", error);
    return { ok: false, message: "Lỗi hệ thống. Thử lại." };
  }
}
