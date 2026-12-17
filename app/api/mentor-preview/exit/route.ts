import { NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { MENTOR_PREVIEW_COOKIE } from "@/lib/mentor-preview-core";
import { getActiveMentorPreview, writeMentorPreviewAudit } from "@/lib/mentor-preview";

export const dynamic = "force-dynamic";

/**
 * Thoát "Xem như Mentor". Đường ghi DUY NHẤT middleware để lọt khi cookie xem
 * thử có mặt. Luôn xoá cookie (kể cả cookie hỏng / hết hạn), rồi mới ghi nhật ký.
 */
export async function POST(request: Request) {
  const preview = await getActiveMentorPreview();
  if (preview) {
    await writeMentorPreviewAudit({
      adminUserId: preview.adminUserId,
      actionType: "mentor_preview_stop",
      personId: preview.personId
    });
  }
  const admin = await getCurrentAdminUser().catch(() => null);
  const response = NextResponse.redirect(new URL(admin ? "/admin/xem-nhu-mentor" : "/ct", request.url), 303);
  response.cookies.set(MENTOR_PREVIEW_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
