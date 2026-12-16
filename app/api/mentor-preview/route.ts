import { NextResponse } from "next/server";
import { getCurrentAdminUser, getCurrentSupabaseAuthUser } from "@/lib/admin-auth";
import {
  MENTOR_PREVIEW_COOKIE,
  MENTOR_PREVIEW_MAX_AGE_SECONDS,
  canUseMentorPreview,
  isUuid
} from "@/lib/mentor-preview-core";
import { createMentorPreviewCookieValue, isMentorPerson, writeMentorPreviewAudit } from "@/lib/mentor-preview";

export const dynamic = "force-dynamic";

function back(request: Request, error: string) {
  const url = new URL("/admin/xem-nhu-mentor", request.url);
  url.searchParams.set("loi", error);
  return NextResponse.redirect(url, 303);
}

/**
 * Bật "Xem như Mentor". Quyền kiểm ở ĐÂY, trên máy chủ: ô chọn trên màn hình
 * không phải một phép kiểm. Nhật ký vào chế độ là bắt buộc — ghi không được thì
 * không bật.
 */
export async function POST(request: Request) {
  const authUser = await getCurrentSupabaseAuthUser();
  const admin = authUser ? await getCurrentAdminUser().catch(() => null) : null;
  if (!authUser?.id || !admin || !canUseMentorPreview(admin.role)) {
    return NextResponse.json({ error: "Chỉ Admin được dùng chế độ xem như Mentor." }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const personId = String(form?.get("personId") ?? "").trim();
  if (!isUuid(personId) || !(await isMentorPerson(personId))) return back(request, "khong-phai-mentor");

  const value = createMentorPreviewCookieValue({ personId, authUserId: authUser.id });
  if (!value) return back(request, "cau-hinh");

  const audited = await writeMentorPreviewAudit({
    adminUserId: admin.id ?? null,
    actionType: "mentor_preview_start",
    personId
  });
  if (!audited) return back(request, "nhat-ky");

  const response = NextResponse.redirect(new URL("/ct", request.url), 303);
  response.cookies.set(MENTOR_PREVIEW_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MENTOR_PREVIEW_MAX_AGE_SECONDS
  });
  return response;
}
