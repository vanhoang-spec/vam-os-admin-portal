import "server-only";

import { cookies } from "next/headers";
import { SANDBOX_COOKIE, applySandboxReadFilter, withSandboxHeader } from "@/lib/sandbox-core";

/**
 * fetch dùng cho MỌI client Supabase phía máy chủ (service-role lẫn anon + token người dùng).
 * Đọc cookie chế độ thử ngay lúc gọi, nên không phải truyền gì qua các hàm nghiệp vụ: chức
 * năng Mentor viết sau này tự đi qua đây.
 *
 * Ngoài phạm vi request (cron, build), `cookies()` ném lỗi → coi như không ở chế độ thử,
 * đúng hành vi cũ.
 *
 * Không ở chế độ thử: câu đọc REST được lọc bỏ dữ liệu thử (lớp 3). Danh sách bảng cần lọc lấy
 * từ DB (`vam_sandbox_status`) và nhớ 5 phút. Chưa áp migration / đọc hỏng → danh sách rỗng →
 * không lọc, đúng hành vi cũ (khi đó cũng chưa thể có dòng thử nào).
 */
export async function isSandboxRequest(): Promise<boolean> {
  try {
    return (await cookies()).has(SANDBOX_COOKIE);
  } catch {
    return false;
  }
}

const CACHE_MS = 5 * 60 * 1000;
const RETRY_MS = 60 * 1000;
let capableCache: { tables: ReadonlySet<string>; until: number } | null = null;
let capableLoading: Promise<ReadonlySet<string>> | null = null;

async function loadCapableTables(): Promise<ReadonlySet<string>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return new Set();
  try {
    const response = await fetch(`${url}/rest/v1/rpc/vam_sandbox_status`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store"
    });
    if (!response.ok) return new Set();
    const body = (await response.json()) as { capable?: unknown };
    return new Set(Array.isArray(body?.capable) ? body.capable.map(String) : []);
  } catch {
    return new Set();
  }
}

export async function getSandboxCapableTables(now = Date.now()): Promise<ReadonlySet<string>> {
  if (capableCache && capableCache.until > now) return capableCache.tables;
  if (!capableLoading) {
    capableLoading = loadCapableTables().then((tables) => {
      capableCache = { tables, until: Date.now() + (tables.size > 0 ? CACHE_MS : RETRY_MS) };
      capableLoading = null;
      return tables;
    });
  }
  return capableLoading;
}

/** Chỉ cho test. */
export function resetSandboxCapableCache() {
  capableCache = null;
  capableLoading = null;
}

function requestUrl(input: RequestInfo | URL): string | null {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return null;
}

export async function vamServerFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const sandbox = await isSandboxRequest();
  const url = requestUrl(input);
  if (!sandbox && url) {
    const method = init?.method ?? "GET";
    const filtered = applySandboxReadFilter(url, method, await getSandboxCapableTables());
    return fetch(filtered, withSandboxHeader(init, false));
  }
  return fetch(input, withSandboxHeader(init, sandbox));
}
