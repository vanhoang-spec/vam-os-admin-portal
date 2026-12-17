/**
 * VAM00058 đợt 2 — cửa vào khu thử. Phải đúng: chưa đăng nhập → /login; không có quyền hoặc khu
 * thử chưa đủ lớp → KHÔNG đặt cookie; đủ → đặt cookie khu thử và xoá cookie "Xem như Mentor".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as { id: string } | null, allowed: false, ready: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ getCurrentSupabaseAuthUser: async () => state.user }));
vi.mock("@/lib/sandbox", () => ({
  SANDBOX_MAX_AGE_SECONDS: 60,
  canUseSandbox: async () => state.allowed,
  getSandboxStatus: async () => ({ ready: state.ready, mentorPersonId: state.ready ? "m1" : null }),
  createSandboxCookieValue: () => "signed"
}));

import { POST } from "@/app/ct/khu-thu/vao/route";

const call = () => POST(new Request("https://os.example/ct/khu-thu/vao", { method: "POST" }));

describe("POST /ct/khu-thu/vao", () => {
  beforeEach(() => {
    state.user = { id: "u1" };
    state.allowed = true;
    state.ready = true;
  });
  it("chưa đăng nhập → /login, không cookie", async () => {
    state.user = null;
    const res = await call();
    expect(res.headers.get("location")).toContain("/login");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  it("không có quyền → không cookie", async () => {
    state.allowed = false;
    const res = await call();
    expect(res.headers.get("location")).toContain("loi=khong-co-quyen");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  it("chưa đủ lớp → không cookie", async () => {
    state.ready = false;
    const res = await call();
    expect(res.headers.get("location")).toContain("loi=chua-san-sang");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  it("đủ → cookie khu thử, xoá cookie xem như Mentor", async () => {
    const res = await call();
    const cookies = res.headers.get("set-cookie") ?? "";
    expect(cookies).toContain("vam_os_sandbox=signed");
    expect(cookies).toMatch(/vam_os_mentor_preview=;/);
  });
});
