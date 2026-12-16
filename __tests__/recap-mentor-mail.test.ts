/**
 * VAM00056 — thư tổng hợp recap cho mentor: gom mentee theo mentor, lọc tình trạng recap, bỏ trùng,
 * khối HTML, chốt / đọc lại bảng trong lô (lib/bulk-mail thật, giả database + hàm gửi thư).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendTemplatedEmail: vi.fn(async () => ({ ok: true, skipped: false })) }));

import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { sendTemplatedEmail } from "@/lib/email";
import { createRecapNoticeEmailBatch, listRecapNoticeRecipients, runEmailBatch, type EmailBatchRow } from "@/lib/bulk-mail";
import {
  collectRecapsInRange,
  dropCrossDuplicates,
  filterByRecapStatus,
  formatMentorRecapText,
  groupMenteesByMentor,
  mentorRecapTemplateProblem,
  parseRecapNoticeChoice,
  readMentorRecapMergeValues,
  recapNoticeSignature,
  recapNoticeTemplateProblem,
  safeRecapUrl,
  templateUsesRecapStats,
  toMentorRecapMergeValues
} from "@/lib/bulk-mail-recap-notice-core";
import { renderTemplateHtml } from "@/lib/email-templates-core";

type Row = Record<string, unknown>;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S12 = u(12);
const BATCH = u(71);
const RANGE = { from: "2026-12-01", to: "2026-12-15" };

describe("gom mentee theo mentor", () => {
  const recaps = new Map([
    ["e1", [{ date: "2026-12-05", url: "https://fb.com/1" }, { date: "2026-12-10", url: "https://fb.com/2" }]],
    ["e2", [{ date: "2026-12-08", url: null }]],
    ["e9", [{ date: "2026-12-09", url: "https://fb.com/9" }]]
  ]);
  const names = new Map([["e1", "Bình"], ["e2", "An"], ["e3", "Chi"], ["e9", "Người khác"]]);
  const grouped = groupMenteesByMentor({
    matches: [
      { mentorPersonId: "m1", menteePersonId: "e1", status: "active" },
      { mentorPersonId: "m1", menteePersonId: "e2", status: "active" },
      { mentorPersonId: "m1", menteePersonId: "e3", status: "active" },
      { mentorPersonId: "m1", menteePersonId: "e1", status: "active" },
      // Cặp đã dừng: mentee e9 không còn liên kết với m1, m1 không được thấy recap của e9.
      { mentorPersonId: "m1", menteePersonId: "e9", status: "dropped" },
      { mentorPersonId: "m2", menteePersonId: "e9", status: "active" },
      { mentorPersonId: null, menteePersonId: "e2", status: "active" }
    ],
    menteeNames: names,
    recapsByMentee: recaps
  });

  it("mỗi mentor chỉ có mentee của cặp đang hoạt động của mình, không trùng, sắp theo tên, gồm cả người 0 recap", () => {
    expect(Array.from(grouped.keys()).sort()).toEqual(["m1", "m2"]);
    expect(grouped.get("m1")!.map((e) => [e.name, e.recaps.length])).toEqual([["An", 1], ["Bình", 2], ["Chi", 0]]);
    expect(grouped.get("m2")!.map((e) => e.name)).toEqual(["Người khác"]);
    expect(JSON.stringify(grouped.get("m1"))).not.toContain("fb.com/9");
  });

  it("khối chữ đúng mẫu của phiếu: tên – số Recap, mỗi bài một dòng ngày + link", () => {
    expect(formatMentorRecapText(grouped.get("m1")!)).toBe(
      [
        "An – 1 Recap",
        "Ngày 08/12/2026: (chưa có link bài)",
        "",
        "Bình – 2 Recap",
        "Ngày 05/12/2026: https://fb.com/1",
        "Ngày 10/12/2026: https://fb.com/2",
        "",
        "Chi – 0 Recap"
      ].join(String.fromCharCode(10))
    );
  });
});

describe("đếm recap trong khoảng", () => {
  const row = (over: Row = {}) => ({
    menteePersonId: "e1", meetingDate: "2026-12-01", status: "submitted", capturedBy: null, createdAt: "2026-12-02T00:00:00Z", postedDate: "2026-12-05", url: "https://fb.com/a", ...over
  });
  it("recap đã xoá mềm, bị từ chối, ngoài khoảng không tính; link lạ thành null; sắp theo ngày", () => {
    const got = collectRecapsInRange(
      [
        row({ postedDate: "2026-12-10", url: "https://fb.com/b" }),
        row(),
        row({ status: "deleted" }),
        row({ status: "rejected" }),
        row({ postedDate: "2026-12-16" }),
        row({ postedDate: "2026-12-06", url: "javascript:alert(1)" })
      ],
      RANGE
    );
    expect(got.byMentee.get("e1")).toEqual([
      { date: "2026-12-05", url: "https://fb.com/a" },
      { date: "2026-12-06", url: null },
      { date: "2026-12-10", url: "https://fb.com/b" }
    ]);
  });
  it.each([["https://www.facebook.com/x?a=1&b=2", true], ["http://a.vn", true], ["ftp://a.vn", false], ["https://a.vn x", false], ["", false], [null, false]])(
    "link %s hợp lệ: %s",
    (raw, ok) => expect(safeRecapUrl(raw) !== null).toBe(ok)
  );
});

describe("lọc tình trạng recap và đối tượng", () => {
  const rows = [
    { email: "a@x.org", fullName: "A", recapStats: { count: 2, ...RANGE } },
    { email: "b@x.org", fullName: "B", recapStats: { count: 0, ...RANGE } }
  ];
  it("đã có / chưa có / tất cả", () => {
    expect(filterByRecapStatus(rows, "has").map((r) => r.fullName)).toEqual(["A"]);
    expect(filterByRecapStatus(rows, "none").map((r) => r.fullName)).toEqual(["B"]);
    expect(filterByRecapStatus(rows, "all")).toHaveLength(2);
  });
  it("lựa chọn lạ bị từ chối; trống là lượt cũ (mentee, tất cả)", () => {
    expect(parseRecapNoticeChoice("", "")).toEqual({ ok: true, target: "mentee", filter: "all" });
    expect(parseRecapNoticeChoice("both", "none")).toEqual({ ok: true, target: "both", filter: "none" });
    expect(parseRecapNoticeChoice("staff", "all").ok).toBe(false);
    expect(parseRecapNoticeChoice("mentor", "some").ok).toBe(false);
  });
  it("chữ ký lượt chỉ-mentee-tất-cả giữ dạng cũ; đổi đối tượng / bộ lọc / mẫu mentor là chữ ký khác", () => {
    const base = { templateId: "t1", mentorTemplateId: "t2", from: "01/12/2026", to: "15/12/2026" };
    expect(recapNoticeSignature({ ...base, target: "mentee", filter: "all" })).toBe("t1|01/12/2026|15/12/2026");
    const both = recapNoticeSignature({ ...base, target: "both", filter: "all" });
    expect(new Set([both, recapNoticeSignature({ ...base, target: "both", filter: "has" }), recapNoticeSignature({ ...base, mentorTemplateId: "t3", target: "both", filter: "all" })]).size).toBe(3);
  });
});

describe("chống gửi trùng khi chọn cả hai", () => {
  it("địa chỉ đã nhận thư mentee không nhận thêm thư mentor; mentor trùng địa chỉ chỉ một lá", () => {
    const mentees = [{ email: "x@x.org", fullName: "X" }];
    const mentors = [{ email: "x@x.org", fullName: "X" }, { email: "m@x.org", fullName: "M" }, { email: "m@x.org", fullName: "M2" }];
    expect(dropCrossDuplicates(mentees, mentors)).toEqual({ mentors: [{ email: "m@x.org", fullName: "M" }], dropped: ["X", "M2"] });
  });
});

describe("mẫu thư", () => {
  const t = (body: string) => ({ subject: "S", body, bodyHtml: null });
  it("mẫu mentor phải có tên và khối tổng hợp; mẫu mentee không được dùng khối tổng hợp", () => {
    expect(mentorRecapTemplateProblem(t("Chào {{ten_nguoi_nhan}} {{tong_hop_recap}}"))).toBeNull();
    expect(mentorRecapTemplateProblem(t("Chào {{ten_nguoi_nhan}} {{so_recap}}"))).toContain("tong_hop_recap");
    expect(recapNoticeTemplateProblem(t("Chào {{ten_nguoi_nhan}} {{so_recap}} {{tong_hop_recap}}"))).toContain("tong_hop_recap");
    expect(templateUsesRecapStats(t("{{tong_hop_recap}}"))).toBe(true);
  });
  it("khối HTML: escape trước, rồi link + xuống dòng; tên lạ vẫn là chữ", () => {
    const value = ["<b>An</b> – 1 Recap", "Ngày 05/12/2026: https://fb.com/p?a=1&b=2"].join(String.fromCharCode(10));
    const out = renderTemplateHtml({ kind: "general_announcement", html: "<p>{{tong_hop_recap}}</p>", values: { tong_hop_recap: value } });
    expect(out.ok && out.html).toBe(
      '<p>&lt;b&gt;An&lt;/b&gt; – 1 Recap<br />Ngày 05/12/2026: <a href="https://fb.com/p?a=1&amp;b=2" style="color:#16834c">https://fb.com/p?a=1&amp;b=2</a></p>'
    );
    // Ô thường không đổi cách điền.
    const plain = renderTemplateHtml({ kind: "general_announcement", html: "{{ten_nguoi_nhan}}", values: { ten_nguoi_nhan: "https://a.vn" } });
    expect(plain.ok && plain.html).toBe("https://a.vn");
  });
  it("bảng chốt đọc lại được; tổng lệch hay bảng hỏng thì null", () => {
    const entries = [{ name: "An", recaps: [{ date: "2026-12-05", url: "https://fb.com/1" }] }, { name: "Chi", recaps: [] }];
    const raw = JSON.parse(JSON.stringify(toMentorRecapMergeValues({ count: 1, ...RANGE }, entries)));
    expect(readMentorRecapMergeValues(raw)).toEqual(entries);
    expect(readMentorRecapMergeValues({ ...raw, so_recap: 2 })).toBeNull();
    expect(readMentorRecapMergeValues({ ...raw, tong_hop_recap: [] })).toBeNull();
    expect(readMentorRecapMergeValues({ ...raw, tong_hop_recap: [{ ten: "An", bai: [{ ngay: "05/12", link: null }] }] })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// lib/bulk-mail thật trên database giả
// ─────────────────────────────────────────────────────────────────────────────

function fakeDb(tables: Record<string, Row[]>) {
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
          if (mode === "insert") return Promise.resolve({ data: single ? inserted[0] : inserted, error: null }).then(ok, no);
          if (mode === "update") return Promise.resolve({ data: null, error: null }).then(ok, no);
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
  id: u(n), season_id: S12, mentee_person_id: mentee, meeting_date: "2026-12-01", status: "submitted", captured_by: null,
  created_at: "2026-12-02T00:00:00Z", posted_date: "2026-12-05", recap_url: `https://fb.com/${n}`, ...over
});
// Mentee 1, 2 của mentor 4; mentee 3 của mentor 6 (mùa khác không tính); mentor 7 có cặp đã dừng.
const seed = (): Record<string, Row[]> => ({
  person_season_memberships: [
    ...[1, 2, 3].map((n) => ({ person_id: u(n), season_id: S12, role: "mentee", status: "active" })),
    ...[4, 6, 7].map((n) => ({ person_id: u(n), season_id: S12, role: "mentor", status: "active" }))
  ],
  people: [1, 2, 3, 4, 6, 7].map((n) => ({ id: u(n), full_name: `Người ${n}`, email_primary: `n${n}@x.org` })),
  matches: [
    { id: u(31), season_id: S12, mentor_person_id: u(4), mentee_person_id: u(1), status: "active" },
    { id: u(32), season_id: S12, mentor_person_id: u(4), mentee_person_id: u(2), status: "active" },
    { id: u(33), season_id: S12, mentor_person_id: u(6), mentee_person_id: u(3), status: "active" },
    { id: u(34), season_id: S12, mentor_person_id: u(7), mentee_person_id: u(1), status: "dropped" },
    { id: u(35), season_id: u(11), mentor_person_id: u(6), mentee_person_id: u(1), status: "active" }
  ],
  mentoring_recaps: [
    recap(41, u(1)),
    recap(42, u(1), { posted_date: "2026-12-10" }),
    recap(43, u(1), { status: "deleted" }),
    recap(44, u(3), { posted_date: "2026-11-20" })
  ],
  mentor_profiles: [], mentee_profiles: [], outbound_emails: [], email_batches: [], email_batch_recipients: [], email_batch_attachments: []
});
const use = (tables = seed()) => {
  const db = fakeDb(tables);
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(db.client as never);
  return db;
};
beforeEach(() => {
  vi.mocked(sendTemplatedEmail).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("danh sách mentor từ database", () => {
  it("chỉ mentor có cặp đang hoạt động trong mùa; bảng chỉ gồm mentee của mình; recap xoá mềm không tính", async () => {
    use();
    const result = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE, withMentors: true });
    expect(result.error).toBeNull();
    const mentors = result.mentors!.sendable;
    expect(mentors.map((r) => [r.email, r.role, r.recapStats?.count])).toEqual([
      ["n4@x.org", "mentor", 2],
      ["n6@x.org", "mentor", 0]
    ]);
    expect(mentors[0].mentorRecap).toEqual([
      { name: "Người 1", recaps: [{ date: "2026-12-05", url: "https://fb.com/41" }, { date: "2026-12-10", url: "https://fb.com/42" }] },
      { name: "Người 2", recaps: [] }
    ]);
    expect(mentors[1].mentorRecap).toEqual([{ name: "Người 3", recaps: [] }]);
    // Thư mentee vẫn y như cũ, cùng con số với bảng của mentor.
    expect(result.partition.sendable.map((r) => [r.email, r.recapStats?.count])).toEqual([["n1@x.org", 2], ["n2@x.org", 0], ["n3@x.org", 0]]);
  });
  it("không xin mentor thì không đọc cặp, không đọc link (lượt cũ giữ nguyên)", async () => {
    const db = use();
    const result = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE });
    expect(result.mentors).toBeUndefined();
    expect(db.selects.map(([t]) => t)).not.toContain("matches");
    expect(db.selects.find(([t]) => t === "mentoring_recaps")?.[1]).not.toContain("recap_url");
  });
});

describe("chốt và gửi lô mentor", () => {
  const base = { seasonId: S12, kind: "general_announcement" as const, templateId: u(62), note: "x", actorAdminUserId: u(21) };
  const batch = (): EmailBatchRow => ({
    ...base, id: BATCH, audience: "mentee_recap_notice", audienceEventId: null, audienceCoversSeries: false, status: "running", requestedCount: 1, sentCount: 0, skippedCount: 0, failedCount: 0, createdAt: "", completedAt: null
  });

  it("chốt bảng vào merge_values, rồi Gửi tiếp đọc đúng bảng đã chốt, không đọc lại recap", async () => {
    const db = use();
    const list = await listRecapNoticeRecipients({ seasonId: S12, range: RANGE, withMentors: true });
    await createRecapNoticeEmailBatch({ ...base, recipients: [list.mentors!.sendable[0]] });
    const frozen = db.writes[1].payload[0];
    expect(frozen).toMatchObject({ role: "mentor", relation_id: u(4), merge_values: { so_recap: 2, tu_ngay: RANGE.from, den_ngay: RANGE.to } });
    expect(frozen.merge_values.tong_hop_recap).toHaveLength(2);

    const tables = seed();
    tables.email_batch_recipients = [{ id: u(81), batch_id: BATCH, position: 0, relation_table: "people", relation_id: u(4), email: "n4@x.org", full_name: "Người 4", role: "mentor", merge_values: JSON.parse(JSON.stringify(frozen.merge_values)) }];
    tables.mentoring_recaps = [];
    const sendDb = use(tables);
    const run = await runEmailBatch({ batch: batch(), seasonCode: "S12", subject: "Recap", body: "Chào {{ten_nguoi_nhan}}" + String.fromCharCode(10) + "{{tong_hop_recap}}" });
    expect(run).toMatchObject({ ok: true, sent: 1 });
    const body = vi.mocked(sendTemplatedEmail).mock.calls[0][0].body;
    expect(body).toContain("Người 1 – 2 Recap");
    expect(body).toContain("Ngày 10/12/2026: https://fb.com/42");
    expect(body).toContain("Người 2 – 0 Recap");
    expect(sendDb.selects.map(([t]) => t)).not.toContain("mentoring_recaps");
  });

  it("dòng mentor mất bảng tổng hợp: không gửi lá nào", async () => {
    const tables = seed();
    tables.email_batch_recipients = [{ id: u(81), batch_id: BATCH, position: 0, relation_table: "people", relation_id: u(4), email: "n4@x.org", full_name: "Người 4", role: "mentor", merge_values: { so_recap: 2, tu_ngay: RANGE.from, den_ngay: RANGE.to } }];
    use(tables);
    expect((await runEmailBatch({ batch: batch(), seasonCode: "S12", subject: "R", body: "{{ten_nguoi_nhan}} {{tong_hop_recap}}" })).error).toBeTruthy();
    expect(sendTemplatedEmail).not.toHaveBeenCalled();
  });
});
