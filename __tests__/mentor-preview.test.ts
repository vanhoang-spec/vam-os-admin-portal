/**
 * VAM00058 đợt 1 — "Xem như Mentor" chỉ đọc.
 *
 * Ca quan trọng nhất: khi cookie xem thử có mặt, MỌI request ghi đi qua
 * middleware bị trả 403 trước khi tới bất kỳ trang / server action / API nào,
 * và không một lệnh fetch nào (Supabase) được phát ra.
 */
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";
import {
  MENTOR_PREVIEW_BLOCKED_MESSAGE,
  MENTOR_PREVIEW_COOKIE,
  MENTOR_PREVIEW_EXIT_PATH,
  canUseMentorPreview,
  decodeMentorPreviewToken,
  encodeMentorPreviewToken,
  isMentorPreviewBlockedWrite
} from "@/lib/mentor-preview-core";

const BASE = "https://os.example.test";
const PERSON = "11111111-2222-3333-4444-555555555555";

function req(method: string, path: string, withCookie: boolean, extraHeaders: Record<string, string> = {}) {
  const headers = new Headers(extraHeaders);
  if (withCookie) headers.set("cookie", `${MENTOR_PREVIEW_COOKIE}=bat-ky`);
  return new NextRequest(new URL(path, BASE), { method, headers });
}

describe("middleware chặn ghi khi đang xem như Mentor", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchSpy = vi.fn(async () => new Response("{}", { status: 401 }));
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => vi.unstubAllGlobals());

  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    it(`${method} có cookie → 403 kèm lời báo, không gọi Supabase`, async () => {
      const res = await middleware(req(method, "/ct", true, { "next-action": "abc123" }));
      expect(res.status).toBe(403);
      expect(res.headers.get("x-vam-mentor-preview-blocked")).toBe("1");
      expect(await res.json()).toEqual({ error: MENTOR_PREVIEW_BLOCKED_MESSAGE });
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  }

  it("chặn cả API ghi, trang quản trị và đường công khai", async () => {
    for (const path of ["/api/exports/custom-form", "/admin/users", "/events/new", "/register/abc", "/mentor/bao-btc-mentoring-issue"]) {
      const res = await middleware(req("POST", path, true));
      expect(res.status, path).toBe(403);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("GET có cookie không bị chặn ở bước này", async () => {
    const res = await middleware(req("GET", "/ct", true));
    expect(res.status).not.toBe(403);
  });

  it("POST không có cookie không bị chặn", async () => {
    const res = await middleware(req("POST", "/ct", false));
    expect(res.status).not.toBe(403);
  });

  it("đường thoát được lọt qua", async () => {
    const res = await middleware(req("POST", MENTOR_PREVIEW_EXIT_PATH, true));
    expect(res.status).not.toBe(403);
  });
});

describe("isMentorPreviewBlockedWrite", () => {
  it("chỉ GET/HEAD/OPTIONS và đường thoát được qua", () => {
    const base = { hasPreviewCookie: true, pathname: "/ct" };
    expect(isMentorPreviewBlockedWrite({ ...base, method: "GET" })).toBe(false);
    expect(isMentorPreviewBlockedWrite({ ...base, method: "head" })).toBe(false);
    expect(isMentorPreviewBlockedWrite({ ...base, method: "OPTIONS" })).toBe(false);
    expect(isMentorPreviewBlockedWrite({ ...base, method: "POST" })).toBe(true);
    expect(isMentorPreviewBlockedWrite({ ...base, method: "" })).toBe(true);
    expect(isMentorPreviewBlockedWrite({ hasPreviewCookie: true, method: "POST", pathname: `${MENTOR_PREVIEW_EXIT_PATH}/` })).toBe(false);
    expect(isMentorPreviewBlockedWrite({ hasPreviewCookie: true, method: "POST", pathname: `${MENTOR_PREVIEW_EXIT_PATH}/x` })).toBe(true);
    expect(isMentorPreviewBlockedWrite({ hasPreviewCookie: true, method: "POST", pathname: "/api/mentor-preview" })).toBe(true);
    expect(isMentorPreviewBlockedWrite({ hasPreviewCookie: false, method: "POST", pathname: "/ct" })).toBe(false);
  });
});

describe("canUseMentorPreview", () => {
  it("chỉ admin / super_admin", () => {
    expect(canUseMentorPreview("admin")).toBe(true);
    expect(canUseMentorPreview("super_admin")).toBe(true);
    for (const role of ["core_team", "support_team", "reviewer", "viewer", "mentee", "mentor", "", null, undefined]) {
      expect(canUseMentorPreview(role)).toBe(false);
    }
  });
});

describe("token cookie ký", () => {
  const sign = (data: string) => createHmac("sha256", "k").update(data).digest("hex");
  const otherSign = (data: string) => createHmac("sha256", "khac").update(data).digest("hex");
  const now = 1_000_000;
  const token = encodeMentorPreviewToken({ personId: PERSON, authUserId: "auth-1", exp: now + 1000 }, sign);

  it("giải được token đúng", () => {
    expect(decodeMentorPreviewToken(token, sign, now)).toEqual({ personId: PERSON, authUserId: "auth-1", exp: now + 1000 });
  });
  it("từ chối chữ ký khác, hết hạn, sửa nội dung, rác", () => {
    expect(decodeMentorPreviewToken(token, otherSign, now)).toBeNull();
    expect(decodeMentorPreviewToken(token, sign, now + 1000)).toBeNull();
    const [, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ personId: PERSON, authUserId: "auth-2", exp: now + 1000 })).toString("base64url");
    expect(decodeMentorPreviewToken(`${forged}.${sig}`, sign, now)).toBeNull();
    expect(decodeMentorPreviewToken("", sign, now)).toBeNull();
    expect(decodeMentorPreviewToken("a.b.c", sign, now)).toBeNull();
    const badPerson = encodeMentorPreviewToken({ personId: "x", authUserId: "a", exp: now + 1 }, sign);
    expect(decodeMentorPreviewToken(badPerson, sign, now)).toBeNull();
  });
});
