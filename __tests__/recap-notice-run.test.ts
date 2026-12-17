/** VAM00044 — đọc số liệu, chốt lô, gửi / Gửi tiếp (lib/bulk-mail thật, giả database + hàm gửi thư). */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendTemplatedEmail: vi.fn(async () => ({ ok: true, skipped: false })) }));

import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { sendTemplatedEmail } from "@/lib/email";
import { createCustomEmailBatch, createRecapNoticeEmailBatch, listBulkRecipients, listRecapNoticeRecipients, runEmailBatch, type EmailBatchRow } from "@/lib/bulk-mail";

type Row = Record<string, unknown>;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S12 = u(12);
const BATCH = u(71);

function fakeDb(tables: Record<string, Row[]>, fail: Record<string, Row> = {}, insertFail: Record<string, Row> = {}) {
  const writes: Array<{ table: string; op: string; payload: any }> = [];
  const selects: Array<[string, string]> = [];
  const client = {
    rpc: async () => ({ data: true, error: null }),
    from(table: string) {
      let rows = (tables[table] ?? []).slice();
      let span: [number, number] | null = null;
      let limit: number | null = null;
      let mode = "read";
      let inserted: Row[] = [];
      let single = false;
      const filter = (fn: (row: Row) => boolean) => ((rows = rows.filter(fn)), chain);
      const chain: any = {
        select: (cols?: string) => (selects.push([table, String(cols ?? "")]), chain),
        eq: (c: string, v: unknown) => (mode === "read" ? filter((r) => r[c] === v) : chain),
        in: (c: string, v: unknown[]) => filter((r) => v.includes(r[c])),
        gt: (c: string, v: unknown) => filter((r) => String(r[c]) > String(v)),
        gte: (c: string, v: unknown) => filter((r) => String(r[c] ?? "") >= String(v)),
        neq: (c: string, v: unknown) => filter((r) => r[c] !== v),
        order: (c: string) => (rows.sort((a, b) => String(a[c]).localeCompare(String(b[c]))), chain),
        limit: (n: number) => ((limit = n), chain),
        range: (a: number, b: number) => ((span = [a, b]), chain),
        single: () => ((single = true), chain),
        insert: (payload: Row | Row[]) => {
          mode = "insert";
          inserted = (Array.isArray(payload) ? payload : [payload]).map((r, i) => ({ id: u(900 + i), ...r }));
          writes.push({ table, op: "insert", payload });
          return chain;
        },
        update: (payload: Row) => ((mode = "update"), writes.push({ table, op: "update", payload }), chain),
        then: (ok: any, no: any) => {
          if (mode === "insert") {
            return Promise.resolve(insertFail[table] ? { data: null, error: insertFail[table] } : { data: single ? inserted[0] : inserted, error: null }).then(ok, no);
          }
          if (mode === "update") return Promise.resolve({ data: null, error: null }).then(ok, no);
          if (fail[table]) return Promise.resolve({ data: null, error: fail[table] }).then(ok, no);
          let out = rows;
          if (span) out = out.slice(span[0], span[1] + 1);
          out = out.slice(0, Math.min(limit ?? 1000, 1000));
          return Promise.resolve({ data: out, error: null, count: rows.length }).then(ok, no);
        }
      };
      return chain;
    }
  };
  return { client, writes, selects };
}

