import { NextResponse } from "next/server";
import { getCurrentSupabaseAuthUser } from "@/lib/admin-auth";
import { MENTOR_PREVIEW_COOKIE } from "@/lib/mentor-preview-core";
import { SANDBOX_COOKIE } from "@/lib/sandbox-core";
import { SANDBOX_MAX_AGE_SECONDS, canUseSandbox, createSandboxCookieValue, getSandboxStatus } from "@/lib/sandbox";

export const dynamic = "force-dynamic";

function back(request: Request, error: string) {
  const url = new URL("/ct/khu-thu", request.url);
  url.searchParams.set("loi", error);
  return NextResponse.redirect(url, 303);
}

/**
 * Vào khu thử (VAM00058 đợt 2). Quyền kiểm ở ĐÂY: Admin, hoặc tài khoản được Admin cấp (kể cả
 * role Mentee — role thật không đổi). Khu thử chưa đủ lớp (chưa áp migration, chưa có dữ liệu
 * thử) → không vào được.
 */
export async function POST(request: Request) {
  const authUser = await getCurrentSupabaseAuthUser();
  if (!authUser?.id) return NextResponse.redirect(new URL("/login", request.url), 303);
  if (!(await canUseSandbox(authUser.id))) return back(request, "khong-co-quyen");
  const status = await getSandboxStatus();
  if (!status.ready || !status.mentorPersonId) return back(request, "chua-san-sang");
  const value = createSandboxCookieValue({ personId: status.mentorPersonId, authUserId: authUser.id });
  if (!value) return back(request, "cau-hinh");

  console.info("[sandbox] vào khu thử", { authUserId: authUser.id });
  const response = NextResponse.redirect(new URL("/ct", request.url), 303);
  response.cookies.set(SANDBOX_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SANDBOX_MAX_AGE_SECONDS
  });
  // "Xem như Mentor" chặn mọi ghi; hai chế độ không chồng lên nhau.
  response.cookies.delete(MENTOR_PREVIEW_COOKIE);
  return response;
}
