/**
 * lib/sandbox-core.ts — "Khu thử trong production" (VAM00058 đợt 2), phần thuần, không I/O.
 *
 * Một request ở chế độ thử mang header `x-vam-sandbox` tới PostgREST. DB (migration
 * 20261218090000_sandbox_guard.sql) thấy header đó thì chỉ cho ghi dữ liệu thử. Header chỉ
 * THU HẸP quyền: ai tự đặt cookie / header giả chỉ làm chính mình không ghi được dữ liệu thật.
 * Vì vậy quyết định "có gửi header không" dựa trên sự CÓ MẶT của cookie (fail-closed), không
 * cần kiểm chữ ký — chữ ký chỉ cần ở chỗ cấp quyền (vào chế độ, chọn mentor thử).
 */

export const SANDBOX_COOKIE = "vam_os_sandbox";
export const SANDBOX_HEADER = "x-vam-sandbox";

/**
 * Gắn header chế độ thử vào init của fetch. Không ở chế độ thử: giữ ĐÚNG hành vi cũ — trước
 * VAM00058 mọi client máy chủ (lib/supabase-server.ts, lib/admin-auth.ts) đã dùng
 * `fetch(input, { ...init, cache: "no-store" })`, nên "no-store" ở đây không phải thay đổi mới.
 */
export function withSandboxHeader(init: RequestInit | undefined, sandbox: boolean): RequestInit {
  const base: RequestInit = { ...init, cache: "no-store" };
  if (!sandbox) return base;
  const headers = new Headers(init?.headers);
  headers.set(SANDBOX_HEADER, "1");
  return { ...base, headers };
}
