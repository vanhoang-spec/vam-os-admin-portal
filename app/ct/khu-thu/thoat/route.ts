import { NextResponse } from "next/server";
import { SANDBOX_COOKIE } from "@/lib/sandbox-core";

export const dynamic = "force-dynamic";

/** Thoát khu thử: chỉ xoá cookie. Không cần quyền gì — thoát luôn phải làm được. */
export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/ct", request.url), 303);
  response.cookies.delete(SANDBOX_COOKIE);
  return response;
}
