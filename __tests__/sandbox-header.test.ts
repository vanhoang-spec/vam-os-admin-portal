/**
 * VAM00058 đợt 2 · lớp 2 — header chế độ thử gắn theo request, ở MỘT cửa fetch.
 * Phải đúng: không cookie → không header (người dùng thật y như cũ); có cookie → header;
 * mọi client Supabase phía máy chủ đi qua vamServerFetch (quét mã: client mới tạo mà quên thì đỏ).
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { SANDBOX_COOKIE, SANDBOX_HEADER, withSandboxHeader } from "@/lib/sandbox-core";

const cookieState = { has: false, throws: false };
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    if (cookieState.throws) throw new Error("outside request");
    return { has: (name: string) => name === SANDBOX_COOKIE && cookieState.has };
  }
}));

describe("withSandboxHeader", () => {
  it("không ở chế độ thử: giữ header cũ, không thêm gì, vẫn no-store", () => {
    const init = withSandboxHeader({ headers: { apikey: "k" }, method: "POST" }, false);
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).has(SANDBOX_HEADER)).toBe(false);
    expect(new Headers(init.headers).get("apikey")).toBe("k");
  });
  it("chế độ thử: thêm header, giữ header cũ", () => {
    const init = withSandboxHeader({ headers: new Headers({ apikey: "k" }) }, true);
    expect(new Headers(init.headers).get(SANDBOX_HEADER)).toBe("1");
    expect(new Headers(init.headers).get("apikey")).toBe("k");
  });
});

describe("vamServerFetch", () => {
  const calls: RequestInit[] = [];
  beforeEach(() => {
    calls.length = 0;
    cookieState.has = false;
    cookieState.throws = false;
    vi.stubGlobal("fetch", async (_input: unknown, init: RequestInit) => {
      calls.push(init);
      return new Response("{}");
    });
  });

  it("theo cookie của request", async () => {
    const { vamServerFetch } = await import("@/lib/sandbox-fetch");
    await vamServerFetch("https://x/rest/v1/matches", { method: "PATCH" });
    cookieState.has = true;
    await vamServerFetch("https://x/rest/v1/matches", { method: "PATCH" });
    cookieState.throws = true;
    await vamServerFetch("https://x/rest/v1/matches", { method: "PATCH" });
    expect(calls.map((init) => new Headers(init.headers).has(SANDBOX_HEADER))).toEqual([false, true, false]);
  });
});

describe("mọi client Supabase phía máy chủ đi qua vamServerFetch", () => {
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (/\.(ts|tsx)$/.test(name)) out.push(full);
    }
    return out;
  }
  it("createClient chỉ ở chỗ đã duyệt, và chỗ server có vamServerFetch", () => {
    // Trình duyệt (lib/supabase.ts, trang đặt lại mật khẩu) không đọc được cookie httpOnly; chúng
    // chỉ dùng khoá anon + RLS nên không mở được đường ghi bằng service-role.
    const browserOnly = new Set(["lib/supabase.ts", "app/reset-password/page.tsx"]);
    const offenders: string[] = [];
    for (const file of [...walk("app"), ...walk("lib")]) {
      const rel = file.split(path.sep).join("/");
      const text = readFileSync(file, "utf8");
      if (!/createClient\(/.test(text) || browserOnly.has(rel)) continue;
      const clients = text.split("createClient(").length - 1;
      const fetches = text.split("fetch: vamServerFetch").length - 1;
      if (fetches < clients) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});
