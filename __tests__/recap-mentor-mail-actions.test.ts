/** VAM00056 — lệnh xem trước / gửi thử / gửi với đối tượng Mentor, Cả hai và bộ lọc tình trạng recap. */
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
import { createRecapNoticeEmailBatch, listEmailBatches, listRecapNoticeRecipients, runEmailBatch } from "@/lib/bulk-mail";
import { sendTemplatedEmail } from "@/lib/email";
import { previewRecapNoticeAction, sendTestRecapNoticeAction, startRecapNoticeAction } from "@/app/actions/bulk-mail";
import { initialBulkMailActionState as init, initialRecapNoticePreviewState as initPreview } from "@/lib/bulk-mail-action-types";

const RANGE = { from: "2026-12-01", to: "2026-12-15" };
const E = (n: number, count: number, email = `e${n}@x.org`) => ({ personId: `e${n}`, fullName: `Mentee ${n}`, email, role: "mentee" as const, recapStats: { count, ...RANGE } });
const M = (n: number, entries: Array<{ name: string; recaps: Array<{ date: string; url: string | null }> }>, email = `m${n}@x.org`) => ({
  personId: `m${n}`, fullName: `Mentor ${n}`, email, role: "mentor" as const,
  recapStats: { count: entries.reduce((sum, e) => sum + e.recaps.length, 0), ...RANGE }, mentorRecap: entries
});
const POST = { date: "2026-12-05", url: "https://fb.com/1" };
const form = (over: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [k, v] of Object.entries({ season_id: "s1", template_id: "t1", mentor_template_id: "t2", from: "01/12/2026", to: "15/12/2026", ...over })) data.append(k, v);
  return data;
};
const TEMPLATES: Record<string, Record<string, unknown>> = {
  t1: { id: "t1", seasonId: "s1", kind: "general_announcement", name: "Mentee", subject: "Recap", body: "Chào {{ten_nguoi_nhan}}: {{so_recap}}", bodyHtml: null, status: "approved" },
  t2: { id: "t2", seasonId: "s1", kind: "general_announcement", name: "Mentor", subject: "Tổng hợp", body: "Chào {{ten_nguoi_nhan}}\n{{tong_hop_recap}}", bodyHtml: null, status: "approved" }
};
const templates = (over: Record<string, Record<string, unknown>> = {}) =>
  vi.mocked(getEmailTemplate).mockImplementation(async (id: string) => ({ row: TEMPLATES[id] ? { ...TEMPLATES[id], ...over[id] } : null, error: null }) as never);
const lists = (mentees: unknown[], mentors: unknown[], mentorUnreachable: unknown[] = []) =>
  vi.mocked(listRecapNoticeRecipients).mockResolvedValue({
    partition: { sendable: mentees, unreachable: [] }, error: null,
    stats: { recaps: 0, zero: 0, fallbackInRange: 0, missingPosted: 0, noDate: 0, unlinked: 0 },
    mentors: { sendable: mentors, unreachable: mentorUnreachable }
  } as never);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentAdminUser).mockResolvedValue({ id: "u1", email: "admin@vam.org", role: "admin", status: "active" } as never);
  vi.mocked(getMailSeason).mockResolvedValue({ ok: true, id: "s1", code: "S12" });
  vi.mocked(getAdminScopeContext).mockResolvedValue({ scopeError: null } as never);
  vi.mocked(canOperateSeason).mockResolvedValue(true);
  templates();
  lists([E(1, 2), E(2, 0)], [M(7, [{ name: "Mentee 1", recaps: [POST] }]), M(8, [{ name: "Mentee 9", recaps: [] }])]);
  vi.mocked(listEmailBatches).mockResolvedValue({ rows: [], error: null });
  let n = 0;
  vi.mocked(createRecapNoticeEmailBatch).mockImplementation(async () => ({ batch: { id: `b${++n}` }, error: null }) as never);
  vi.mocked(runEmailBatch).mockResolvedValue({ ok: true, sent: 1, failed: 0, skipped: 0, remaining: 0, problems: [], error: null });
  vi.mocked(sendTemplatedEmail).mockResolvedValue({ ok: true, skipped: false } as never);
});
const created = () => vi.mocked(createRecapNoticeEmailBatch).mock.calls.map((c) => [c[0].templateId, c[0].recipients.map((r) => r.personId)]);
const nothingSent = () => {
  expect(createRecapNoticeEmailBatch).not.toHaveBeenCalled();
  expect(runEmailBatch).not.toHaveBeenCalled();
  expect(sendTemplatedEmail).not.toHaveBeenCalled();
};

