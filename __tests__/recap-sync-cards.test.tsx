/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const rpc = vi.fn();
let role = "admin";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: async () => ({ role }) }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServerClient: async () => ({ rpc }) }));
vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  useFormState: (_action: unknown, initial: unknown) => [initial, () => {}],
  useFormStatus: () => ({ pending: false })
}));

import { ghepRecapChoAction } from "@/app/actions/recap-sync";
import { GhepRecapForm } from "@/app/operations/monthly/ghep-recap-form";
import { recapSyncHealth, safeFacebookUrl, type RecapSyncRun } from "@/lib/recap-sync-core";

afterEach(() => {
  cleanup();
  rpc.mockReset();
  role = "admin";
});

const run = (patch: Partial<RecapSyncRun>): RecapSyncRun => ({
  ran_at: "2026-12-19T08:00:00Z", posts_read: 1, inserted: 1, needs_review: 0, duplicate: 0,
  pending: 0, skipped_existing: 0, skipped_deleted: 0, error_code: null, ...patch
});

describe("recapSyncHealth", () => {
  it.each([
    ["chưa chạy", null, "2026-12-19T09:00:00Z", "none"],
    ["vừa chạy", run({}), "2026-12-19T09:00:00Z", "ok"],
    ["tuần trước, chưa tới hạn đỏ", run({}), "2026-12-27T09:00:00Z", "ok"],
    ["lỡ một kỳ", run({}), "2026-12-27T11:00:00Z", "bad"],
    ["lần cuối bị lỗi", run({ error_code: "file_quet_cu" }), "2026-12-19T09:00:00Z", "bad"]
  ])("%s → %s", (_n, r, now, tone) => {
    expect(recapSyncHealth(r, new Date(now)).tone).toBe(tone);
  });
});

describe("safeFacebookUrl", () => {
  it.each(["javascript:alert(1)", "http://www.facebook.com/x", "https://facebook.com.example.test/x", "không phải link"])("chặn %s", (v) => {
    expect(safeFacebookUrl(v)).toBeNull();
  });
  it("cho link https tới facebook", () => {
    expect(safeFacebookUrl("https://www.facebook.com/groups/1/posts/2/")).toBe("https://www.facebook.com/groups/1/posts/2/");
  });
});

describe("GhepRecapForm", () => {
  it("bài chờ ghép có ô mã và hai nút", () => {
    render(<GhepRecapForm id="a" menteeCode="" edited={false} />);
    expect(screen.getByLabelText("Mã mentee")).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Ghép vào cặp", "Bỏ qua"]);
  });
  it("bài đã bị sửa chỉ có nút Đã xem", () => {
    render(<GhepRecapForm id="a" menteeCode="" edited />);
    expect(screen.queryByLabelText("Mã mentee")).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Đã xem"]);
  });
});

describe("ghepRecapChoAction", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };
  const call = (fields: Record<string, string>) => ghepRecapChoAction({ ok: false, message: "" }, form(fields));

  it("vai viewer không gọi RPC", async () => {
    role = "viewer";
    expect((await call({ id, ma_mentee: "X" })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("thiếu mã hoặc id lạ không gọi RPC", async () => {
    await call({ id, intent: "ghep" });
    await call({ id: "abc", ma_mentee: "X" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("ghép gửi đúng tham số; bỏ qua gửi mã null", async () => {
    rpc.mockResolvedValue({ data: { ok: true, code: "DA_GHEP" }, error: null });
    expect((await call({ id, intent: "ghep", ma_mentee: " UEHE0001 " })).ok).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("ghep_recap_cho", { p_id: id, p_ma_mentee: "UEHE0001" });
    await call({ id, intent: "bo_qua", ma_mentee: "UEHE0001" });
    expect(rpc).toHaveBeenLastCalledWith("ghep_recap_cho", { p_id: id, p_ma_mentee: null });
  });
  it("RPC từ chối thì báo lý do", async () => {
    rpc.mockResolvedValue({ data: { ok: false, code: "KHONG_CO_CAP" }, error: null });
    expect(await call({ id, ma_mentee: "X" })).toEqual({ ok: false, message: expect.stringContaining("Không có cặp") });
  });
});
