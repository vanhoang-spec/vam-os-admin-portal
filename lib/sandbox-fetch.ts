import "server-only";

import { cookies } from "next/headers";
import { SANDBOX_COOKIE, withSandboxHeader } from "@/lib/sandbox-core";

/**
 * fetch dùng cho MỌI client Supabase phía máy chủ (service-role lẫn anon + token người dùng).
 * Đọc cookie chế độ thử ngay lúc gọi, nên không phải truyền gì qua các hàm nghiệp vụ: chức
 * năng Mentor viết sau này tự đi qua đây.
 *
 * Ngoài phạm vi request (cron, build), `cookies()` ném lỗi → coi như không ở chế độ thử,
 * đúng hành vi cũ.
 */
export async function isSandboxRequest(): Promise<boolean> {
  try {
    return (await cookies()).has(SANDBOX_COOKIE);
  } catch {
    return false;
  }
}

export async function vamServerFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, withSandboxHeader(init, await isSandboxRequest()));
}
