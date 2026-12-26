/** lib/cross-mail.ts: gửi đúng người đúng nội dung, xin chỗ trước khi gửi, và không gửi gì khi có điều kiện chưa đạt. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { CROSS_MAIL_DEFAULTS } from "@/lib/cross-mail-core";

const S12 = "11111111-2222-4333-8444-000000000012";
const id = (n: number) => `11111111-2222-4333-8444-${String(n).padStart(12, "0")}`;
const [G, R, A, B, OLD] = [id(1), id(2), id(3), id(4), id(9)];

const h = vi.hoisted(() => ({
  op: null as Record<string, unknown> | null,
  tables: {} as Record<string, Record<string, any>[]>,
  events: [] as string[],
  inserted: [] as Record<string, any>[],
  rpc: vi.fn(),
  send: vi.fn(),
  sentToday: 0 as number | null
}));

function query(table: string) {
  let rows = [...(h.tables[table] ?? [])];
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
    in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
    gt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) > v)), q),
    order: (c: string) => ((rows = rows.sort((x, y) => String(x[c]).localeCompare(String(y[c])))), q),
    limit: (n: number) => ((rows = rows.slice(0, n)), q),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    insert: async (list: Record<string, any>[]) => {
      h.events.push(`insert:${table}`);
      h.inserted.push(...list);
      return { error: null };
    },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve)
  };
  return q;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cross-mentoring", async () => {
  const { parseCrossRpcError } = await import("@/lib/cross-mentoring-core");
  return {
    CROSS_DENIED: "Không có quyền", CROSS_SAFE_ERROR: "Hệ thống bận", crossOperatorFor: async () => h.op,
    crossFailure: (_label: string, error: { message?: string }) => ({ ok: false, message: parseCrossRpcError(error).message })
  };
});
vi.mock("@/lib/email", () => ({ resolveEmailBaseUrl: (o: string) => o, sendCrossGroupMail: h.send }));
vi.mock("@/lib/public-url", () => ({ getPublicOrigin: async () => "https://os.example.test" }));
vi.mock("@/lib/mentee-invite-dispatch", () => ({ countSentInWindow: async () => h.sentToday }));

import { loadCrossMailDraft, saveCrossMailTemplate, sendCrossGroupMails } from "@/lib/cross-mail";

const ready = (body: string) => body.replace(/\[BTC[^\]]*\]/, "Lan");
const texts = {
  mentee: { ...CROSS_MAIL_DEFAULTS.mentee, body: ready(CROSS_MAIL_DEFAULTS.mentee.body) },
  mentor: { ...CROSS_MAIL_DEFAULTS.mentor, body: ready(CROSS_MAIL_DEFAULTS.mentor.body) }
};
const everyone = [
  { role: "mentee" as const, registrationId: A, expectedSent: null },
  { role: "mentee" as const, registrationId: B, expectedSent: null },
  { role: "mentor" as const, registrationId: R, expectedSent: null }
];
const input = (over = {}) => ({ seasonId: S12, groupId: G, version: "v1", texts, recipients: everyone, ...over });
const calls = (fn: string) => h.rpc.mock.calls.filter(([name]) => name === fn).map(([, args]) => args);

beforeEach(() => {
  const reg = (key: string, name: string, person: string | null) => ({ id: key, season_id: S12, person_id: person, full_name: name, email: `${name}@example.test`, phone: "0900000000", topics: [], problem: "", goal: "", meeting_format: "Online" });
  h.sentToday = 0;
  h.events = [];
  h.inserted = [];
  h.tables = {
    seasons: [{ id: S12, code: "UEHM-S12" }],
    cross_groups: [{ id: G, season_id: S12, code: "UEHCRM0001", field: "Nhân sự", status: "finalized", mentor_registration_id: R, updated_at: "v1" }],
    cross_group_members: [
      { id: "m1", group_id: G, registration_id: A, added_at: "1", ended_at: null },
      { id: "m2", group_id: G, registration_id: B, added_at: "2", ended_at: null },
      { id: "m3", group_id: G, registration_id: OLD, added_at: "0", ended_at: "t" }
    ],
    cross_mentee_registrations: [reg(A, "an", "pa"), reg(B, "binh", null), reg(OLD, "cu", "pc")],
    cross_mentor_registrations: [{ ...reg(R, "mentor", "pr"), gender: "male" }],
    cross_group_mails: [],
    cross_mail_templates: []
  };
  h.rpc.mockReset().mockImplementation(async (fn: string, args: Record<string, any>) => {
    h.events.push(fn);
    if (fn === "vam_cross_mail_claim") return { data: { id: `mail-${args.p_registration}`, email: `db-${args.p_registration}@example.test` }, error: null };
    return { data: null, error: null };
  });
  h.send.mockReset().mockImplementation(async () => (h.events.push("send"), { ok: true, skipped: false }));
  h.op = { client: { from: query, rpc: h.rpc }, adminId: "u1", canEditFields: false };
});

describe("gửi", () => {
  it("mỗi người một thư: xin chỗ, ghi mã, gửi, chốt theo đúng thứ tự; địa chỉ lấy từ database", async () => {
    const result = await sendCrossGroupMails(input());
    expect(result).toMatchObject({ ok: true, sent: 3, failed: [], stop: false });
    const one = ["vam_cross_mail_claim", "insert:cross_profile_links", "send", "vam_cross_mail_finish"];
    expect(h.events).toEqual(["vam_cross_mail_recover", ...one, ...one, ...one]);
    expect(calls("vam_cross_mail_claim")[0]).toMatchObject({ p_actor: "u1", p_group: G, p_version: "v1", p_role: "mentee", p_registration: A, p_expected_sent: null });
    expect(h.send.mock.calls.map(([m]) => [m.role, m.toEmail, m.mailId])).toEqual([["mentee", `db-${A}@example.test`, `mail-${A}`], ["mentee", `db-${B}@example.test`, `mail-${B}`], ["mentor", `db-${R}@example.test`, `mail-${R}`]]);
    expect(calls("vam_cross_mail_finish").every((a) => a.p_sent === true)).toBe(true);
  });

  it("mã trong thư khớp hash đã ghi, đúng người xem và người được xem; chưa có hồ sơ thì không có link", async () => {
    await sendCrossGroupMails(input());
    const tokens = h.send.mock.calls.map(([m]) => Array.from(String(m.mail.html).matchAll(/ho-so\/([\w-]+)/g)).map((x) => x[1]));
    expect(tokens.map((t) => t.length)).toEqual([1, 1, 1]);
    const hashes = tokens.flat().map((t) => createHash("sha256").update(t).digest("hex"));
    expect(h.inserted.map((l) => l.token_hash)).toEqual(hashes);
    expect(h.inserted.map((l) => [l.subject_role, l.viewer_registration_id, l.subject_registration_id])).toEqual([["mentor", A, R], ["mentor", B, R], ["mentee", R, A]]);
    const mentorMail = h.send.mock.calls[2][0].mail.text;
    expect(mentorMail).toContain("Kính gửi Anh mentor");
    expect(mentorMail).toContain("Mentee 2: binh");
    expect(mentorMail).not.toContain("cu@example.test");
  });

  it("một người lỗi: báo tên, người khác vẫn đi; bị chặn trùng thì không gửi", async () => {
    h.send.mockResolvedValueOnce({ ok: false, skipped: false, reason: "Hộp thư hỏng" });
    h.rpc.mockImplementation(async (fn: string, args: Record<string, any>) => {
      if (fn === "vam_cross_mail_claim" && args.p_registration === B) return { data: null, error: { message: "CROSS_MAIL_ALREADY: binh vừa được gửi." } };
      return { data: { id: `mail-${args.p_registration}`, email: "x@example.test" }, error: null };
    });
    const result = await sendCrossGroupMails(input());
    expect(result).toMatchObject({ ok: false, sent: 1, stop: false, failed: [{ name: "an", reason: "Hộp thư hỏng" }, { name: "binh", reason: "binh vừa được gửi." }] });
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(calls("vam_cross_mail_finish").map((a) => [a.p_mail, a.p_sent])).toEqual([[`mail-${A}`, false], [`mail-${R}`, true]]);
  });

  it.each([
    ["nhà cung cấp không trả lời", async () => ({ ok: false, skipped: false, providerStatus: null, uncertain: true })],
    ["bộ gửi ném lỗi", async () => Promise.reject(new Error("đứt"))]
  ])("%s: ghi là không rõ kết quả, người khác vẫn đi", async (_name, answer) => {
    h.send.mockImplementationOnce(answer);
    const result = await sendCrossGroupMails(input());
    expect(result).toMatchObject({ ok: false, sent: 2, stop: false, failed: [{ name: "an", uncertain: true }] });
    expect(calls("vam_cross_mail_finish").map((a) => [a.p_sent, a.p_uncertain])).toEqual([[false, true], [true, false], [true, false]]);
  });

  it.each([
    ["chạm trần nhà cung cấp", { ok: false, skipped: false, providerStatus: 429 }],
    ["môi trường tắt gửi thư", { ok: true, skipped: true }]
  ])("%s: dừng ngay, không tính là đã gửi", async (_name, outcome) => {
    h.send.mockResolvedValue(outcome);
    expect(await sendCrossGroupMails(input())).toMatchObject({ ok: false, sent: 0, stop: true });
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(calls("vam_cross_mail_finish")).toMatchObject([{ p_sent: false }]);
  });
});

describe("không gửi gì", () => {
  it.each([
    ["không có quyền", () => (h.op = null), {}],
    ["nhóm đã đổi sau bản xem trước", () => (h.tables.cross_groups[0].updated_at = "v2"), {}],
    ["nhóm nháp", () => (h.tables.cross_groups[0].status = "draft"), {}],
    ["nhóm của mùa khác", () => (h.tables.cross_groups[0].season_id = "khac"), {}],
    ["hết hạn mức", () => (h.sentToday = 2918), {}],
    ["không đếm được hạn mức", () => (h.sentToday = null), {}],
    ["chưa điền hotline", () => {}, { texts: CROSS_MAIL_DEFAULTS }],
    ["ô lạ trong nội dung sửa", () => {}, { texts: { ...texts, mentor: { subject: "x", body: "{{la}}" } } }],
    ["người ngoài nhóm", () => {}, { recipients: [...everyone, { role: "mentee" as const, registrationId: OLD, expectedSent: null }] }],
    ["không chọn ai", () => {}, { recipients: [] }]
  ])("%s", async (_name, spoil, over) => {
    spoil();
    const result = await sendCrossGroupMails(input(over));
    expect(result).toMatchObject({ ok: false, sent: 0 });
    expect(calls("vam_cross_mail_claim")).toEqual([]);
    expect(h.inserted).toEqual([]);
    expect(h.send).not.toHaveBeenCalled();
  });
});

describe("bản xem trước và mẫu", () => {
  it("tình trạng từng người: thư đã gửi gần nhất, lỗi của lần gần nhất, đang gửi", async () => {
    const mail = (key: string, registration: string, status: string, at: string | null, role = "mentee") => ({ id: key, group_id: G, role, registration_id: registration, status, error: status === "failed" ? "hỏng" : null, finished_at: at });
    h.tables.cross_group_mails = [mail("1", A, "sent", "2026-12-01"), mail("2", A, "sent", "2026-12-03"), mail("3", A, "failed", "2026-12-02"), mail("4", B, "failed", "2026-12-01"), mail("5", R, "sending", null, "mentor")];
    h.tables.cross_mail_templates = [{ role: "mentor", subject: "Riêng", body: "Nội dung", version: 3 }];
    const draft = await loadCrossMailDraft(S12, [G]);
    if (!draft.ok) throw new Error(draft.message);
    expect(draft.data.groups[0].recipients).toMatchObject([
      { registrationId: A, lastSentId: "2", lastError: "", sending: false },
      { registrationId: B, lastSentId: null, lastError: "hỏng" },
      { registrationId: R, lastSentId: null, sending: true }
    ]);
    expect(draft.data).toMatchObject({ versions: { mentee: 0, mentor: 3 }, texts: { mentee: CROSS_MAIL_DEFAULTS.mentee, mentor: { subject: "Riêng" } }, room: 2920 });
    expect((await loadCrossMailDraft(S12, [G, OLD])).ok).toBe(false);
  });

  it("lần gửi không rõ kết quả: còn nghi vấn cho tới khi có thư chắc chắn đã đi", async () => {
    const mail = (key: string, registration: string, status: string, at: string, uncertain = false) => ({ id: key, group_id: G, role: "mentee", registration_id: registration, status, uncertain, error: status === "failed" ? "x" : null, finished_at: at });
    h.tables.cross_group_mails = [mail("1", A, "failed", "2026-12-01", true), mail("2", A, "failed", "2026-12-02"), mail("3", B, "failed", "2026-12-01", true), mail("4", B, "sent", "2026-12-02")];
    const draft = await loadCrossMailDraft(S12, [G]);
    if (!draft.ok) throw new Error(draft.message);
    expect(draft.data.groups[0].recipients).toMatchObject([
      { registrationId: A, lastSentId: null, uncertain: true, guardId: "1" },
      { registrationId: B, lastSentId: "4", uncertain: false, guardId: "4" },
      { registrationId: R, uncertain: false, guardId: null }
    ]);
  });

  it("Core Team không sửa được mẫu; Admin thì được, mẫu hỏng bị chặn trước khi ghi", async () => {
    expect((await saveCrossMailTemplate(S12, "mentee", texts.mentee, 0)).ok).toBe(false);
    h.op = { ...h.op, canEditFields: true };
    expect((await saveCrossMailTemplate(S12, "mentee", { subject: "x", body: "{{la}}" }, 0)).ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
    expect((await saveCrossMailTemplate(S12, "mentee", texts.mentee, 0)).ok).toBe(true);
    expect(calls("vam_cross_set_mail_template")).toMatchObject([{ p_actor: "u1", p_role: "mentee", p_expected_version: 0 }]);
  });
});
