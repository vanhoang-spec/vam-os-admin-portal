/**
 * Mentoring issue — cấp link tải bản thu (lib/mentoring-issue-audio.ts) trên database + kho GIẢ CÓ TRẠNG THÁI.
 *
 * Điều phải đúng (rà bảo mật độc lập PR #334, 16/12/2026):
 *   - trần link là THẬT: xin link N+1 lần liền mà không tải gì lên → lần vượt trần bị từ chối. Cấp link
 *     không tạo tệp nào, nên cách đếm tệp trong kho cũ để lọt cả N+1 link;
 *   - mỗi link cấp ra là một dòng sổ, ghi TRƯỚC khi ký; ghi hỏng → không có link (fail-closed);
 *   - dọn bản thu mồ côi: chỉ xoá tệp quá 3 giờ mà KHÔNG báo cáo nào trỏ tới; tệp đã gắn báo cáo không
 *     bao giờ bị xoá; dọn hỏng không làm hỏng việc cấp link.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  tables: { mentoring_issue_audio_links: [] as Record<string, unknown>[], mentoring_issue_reports: [] as Record<string, unknown>[] } as Record<string, Record<string, unknown>[]>,
  files: new Set<string>(),
  signed: [] as string[],
  removed: [] as string[][],
  /** Trả lỗi (hoặc ném) cho một lệnh: bảng + thao tác. */
  hong: (_table: string, _op: string): "loi" | "nem" | null => null,
  khoHong: (_op: string): "loi" | "nem" | null => null,
  seq: 0
}));

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op = "select";
  let head = false;
  let payload: Row | null = null;
  let limit = Infinity;
  let order: [string, boolean] | null = null;
  const run = () => {
    const sai = h.hong(table, op);
    if (sai === "nem") throw new Error(`nem ${table} ${op}`);
    if (sai === "loi") return { data: null, error: { message: `loi ${table} ${op}` }, count: null };
    const rows = (h.tables[table] ??= []);
    if (op === "insert") {
      const row: Row = { id: `id-${++h.seq}`, da_don_luc: null, ...payload };
      if (rows.some((r) => r.path === row.path)) return { data: null, error: { message: "duplicate path" } };
      rows.push(row);
      return { data: null, error: null };
    }
    const hit = rows.filter((r) => filters.every((f) => f(r)));
    if (op === "update") {
      for (const r of hit) Object.assign(r, payload);
      return { data: null, error: null };
    }
    if (head) return { data: null, error: null, count: hit.length };
    let out = [...hit];
    if (order) {
      const [col, asc] = order;
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
    }
    return { data: out.slice(0, limit).map((r) => ({ ...r })), error: null };
  };
  const q: Record<string, unknown> = {
    select: (_cols: string, opts?: { head?: boolean }) => ((head = Boolean(opts?.head)), q),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), q),
    lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), q),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
    order: (c: string, o?: { ascending?: boolean }) => ((order = [c, o?.ascending !== false]), q),
    limit: (n: number) => ((limit = n), q),
    insert: (row: Row) => ((op = "insert"), (payload = row), q),
    update: (p: Row) => ((op = "update"), (payload = p), q),
    then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, bad)
  };
  return q;
}

function kho() {
  const sai = (name: string) => {
    const s = h.khoHong(name);
    if (s === "nem") throw new Error(`nem kho ${name}`);
    return s === "loi" ? { data: null, error: { message: `loi kho ${name}` } } : null;
  };
  return {
    createSignedUploadUrl: async (path: string) => sai("sign") ?? (h.signed.push(path), { data: { signedUrl: `https://kho.test/up/${path}` }, error: null }),
    remove: async (paths: string[]) => sai("remove") ?? (h.removed.push(paths), paths.forEach((p) => h.files.delete(p)), { data: [], error: null }),
    // Đường đếm CŨ (đếm tệp trong kho) — chỉ còn ở đây để thử đảo mã về cách cũ thì test phải đỏ.
    list: async (thuMuc: string) => ({ data: Array.from(h.files).filter((p) => p.startsWith(`${thuMuc}/`)).map((p) => ({ name: p, created_at: new Date().toISOString() })), error: null })
  };
}

vi.mock("@/lib/supabase-server", () => ({
  getSupabaseServiceRoleClient: () => ({ from: (t: string) => query(t), storage: { from: () => kho() } })
}));

import { capLinkTaiAmThanh } from "@/lib/mentoring-issue-audio";
import { TAN_SUAT } from "@/lib/mentoring-issue-core";