describe("đối tượng nhận do máy chủ quyết", () => {
  it("Mentor: chỉ một lô, mẫu mentor, danh sách mentor máy chủ dựng; không đụng mẫu mentee", async () => {
    const state = await startRecapNoticeAction(init, form({ target: "mentor", template_id: "", confirm_count: "2" }));
    expect(state.ok).toBe(true);
    expect(vi.mocked(listRecapNoticeRecipients).mock.calls[0][0]).toMatchObject({ seasonId: "s1", withMentors: true });
    expect(created()).toEqual([["t2", ["m7", "m8"]]]);
    expect(vi.mocked(runEmailBatch).mock.calls[0][0]).toMatchObject({ subject: "Tổng hợp" });
  });
  it("Mentee (mặc định, form cũ): không dựng danh sách mentor", async () => {
    await startRecapNoticeAction(init, form({ mentor_template_id: "", confirm_count: "2" }));
    expect(vi.mocked(listRecapNoticeRecipients).mock.calls[0][0]).not.toHaveProperty("withMentors");
    expect(created()).toEqual([["t1", ["e1", "e2"]]]);
  });
  it("đối tượng / bộ lọc lạ, mẫu mentor thiếu ô, mẫu mentor mùa khác: từ chối, không gửi", async () => {
    expect((await startRecapNoticeAction(init, form({ target: "staff", confirm_count: "2" }))).ok).toBe(false);
    expect((await startRecapNoticeAction(init, form({ target: "mentor", recap_filter: "x", confirm_count: "2" }))).ok).toBe(false);
    templates({ t2: { body: "Chào {{ten_nguoi_nhan}} {{so_recap}}" } });
    expect((await startRecapNoticeAction(init, form({ target: "mentor", confirm_count: "2" }))).message).toContain("tong_hop_recap");
    templates({ t2: { seasonId: "s2" } });
    expect((await startRecapNoticeAction(init, form({ target: "both", confirm_count: "4" }))).ok).toBe(false);
    templates({ t1: { body: "{{ten_nguoi_nhan}} {{so_recap}} {{tong_hop_recap}}" } });
    expect((await startRecapNoticeAction(init, form({ target: "both", confirm_count: "4" }))).ok).toBe(false);
    nothingSent();
  });
});

describe("bộ lọc tình trạng recap", () => {
  it("Đã có recap: mentee có ≥ 1 recap, mentor có ≥ 1 mentee có recap", async () => {
    await startRecapNoticeAction(init, form({ target: "both", recap_filter: "has", confirm_count: "2" }));
    expect(created()).toEqual([["t1", ["e1"]], ["t2", ["m7"]]]);
  });
  it("Chưa có recap: phần còn lại; số gõ xác nhận là tổng hai bên", async () => {
    expect((await startRecapNoticeAction(init, form({ target: "both", recap_filter: "none", confirm_count: "4" }))).ok).toBe(false);
    await startRecapNoticeAction(init, form({ target: "both", recap_filter: "none", confirm_count: "2" }));
    expect(created()).toEqual([["t1", ["e2"]], ["t2", ["m8"]]]);
  });
});

