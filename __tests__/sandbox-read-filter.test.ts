/**
 * VAM00058 đợt 2 · lớp 3 — ẩn dữ liệu thử khỏi mọi câu đọc ở cửa fetch chung.
 * Phải đúng: đọc bảng có khu thử (kể cả bảng nhúng, có alias / hint, lồng nhau, đếm HEAD) được
 * thêm is_sandbox=eq.false; ghi, RPC, bảng không có khu thử: URL giữ nguyên; chế độ thử: không lọc;
 * chưa áp migration (status hỏng): không lọc.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applySandboxReadFilter, parseSelectEmbeds } from "@/lib/sandbox-core";

const cookie = vi.hoisted(() => ({ has: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (n: string) => n === "vam_os_sandbox" && cookie.has }) }));

const CAP = new Set(["matches", "people", "events"]);
const BASE = "https://x.supabase.co/rest/v1";

const params = (url: string) => Array.from(new URL(url).searchParams.entries());

describe("parseSelectEmbeds", () => {
  it("alias, hint, lồng nhau, spread", () => {
    expect(parseSelectEmbeds("id, mentor:people!matches_mentor_fk(id, full_name), events(id, scans:event_scans(id)), ...seasons(name)")).toEqual([
      { path: "mentor", table: "people" },
      { path: "events", table: "events" },
      { path: "events.scans", table: "event_scans" }
    ]);
  });
});

describe("applySandboxReadFilter", () => {
  it("đọc bảng có khu thử: thêm bộ lọc gốc và bộ lọc bảng nhúng", () => {
    const url = applySandboxReadFilter(`${BASE}/matches?select=id,mentee:people!fk(id),seasons(id)&status=eq.active`, "GET", CAP);
    expect(params(url)).toEqual([
      ["select", "id,mentee:people!fk(id),seasons(id)"],
      ["status", "eq.active"],
      ["is_sandbox", "eq.false"],
      ["mentee.is_sandbox", "eq.false"]
    ]);
  });
  it("bảng không có khu thử nhưng nhúng bảng có khu thử", () => {
    const url = applySandboxReadFilter(`${BASE}/seasons?select=id,events(id)`, "GET", CAP);
    expect(params(url)).toEqual([["select", "id,events(id)"], ["events.is_sandbox", "eq.false"]]);
  });
  it("đếm bằng HEAD cũng lọc", () => {
    expect(params(applySandboxReadFilter(`${BASE}/people?select=*`, "HEAD", CAP))).toContainEqual(["is_sandbox", "eq.false"]);
  });
  it("ghi, RPC, bảng thường, danh sách rỗng: giữ nguyên", () => {
    for (const [url, method, cap] of [
      [`${BASE}/matches?id=eq.1`, "PATCH", CAP],
      [`${BASE}/matches`, "POST", CAP],
      [`${BASE}/rpc/vam_x`, "GET", CAP],
      [`${BASE}/seasons?select=id`, "GET", CAP],
      [`${BASE}/matches?select=id`, "GET", new Set<string>()],
      ["https://x.supabase.co/auth/v1/user", "GET", CAP]
    ] as const) {
      expect(applySandboxReadFilter(url, method, cap)).toBe(url);
    }
  });
});

describe("vamServerFetch — đọc", () => {
  const seen: string[] = [];
  let statusOk = true;

  beforeEach(async () => {
    seen.length = 0;
    cookie.has = false;
    statusOk = true;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    vi.stubGlobal("fetch", async (input: string) => {
      if (input.endsWith("/rpc/vam_sandbox_status")) {
        return statusOk ? new Response(JSON.stringify({ capable: ["matches"] })) : new Response("no", { status: 404 });
      }
      seen.push(input);
      return new Response("[]");
    });
    (await import("@/lib/sandbox-fetch")).resetSandboxCapableCache();
  });

  it("người dùng thật: lọc; chế độ thử: không lọc", async () => {
    const { vamServerFetch } = await import("@/lib/sandbox-fetch");
    await vamServerFetch(`${BASE}/matches?select=id`, { method: "GET" });
    cookie.has = true;
    await vamServerFetch(`${BASE}/matches?select=id`, { method: "GET" });
    expect(seen).toEqual([`${BASE}/matches?select=id&is_sandbox=eq.false`, `${BASE}/matches?select=id`]);
  });

  it("chưa áp migration: không lọc", async () => {
    statusOk = false;
    const { vamServerFetch } = await import("@/lib/sandbox-fetch");
    await vamServerFetch(`${BASE}/matches?select=id`, { method: "GET" });
    expect(seen).toEqual([`${BASE}/matches?select=id`]);
  });
});