const NOW = Date.UTC(2026, 11, 16, 3, 0, 0);
const IP = "0123456789abcdef";
const ipSo = (i: number) => i.toString(16).padStart(16, "0");
const truoc = (phut: number) => new Date(NOW - phut * 60_000).toISOString();
const links = () => h.tables.mentoring_issue_audio_links;

beforeEach(() => {
  h.tables.mentoring_issue_audio_links = [];
  h.tables.mentoring_issue_reports = [];
  h.files.clear();
  h.signed.length = 0;
  h.removed.length = 0;
  h.hong = () => null;
  h.khoHong = () => null;
});

describe("trần link tải bản thu — đếm trên sổ link, không đếm tệp", () => {
  it(`xin link ${TAN_SUAT.linkThuAmMoiIp + 1} lần liền mà KHÔNG tải gì → lần vượt trần bị từ chối`, async () => {
    const kq = [];
    for (let i = 0; i <= TAN_SUAT.linkThuAmMoiIp; i++) kq.push(await capLinkTaiAmThanh(IP, NOW));
    expect(kq.slice(0, TAN_SUAT.linkThuAmMoiIp).every((k) => k && k.path.startsWith(`${IP}/`))).toBe(true);
    expect(kq[TAN_SUAT.linkThuAmMoiIp]).toBeNull();
    expect(h.signed).toHaveLength(TAN_SUAT.linkThuAmMoiIp);
    expect(links()).toHaveLength(TAN_SUAT.linkThuAmMoiIp);
    expect(h.files.size).toBe(0);
    // IP khác vẫn xin được: trần theo IP không chặn cả trường.
    expect(await capLinkTaiAmThanh(ipSo(7), NOW)).not.toBeNull();
  });

  it("mỗi link là một dòng sổ đúng IP băm, đúng đường dẫn, đúng giờ cấp", async () => {
    const link = await capLinkTaiAmThanh(IP, NOW);
    expect(links()).toEqual([expect.objectContaining({ ip_bam: IP, path: link!.path, cap_luc: new Date(NOW).toISOString(), da_don_luc: null })]);
    expect(h.signed).toEqual([link!.path]);
  });

  it("dòng cũ hơn một giờ không tính vào trần", async () => {
    for (let i = 0; i < TAN_SUAT.linkThuAmMoiIp; i++) links().push({ id: `c${i}`, ip_bam: IP, path: `${IP}/cu-${i}`, cap_luc: truoc(61), da_don_luc: truoc(1) });
    expect(await capLinkTaiAmThanh(IP, NOW)).not.toBeNull();
  });

  it(`trần CHUNG: đã có ${TAN_SUAT.linkThuAmToanBo} link trong giờ từ nhiều IP → IP mới cũng bị từ chối`, async () => {
    for (let i = 0; i < TAN_SUAT.linkThuAmToanBo; i++) links().push({ id: `g${i}`, ip_bam: ipSo(1000 + i), path: `x/${i}`, cap_luc: truoc(10), da_don_luc: null });
    expect(await capLinkTaiAmThanh(ipSo(5), NOW)).toBeNull();
    expect(h.signed).toEqual([]);
  });

  it("không GHI được dòng sổ → không ký, không trả link (fail-closed)", async () => {
    h.hong = (t, op) => (t === "mentoring_issue_audio_links" && op === "insert" ? "loi" : null);
    expect(await capLinkTaiAmThanh(IP, NOW)).toBeNull();
    expect(h.signed).toEqual([]);
  });

  it("không ĐẾM được (đọc lỗi hoặc ném) → không cấp", async () => {
    h.hong = (t, op) => (t === "mentoring_issue_audio_links" && op === "select" ? "loi" : null);
    expect(await capLinkTaiAmThanh(IP, NOW)).toBeNull();
    h.hong = (t, op) => (t === "mentoring_issue_audio_links" && op === "select" ? "nem" : null);
    expect(await capLinkTaiAmThanh(IP, NOW)).toBeNull();
    expect(h.signed).toEqual([]);
    expect(links()).toEqual([]);
  });

  it("IP băm sai hình dạng → không cấp, không hỏi database", async () => {
    expect(await capLinkTaiAmThanh("../bao-loi", NOW)).toBeNull();
    expect(links()).toEqual([]);
  });
});