describe("chống gửi trùng", () => {
  it("Cả hai: người vừa là mentee vừa là mentor chỉ nhận thư mentee; xem trước nói ra", async () => {
    lists([E(1, 2), E(2, 0, "chung@x.org")], [M(7, [{ name: "Mentee 1", recaps: [POST] }]), M(8, [{ name: "Mentee 9", recaps: [] }], "chung@x.org")]);
    const preview = await previewRecapNoticeAction(initPreview, form({ target: "both" }));
    expect(preview).toMatchObject({ ok: true, sendable: 3, menteeSendable: 2, mentorSendable: 1, crossDuplicates: ["Mentor 8"] });
    await startRecapNoticeAction(init, form({ target: "both", confirm_count: "3" }));
    expect(created()).toEqual([["t1", ["e1", "e2"]], ["t2", ["m7"]]]);
    const all = vi.mocked(createRecapNoticeEmailBatch).mock.calls.flatMap((c) => c[0].recipients.map((r) => r.email));
    expect(new Set(all).size).toBe(all.length);
  });
  it("lô dở dùng mẫu mentor: không mở lô nào, kể cả lô mentee", async () => {
    vi.mocked(listEmailBatches).mockResolvedValueOnce({ rows: [{ id: "b0", audience: "mentee_recap_notice", status: "running", templateId: "t2" }] as never, error: null });
    expect((await startRecapNoticeAction(init, form({ target: "both", confirm_count: "4" }))).message).toContain("Gửi tiếp");
    nothingSent();
  });
  it("mẫu mentor chưa duyệt: không mở lô nào", async () => {
    templates({ t2: { status: "draft" } });
    expect((await startRecapNoticeAction(init, form({ target: "both", confirm_count: "4" }))).ok).toBe(false);
    nothingSent();
  });
});

describe("xem trước và gửi thử thư mentor", () => {
  it("xem thư của một mentor: bảng recap của đúng mentor đó", async () => {
    const state = await previewRecapNoticeAction(initPreview, form({ target: "mentor", person_id: "mentor:m7" }));
    expect(state).toMatchObject({ ok: true, personId: "mentor:m7", subject: "Tổng hợp" });
    expect(state.html).toContain("Mentee 1 – 1 Recap");
    expect(state.html).toContain('href="https://fb.com/1"');
    expect(state.html).not.toContain("Mentee 9");
    expect(state.mentorRows).toEqual([
      { personId: "m7", fullName: "Mentor 7", count: 1, mentees: 1 },
      { personId: "m8", fullName: "Mentor 8", count: 0, mentees: 1 }
    ]);
    nothingSent();
  });
  it("bộ lọc không còn ai: báo rõ", async () => {
    lists([E(1, 0)], [M(8, [{ name: "Mentee 9", recaps: [] }])]);
    expect((await previewRecapNoticeAction(initPreview, form({ target: "both", recap_filter: "has" }))).message).toContain("bộ lọc");
  });
  it("gửi thử Cả hai: hai lá, chỉ tới admin, dữ liệu mẫu; không mở lô", async () => {
    const state = await sendTestRecapNoticeAction(init, form({ target: "both" }));
    expect(state.ok).toBe(true);
    const calls = vi.mocked(sendTemplatedEmail).mock.calls.map((c) => [c[0].toEmail, c[0].subject]);
    expect(calls).toEqual([["admin@vam.org", "[THỬ] Recap"], ["admin@vam.org", "[THỬ · Mentor] Tổng hợp"]]);
    expect(vi.mocked(sendTemplatedEmail).mock.calls[1][0].body).toContain("Nguyễn Văn B – 2 Recap");
    expect(createRecapNoticeEmailBatch).not.toHaveBeenCalled();
  });
  it("admin là mentor trong mùa: lá thử mentor mang bảng thật của chính họ", async () => {
    lists([E(1, 2)], [M(7, [{ name: "Mentee 1", recaps: [POST] }], "admin@vam.org")]);
    await sendTestRecapNoticeAction(init, form({ target: "mentor" }));
    expect(vi.mocked(sendTemplatedEmail).mock.calls[0][0].body).toContain("Mentee 1 – 1 Recap");
  });
});
