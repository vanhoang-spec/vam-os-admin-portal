/** VAM00044 — lệnh xem trước / gửi thử / gửi chính thức: cổng quyền, mùa, rào gửi. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));
vi.mock("@/lib/program-scope", () => ({ getAdminScopeContext: vi.fn(), canOperateSeason: vi.fn() }));
vi.mock("@/lib/email-templates", () => ({ getMailSeason: vi.fn(), getEmailTemplate: vi.fn() }));
vi.mock("@/lib/bulk-mail", () => ({
  createEmailBatch: vi.fn(), createRecapNoticeEmailBatch: vi.fn(), listBulkRecipients: vi.fn(), listEmailBatches: vi.fn(), listRecapNoticeRecipients: vi.fn(), runEmailBatch: vi.fn()
}));
vi.mock("@/lib/email", () => ({ sendTemplatedEmail: vi.fn() }));

import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";
import { getEmailTemplate, getMailSeason } from "@/lib/email-templates";
import { createEmailBatch, createRecapNoticeEmailBatch, listBulkRecipients, listEmailBatches, listRecapNoticeRecipients, runEmailBatch } from "@/lib/bulk-mail";
import { sendTemplatedEmail } from "@/lib/email";
import { previewRecapNoticeAction, sendTestRecapNoticeAction, startBulkSendAction, startRecapNoticeAction } from "@/app/actions/bulk-mail";
import { initialBulkMailActionState as init, initialRecapNoticePreviewState as initPreview } from "@/lib/bulk-mail-action-types";

const RANGE = { from: "2026-11-01", to: "2026-11-30" };
const P = (n: number, count: number, email = `n${n}@x.org`) => ({ personId: `p${n}`, fullName: `Người ${n}`, email, role: "mentee" as const, recapStats: { count, ...RANGE } });
const form = (over: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [k, v] of Object.entries({ season_id: "s1", template_id: "t1", from: "01/11/2026", to: "30/11/2026", confirm_count: "2", ...over })) data.append(k, v);
  return data;
};
const template = (over = {}) =>
  vi.mocked(getEmailTemplate).mockResolvedValue({ row: { id: "t1", seasonId: "s1", kind: "general_announcement", name: "News", subject: "Monthly", body: "Chào {{ten_nguoi_nhan}}: {{so_recap}}", bodyHtml: null, status: "approved", ...over }, error: null } as never);
const asRole = (role: string) => vi.mocked(getCurrentAdminUser).mockResolvedValue({ id: "u1", email: "admin@vam.org", role, status: "active" } as never);

beforeEach(() => {
  vi.clearAllMocks();
  asRole("admin");
  vi.mocked(getMailSeason).mockResolvedValue({ ok: true, id: "s1", code: "S12" });
  vi.mocked(getAdminScopeContext).mockResolvedValue({ scopeError: null } as never);
  vi.mocked(canOperateSeason).mockResolvedValue(true);
  template();
  vi.mocked(listRecapNoticeRecipients).mockResolvedValue({
    partition: { sendable: [P(1, 2), P(2, 0)], unreachable: [] }, error: null,
    stats: { recaps: 2, zero: 1, fallbackInRange: 1, missingPosted: 1, noDate: 0, unlinked: 0 }
  });
  vi.mocked(listEmailBatches).mockResolvedValue({ rows: [], error: null });
  vi.mocked(createRecapNoticeEmailBatch).mockResolvedValue({ batch: { id: "b1" }, error: null } as never);
  vi.mocked(runEmailBatch).mockResolvedValue({ ok: true, sent: 2, failed: 0, skipped: 0, remaining: 0, problems: [], error: null });
  vi.mocked(sendTemplatedEmail).mockResolvedValue({ ok: true, skipped: false } as never);
});
const nothingSent = () => {
  expect(createRecapNoticeEmailBatch).not.toHaveBeenCalled();
  expect(createEmailBatch).not.toHaveBeenCalled();
  expect(runEmailBatch).not.toHaveBeenCalled();
  expect(sendTemplatedEmail).not.toHaveBeenCalled();
};

describe("cổng chung của cả ba lệnh", () => {
  const all = async (data: () => FormData) => [
    (await previewRecapNoticeAction(initPreview, data())).ok,
    (await sendTestRecapNoticeAction(init, data())).ok,
    (await startRecapNoticeAction(init, data())).ok
  ];
  it.each(["core_team", "support_team", "reviewer"])("%s: từ chối", async (role) => {
    asRole(role);
    expect(await all(form)).toEqual([false, false, false]);
    expect(listRecapNoticeRecipients).not.toHaveBeenCalled();
    nothingSent();
  });
  it("không có phạm vi; mùa khác; ngày sai; mẫu mùa khác; mẫu thiếu ô; đọc lỗi", async () => {
    vi.mocked(canOperateSeason).mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    expect(await all(form)).toEqual([false, false, false]);
    expect(await all(() => form({ season_id: "s2" }))).toEqual([false, false, false]);
    expect(await all(() => form({ season_id: "" }))).toEqual([false, false, false]);
    expect(await all(() => form({ from: "31/02/2026" }))).toEqual([false, false, false]);
    template({ seasonId: "s2" });
    expect(await all(form)).toEqual([false, false, false]);
    template({ body: "Chào {{ten_nguoi_nhan}}" });
    expect(await all(form)).toEqual([false, false, false]);
    template();
    vi.mocked(listRecapNoticeRecipients).mockResolvedValue({ partition: { sendable: [], unreachable: [] }, error: "hỏng", stats: null });
    expect(await all(form)).toEqual([false, false, false]);
    nothingSent();
  });
});

describe("xem trước", () => {
  it("thư hoàn chỉnh của đúng người chọn, kèm số liệu; không ghi không gửi", async () => {
    const state = await previewRecapNoticeAction(initPreview, form({ person_id: "p2" }));
    expect(state).toMatchObject({ ok: true, sendable: 2, personId: "p2", subject: "Monthly", stats: { fallbackInRange: 1 } });
    expect(state.html).toContain("Người 2: 0");
    expect(state.rows).toEqual([{ personId: "p1", fullName: "Người 1", count: 2 }, { personId: "p2", fullName: "Người 2", count: 0 }]);
    nothingSent();
  });
  it("bản nháp xem trước được; id lạ thì từ chối", async () => {
    template({ status: "draft" });
    expect((await previewRecapNoticeAction(initPreview, form())).ok).toBe(true);
    expect((await previewRecapNoticeAction(initPreview, form({ person_id: "la" }))).ok).toBe(false);
  });
});

describe("gửi thử", () => {
  it("admin không phải mentee: dữ liệu mẫu, chỉ tới admin, không lô", async () => {
    const state = await sendTestRecapNoticeAction(init, form());
    expect(state.ok).toBe(true);
    const call = vi.mocked(sendTemplatedEmail).mock.calls[0][0];
    expect(sendTemplatedEmail).toHaveBeenCalledTimes(1);
    expect(call.toEmail).toBe("admin@vam.org");
    expect(call.subject).toBe("[THỬ] Monthly");
    expect(call.body).toContain("Nguyễn Văn A");
    expect(call.batchId).toBeUndefined();
    expect(createRecapNoticeEmailBatch).not.toHaveBeenCalled();
    expect(runEmailBatch).not.toHaveBeenCalled();
  });
  it("admin là mentee trong mùa: số thật", async () => {
    vi.mocked(listRecapNoticeRecipients).mockResolvedValue({ partition: { sendable: [P(1, 2), P(7, 5, "admin@vam.org")], unreachable: [] }, error: null, stats: {} as never });
    await sendTestRecapNoticeAction(init, form());
    expect(vi.mocked(sendTemplatedEmail).mock.calls[0][0].body).toBe("Chào Người 7: 5");
  });
});

describe("gửi chính thức", () => {
  it("chốt danh sách máy chủ dựng rồi chạy lô", async () => {
    const state = await startRecapNoticeAction(init, form());
    expect(state).toMatchObject({ ok: true, batchId: "b1" });
    expect(vi.mocked(createRecapNoticeEmailBatch).mock.calls[0][0]).toMatchObject({ seasonId: "s1", recipients: [P(1, 2), P(2, 0)] });
    expect(sendTemplatedEmail).not.toHaveBeenCalled();
  });
  it("chưa duyệt / gõ sai số / lô cùng mẫu đang dở / đọc lô lỗi: không mở lô", async () => {
    template({ status: "draft" });
    expect((await startRecapNoticeAction(init, form())).ok).toBe(false);
    template();
    expect((await startRecapNoticeAction(init, form({ confirm_count: "3" }))).ok).toBe(false);
    vi.mocked(listEmailBatches).mockResolvedValueOnce({ rows: [{ id: "b0", audience: "mentee_recap_notice", status: "running", templateId: "t1" }] as never, error: null });
    expect((await startRecapNoticeAction(init, form())).message).toContain("Gửi tiếp");
    vi.mocked(listEmailBatches).mockResolvedValueOnce({ rows: [], error: "x" });
    expect((await startRecapNoticeAction(init, form())).ok).toBe(false);
    nothingSent();
  });
  it("mẫu có ô số liệu bị chặn ở đường gửi chung, trước khi mở lô", async () => {
    vi.mocked(listBulkRecipients).mockResolvedValue({ partition: { sendable: [P(1, 2)], unreachable: [] }, error: null });
    const state = await startBulkSendAction(init, form({ audience: "mentee", confirm_count: "1" }));
    expect(state.ok).toBe(false);
    expect(state.message).toContain("so_recap");
    nothingSent();
  });
});