const recap = (n: number, mentee: string, over: Row = {}): Row => ({
  id: u(n), season_id: S12, mentee_person_id: mentee, meeting_date: "2026-11-10", status: "submitted", captured_by: null, created_at: "2026-11-12T00:00:00Z", posted_date: "2026-11-12", ...over
});
const seed = (): Record<string, Row[]> => ({
  person_season_memberships: [
    { person_id: u(1), season_id: S12, role: "mentee", status: "active" },
    { person_id: u(2), season_id: S12, role: "mentee", status: "active" },
    { person_id: u(3), season_id: S12, role: "mentee", status: "active" },
    { person_id: u(4), season_id: S12, role: "mentor", status: "active" },
    { person_id: u(5), season_id: S12, role: "mentee", status: "inactive" }
  ],
  people: [1, 2, 3, 4, 5].map((n) => ({ id: u(n), full_name: `Người ${n}`, email_primary: n === 3 ? null : `n${n}@x.org` })),
  mentoring_recaps: [recap(41, u(1)), recap(42, u(1), { posted_date: null, status: "needs_review" }), recap(43, u(1), { season_id: u(11) }), recap(44, u(1), { status: "rejected" })],
  mentor_profiles: [], mentee_profiles: [], outbound_emails: [], email_batches: [], email_batch_recipients: [], email_batch_attachments: []
});
const use = (tables = seed(), fail = {}, insertFail = {}) => {
  const db = fakeDb(tables, fail, insertFail);
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(db.client as never);
  return db;
};
const RANGE = { from: "2026-11-01", to: "2026-11-30" };
beforeEach(() => {
  vi.mocked(sendTemplatedEmail).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("số liệu", () => {
  it("mọi mentee đang tham gia, gồm người 0 recap; mentor và người đã rời thì không", async () => {
    use();
    const result = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE });
    expect(result.error).toBeNull();
    expect(result.partition.sendable.map((r) => [r.email, r.recapStats])).toEqual([
      ["n1@x.org", { count: 2, ...RANGE }],
      ["n2@x.org", { count: 0, ...RANGE }]
    ]);
    expect(result.partition.unreachable).toHaveLength(1);
    expect(result.stats).toMatchObject({ recaps: 2, zero: 1, fallbackInRange: 1, missingPosted: 1 });
  });
  it("hơn 1000 recap vẫn đọc đủ", async () => {
    const tables = seed();
    tables.mentoring_recaps = Array.from({ length: 2300 }, (_, i) => recap(10000 + i, u(1)));
    use(tables);
    const result = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE });
    expect(result.partition.sendable[0].recapStats?.count).toBe(2300);
  });
  it.each([
    [{ code: "42703", message: "column mentoring_recaps.posted_date does not exist" }, "20261130120000"],
    [{ code: "XX000", message: "boom" }, "không đọc được"]
  ])("đọc recap hỏng: báo lỗi rõ, không ra danh sách toàn số 0", async (error, words) => {
    use(seed(), { mentoring_recaps: error });
    const result = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE });
    expect(String(result.error).toLowerCase()).toContain(words);
    expect(result.partition.sendable).toEqual([]);
  });
  it("không dựng lại được nhóm này từ tên nhóm", async () => {
    use();
    expect((await listBulkRecipients({ seasonId: S12, audience: "mentee_recap_notice" })).error).toBeTruthy();
  });
});

const base = { seasonId: S12, kind: "general_announcement" as const, templateId: u(61), note: "x", actorAdminUserId: u(21) };
const person = { personId: u(1), fullName: "Người 1", email: "n1@x.org", role: "mentee" as const };

describe("mở lô", () => {
  it("chốt số liệu từng người; không ghi cột nào khác của lô", async () => {
    const db = use();
    const list = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE });
    const created = await createRecapNoticeEmailBatch({ ...base, recipients: list.partition.sendable });
    expect(created.error).toBeNull();
    expect(db.writes[0].payload).toMatchObject({ audience: "mentee_recap_notice", requested_count: 2 });
    expect(db.writes[0].payload).not.toHaveProperty("audience_month");
    expect(db.writes[1].payload.map((r: Row) => r.merge_values)).toEqual([
      { so_recap: 2, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" },
      { so_recap: 0, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" }
    ]);
  });
  it("người thiếu số liệu: không mở lô", async () => {
    const db = use();
    expect((await createRecapNoticeEmailBatch({ ...base, recipients: [person] })).batch).toBeNull();
    expect(db.writes).toEqual([]);
  });
  it("migration chưa áp: báo rõ", async () => {
    use(seed(), {}, { email_batches: { code: "23514", message: "email_batches_audience_check" } });
    const created = await createRecapNoticeEmailBatch({ ...base, recipients: [{ ...person, recapStats: { count: 1, ...RANGE } }] });
    expect(created.error).toContain("migration");
  });
  it("lô custom không đụng cột mới (chạy được khi migration chưa áp)", async () => {
    const db = use();
    await createCustomEmailBatch({ ...base, recipients: [person] });
    expect(db.writes[1].payload[0]).not.toHaveProperty("merge_values");
  });
});