describe("dọn bản thu mồ côi khi cấp link", () => {
  const P = (n: number) => `${IP}/aaaaaaaa-bbbb-4ccc-8ddd-${String(n).padStart(12, "0")}`;

  function gieo() {
    // A, B: quá 3 giờ nhưng ĐÃ gắn báo cáo (mỗi cột một cái). C: quá 3 giờ, mồ côi. D: mới 1 giờ.
    // E: quá 3 giờ nhưng đã dọn từ trước.
    links().push(
      { id: "A", ip_bam: IP, path: P(1), cap_luc: truoc(300), da_don_luc: null },
      { id: "B", ip_bam: IP, path: P(2), cap_luc: truoc(290), da_don_luc: null },
      { id: "C", ip_bam: IP, path: P(3), cap_luc: truoc(200), da_don_luc: null },
      { id: "D", ip_bam: IP, path: P(4), cap_luc: truoc(60), da_don_luc: null },
      { id: "E", ip_bam: IP, path: P(5), cap_luc: truoc(400), da_don_luc: "2026-12-15T00:00:00.000Z" }
    );
    for (let i = 1; i <= 5; i++) h.files.add(P(i));
    h.tables.mentoring_issue_reports.push(
      { id: "r1", noi_dung_khac_am_thanh: P(1), de_xuat_am_thanh: null },
      { id: "r2", noi_dung_khac_am_thanh: null, de_xuat_am_thanh: P(2) }
    );
  }
  const dong = (id: string) => links().find((r) => r.id === id)!;

  it("KHÔNG xoá bản thu đã gắn với báo cáo (cả hai cột); chỉ xoá tệp mồ côi quá 3 giờ; đánh dấu đã xét", async () => {
    gieo();
    expect(await capLinkTaiAmThanh(IP, NOW)).not.toBeNull();
    expect(h.removed).toEqual([[P(3)]]);
    expect(Array.from(h.files).sort()).toEqual([P(1), P(2), P(4), P(5)]);
    const daDon = new Date(NOW).toISOString();
    expect(["A", "B", "C"].map((id) => dong(id).da_don_luc)).toEqual([daDon, daDon, daDon]);
    expect(dong("D").da_don_luc).toBeNull();
    expect(dong("E").da_don_luc).toBe("2026-12-15T00:00:00.000Z");
    // Không xoá dòng sổ nào: sổ vẫn đếm trần.
    expect(links()).toHaveLength(6);
  });

  it("đọc báo cáo lỗi → không xoá gì, không đánh dấu (lần sau xét lại); link vẫn cấp", async () => {
    gieo();
    h.hong = (t) => (t === "mentoring_issue_reports" ? "loi" : null);
    expect(await capLinkTaiAmThanh(IP, NOW)).not.toBeNull();
    expect(h.removed).toEqual([]);
    expect(["A", "B", "C"].map((id) => dong(id).da_don_luc)).toEqual([null, null, null]);
  });

  it("lỗi khi dọn (kho ném lỗi lúc xoá, hoặc đánh dấu hỏng) KHÔNG làm hỏng việc cấp link", async () => {
    gieo();
    h.khoHong = (op) => (op === "remove" ? "nem" : null);
    const link = await capLinkTaiAmThanh(IP, NOW);
    expect(link).toMatchObject({ path: expect.stringMatching(new RegExp(`^${IP}/`)), signedUrl: expect.stringContaining("https://kho.test/up/") });
    expect(dong("C").da_don_luc).toBeNull();

    h.khoHong = () => null;
    h.hong = (t, op) => (t === "mentoring_issue_audio_links" && op === "update" ? "nem" : null);
    expect(await capLinkTaiAmThanh(IP, NOW)).not.toBeNull();
  });

  it("xoá trong kho báo lỗi → không đánh dấu, để lần sau xoá lại", async () => {
    gieo();
    h.khoHong = (op) => (op === "remove" ? "loi" : null);
    expect(await capLinkTaiAmThanh(IP, NOW)).not.toBeNull();
    expect(dong("C").da_don_luc).toBeNull();
    expect(h.files.has(P(3))).toBe(true);
  });

  it("mỗi lần chỉ dọn tối đa 25 dòng, cũ nhất trước", async () => {
    for (let i = 0; i < 30; i++) links().push({ id: `o${i}`, ip_bam: ipSo(9), path: P(100 + i), cap_luc: truoc(1000 - i), da_don_luc: null });
    expect(await capLinkTaiAmThanh(IP, NOW)).not.toBeNull();
    expect(h.removed[0]).toHaveLength(25);
    expect(h.removed[0][0]).toBe(P(100));
    expect(links().filter((r) => String(r.id).startsWith("o") && r.da_don_luc === null).map((r) => r.id)).toEqual(["o25", "o26", "o27", "o28", "o29"]);
  });
});