describe("chạy lô", () => {
  const batch = (over: Partial<EmailBatchRow> = {}): EmailBatchRow => ({
    ...base, id: BATCH, audience: "mentee_recap_notice", audienceEventId: null, audienceCoversSeries: false, status: "running", requestedCount: 2, sentCount: 0, skippedCount: 0, failedCount: 0, createdAt: "", completedAt: null, ...over
  });
  const frozen = (over: Row = {}): Row[] =>
    [1, 2].map((n) => ({ id: u(80 + n), batch_id: BATCH, position: n, relation_table: "people", relation_id: u(n), email: `n${n}@x.org`, full_name: `Người ${n}`, role: "mentee", merge_values: { so_recap: n - 1, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" }, ...over }));
  const run = (b = batch()) => runEmailBatch({ batch: b, seasonCode: "S12", subject: "R", body: "{{ten_nguoi_nhan}}={{so_recap}} {{tu_ngay}}" });

  it("gửi số đã chốt, không đọc lại recap; Gửi tiếp bỏ người đã nhận và số không lệch", async () => {
    const tables = seed();
    tables.email_batch_recipients = frozen();
    tables.outbound_emails = [{ id: u(91), batch_id: BATCH, to_email: "n1@x.org", status: "sent" }];
    const db = use(tables);
    expect(await run()).toMatchObject({ ok: true, sent: 1, remaining: 0 });
    expect(vi.mocked(sendTemplatedEmail).mock.calls.map((c) => [c[0].toEmail, c[0].body, c[0].batchId])).toEqual([["n2@x.org", "Người 2=1 01/11/2026", BATCH]]);
    expect(db.selects.map(([t]) => t)).not.toContain("mentoring_recaps");
  });
  it("số 0 đã chốt vẫn gửi là 0", async () => {
    const tables = seed();
    tables.email_batch_recipients = frozen();
    use(tables);
    await run();
    expect(vi.mocked(sendTemplatedEmail).mock.calls[0][0].body).toBe("Người 1=0 01/11/2026");
  });
  it("số liệu chốt hỏng: không gửi lá nào", async () => {
    const tables = seed();
    tables.email_batch_recipients = frozen({ merge_values: null });
    use(tables);
    expect((await run()).error).toBeTruthy();
    expect(sendTemplatedEmail).not.toHaveBeenCalled();
  });
  it("chạm hạn mức chung: không gửi", async () => {
    const tables = seed();
    tables.email_batch_recipients = frozen();
    tables.outbound_emails = Array.from({ length: 100000 }, (_, i) => ({ id: u(200000 + i), status: "sent", created_at: new Date().toISOString() }));
    use(tables);
    expect((await run()).error).toContain("hạn mức");
    expect(sendTemplatedEmail).not.toHaveBeenCalled();
  });
  it("lô custom (VAM00057 đợt 2): ô từ file đã chốt điền vào thư ở mọi lần chạy; dòng không có thì như cũ", async () => {
    const tables = seed();
    tables.email_batch_recipients = frozen({ merge_values: null });
    tables.email_batch_recipients[1].merge_values = { tu_file: { ten_to_chuc: "Công ty ABC" } };
    use(tables);
    const result = await runEmailBatch({ batch: batch({ audience: "custom" }), seasonCode: "S12", subject: "R", body: "{{ten_nguoi_nhan}} {{ten_to_chuc|Quý đơn vị}}" });
    expect(result).toMatchObject({ sent: 2 });
    expect(vi.mocked(sendTemplatedEmail).mock.calls.map((c) => c[0].body)).toEqual(["Người 1 Quý đơn vị", "Người 2 Công ty ABC"]);
  });
  it("lô custom không nhận số liệu recap trong merge_values (chỉ dạng tu_file / ho_so của VAM00057): không gửi", async () => {
    const tables = seed();
    tables.email_batch_recipients = frozen();
    const db = use(tables);
    expect(await run(batch({ audience: "custom" }))).toMatchObject({ sent: 0 });
    expect(db.selects.find(([t]) => t === "email_batch_recipients")?.[1]).toContain("merge_values");
    expect(sendTemplatedEmail).not.toHaveBeenCalled();
  });
});
