/** VAM00066: lib/drop-cases.ts với database giả GHI LẠI mọi lệnh ghi. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ admin: null as any, duocMua: true, db: null as any }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: async () => st.admin }));
vi.mock("@/lib/program-scope", () => ({ getAdminScopeContext: async () => ({}), canOperateSeason: async () => st.duocMua }));
vi.mock("@/lib/public-url", () => ({ getPublicOrigin: async () => "https://os.example.test" }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: () => st.db.client }));
vi.mock("@/lib/email", () => ({ sendDropCaseAssigned: vi.fn(async () => ({ ok: true, skipped: false })) }));

import { capNhatDropCase, docCaseTheoCap, doiViecDropCase, dongDropCase, taoDropCase, viecDropCaseCuaToi } from "@/lib/drop-cases";
import { sendDropCaseAssigned } from "@/lib/email";

type Row = Record<string, any>;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [HA, VY, KHOA, MATCH, MATCH_SONG, MENTOR, MENTEE, SEASON, CASE] = [1, 2, 3, 11, 12, 21, 22, 31, 41].map(u);

function giaDb(tables: Record<string, Row[]>) {
  const writes: Array<{ table: string; op: string; payload: any }> = [];
  const client = {
    from(table: string) {
      let rows = tables[table] ?? [];
      let op = "read";
      let payload: any;
      let one = false;
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        single: () => ((one = true), q),
        maybeSingle: () => ((one = true), q),
        insert: (p: any) => ((op = "insert"), (payload = p), q),
        update: (p: any) => ((op = "update"), (payload = p), q),
        then: (ok: any, ko: any) => {
          const run = () => {
            if (op === "insert") {
              const list = (Array.isArray(payload) ? payload : [payload]) as Row[];
              if (table === "drop_cases" && list.some((p) => (tables[table] ?? []).some((r) => r.match_id === p.match_id))) return { data: null, error: { code: "23505" } };
              writes.push({ table, op, payload });
              const moi = list.map((p) => ({ id: CASE, trang_thai: "chua_lien_he", viec: "can_lam", tao_luc: "2027-01-02T00:00:00Z", cap_nhat_luc: "2027-01-02T00:00:00Z", ...p }));
              tables[table] = [...(tables[table] ?? []), ...moi];
              return { data: one ? moi[0] : moi, error: null };
            }
            if (op === "update") {
              if (rows.length) writes.push({ table, op, payload });
              rows.forEach((r) => Object.assign(r, payload));
            }
            return { data: one ? rows[0] ?? null : rows, error: null };
          };
          return Promise.resolve(run()).then(ok, ko);
        }
      };
      return q;
    }
  };
  return { client, writes, tables };
}

const caseMo = (them: Row = {}): Row => ({
  id: CASE, match_id: MATCH, season_id: SEASON, ben_drop: "mentee", trang_thai: "chua_lien_he", phu_trach: VY, han: null, viec: "can_lam",
  ket_qua: null, ket_qua_khac: null, tao_luc: "2027-01-01T00:00:00Z", dong_luc: null, cap_nhat_luc: "2027-01-01T00:00:00Z", ...them
});
function dung(cases: Row[] = [], notes: Row[] = []) {
  st.db = giaDb({
    drop_cases: cases,
    crm_notes: notes,
    matches: [
      { id: MATCH, season_id: SEASON, status: "dropped", mentor_person_id: MENTOR, mentee_person_id: MENTEE },
      { id: MATCH_SONG, season_id: SEASON, status: "active", mentor_person_id: MENTOR, mentee_person_id: MENTEE }
    ],
    people: [{ id: MENTOR, full_name: "An" }, { id: MENTEE, full_name: "Bình" }],
    seasons: [{ id: SEASON, program_id: u(51) }],
    admin_users: [
      { id: HA, email: "ha@example.test", full_name: "Hà", status: "active", role: "core_team" },
      { id: VY, email: "vy@example.test", full_name: "Vy", status: "active", role: "support_team" },
      { id: KHOA, email: "khoa@example.test", full_name: "Khoa", status: "active", role: "reviewer" }
    ]
  });
  return st.db as ReturnType<typeof giaDb>;
}
const ghi = (table: string) => (st.db.writes as Array<{ table: string; payload: any }>).filter((w) => w.table === table);
const tao = (them: Row = {}) => taoDropCase({ matchId: MATCH, benDrop: "mentee", lyDo: "Bận học", phuTrach: VY, han: "2027-01-10", ...them });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  st.admin = { id: HA, status: "active", role: "core_team" };
  st.duocMua = true;
  dung();
});

describe("tạo case", () => {
  it("ghi một case, lý do vào CRM của đúng người drop, một thư cho người phụ trách; không chạm matches", async () => {
    expect((await tao()).ok).toBe(true);
    expect(ghi("drop_cases").map((w) => w.payload)).toEqual([{ match_id: MATCH, season_id: SEASON, ben_drop: "mentee", phu_trach: VY, han: "2027-01-10", tao_boi: HA }]);
    expect(ghi("crm_notes")[0].payload).toEqual([expect.objectContaining({ person_id: MENTEE, match_id: MATCH, content: expect.stringContaining("Bận học") })]);
    expect(sendDropCaseAssigned).toHaveBeenCalledTimes(1);
    expect(sendDropCaseAssigned).toHaveBeenCalledWith(expect.objectContaining({ toEmail: "vy@example.test", matchId: MATCH, mentorName: "An", menteeName: "Bình" }));
    expect(ghi("matches")).toEqual([]);
  });

  it("chưa giao ai thì không gửi thư; cả hai drop thì CRM của cả hai có ghi chú", async () => {
    await tao({ phuTrach: "", benDrop: "ca_hai" });
    expect(sendDropCaseAssigned).not.toHaveBeenCalled();
    expect(ghi("crm_notes")[0].payload.map((p: Row) => p.person_id)).toEqual([MENTOR, MENTEE]);
  });

  it("cặp đã có case thì từ chối, không thêm ghi chú hay thư", async () => {
    dung([caseMo()]);
    expect(await tao()).toMatchObject({ ok: false, message: expect.stringContaining("đã có Drop Case") });
    expect(st.db.writes).toEqual([]);
    expect(sendDropCaseAssigned).not.toHaveBeenCalled();
  });

  it.each([
    ["cặp còn đồng hành", { matchId: MATCH_SONG }],
    ["người phụ trách là reviewer", { phuTrach: KHOA }],
    ["thiếu người drop", { benDrop: "" }],
    ["thiếu lý do", { lyDo: " " }],
    ["ngày không có thật", { han: "2027-02-31" }]
  ])("%s: không ghi gì", async (_ten, them) => {
    expect((await tao(them)).ok).toBe(false);
    expect(st.db.writes).toEqual([]);
  });
});

describe("quyền", () => {
  it("support team làm được như core team", async () => {
    st.admin = { id: VY, status: "active", role: "support_team" };
    expect((await tao()).ok).toBe(true);
    expect((await dongDropCase({ caseId: CASE, ketQua: "qua_ban", ketQuaKhac: "" })).ok).toBe(true);
  });

  it.each([
    ["reviewer", { role: "reviewer" }, true],
    ["viewer", { role: "viewer" }, true],
    ["tài khoản đã khoá", { status: "inactive" }, true],
    ["không vận hành mùa này", {}, false]
  ])("%s: không tạo, sửa, đóng, đổi việc được", async (_ten, admin, mua) => {
    dung([caseMo({ phu_trach: HA })]);
    st.admin = { ...st.admin, ...admin };
    st.duocMua = mua;
    const kq = [
      await tao(),
      await capNhatDropCase({ caseId: CASE, trangThai: "dang_xu_ly", benDrop: "mentee", phuTrach: HA, han: "" }),
      await dongDropCase({ caseId: CASE, ketQua: "qua_ban", ketQuaKhac: "" }),
      await doiViecDropCase({ caseId: CASE, viec: "dang_lam" })
    ];
    expect(kq.map((k) => k.ok)).toEqual([false, false, false, false]);
    expect(st.db.writes).toEqual([]);
  });
});

describe("cập nhật", () => {
  const luu = (them: Row = {}) => capNhatDropCase({ caseId: CASE, trangThai: "dang_xu_ly", benDrop: "mentee", phuTrach: VY, han: "", ...them });

  it("đổi trạng thái case KHÔNG đổi trạng thái công việc và không gửi lại thư", async () => {
    dung([caseMo({ viec: "dang_lam" })]);
    expect((await luu()).ok).toBe(true);
    expect(ghi("drop_cases")[0].payload).not.toHaveProperty("viec");
    expect(sendDropCaseAssigned).not.toHaveBeenCalled();
  });

  it("đổi người phụ trách: việc về Cần làm, người mới nhận một thư", async () => {
    dung([caseMo({ viec: "dang_lam" })]);
    await luu({ phuTrach: HA });
    expect(ghi("drop_cases")[0].payload).toMatchObject({ phu_trach: HA, viec: "can_lam" });
    expect(sendDropCaseAssigned).toHaveBeenCalledWith(expect.objectContaining({ toEmail: "ha@example.test" }));
  });

  it("không đóng case bằng đường cập nhật; mở lại thì xoá kết quả", async () => {
    dung([caseMo()]);
    expect((await luu({ trangThai: "da_dong" })).ok).toBe(false);
    expect(st.db.writes).toEqual([]);
    dung([caseMo({ trang_thai: "da_dong", viec: "hoan_tat", ket_qua: "qua_ban", dong_luc: "2027-01-01T00:00:00Z" })]);
    await luu();
    expect(ghi("drop_cases")[0].payload).toMatchObject({ trang_thai: "dang_xu_ly", viec: "can_lam", ket_qua: null, dong_luc: null });
  });
});

describe("đóng case", () => {
  it("việc hoàn tất trong cùng lệnh ghi, kết quả vào CRM", async () => {
    dung([caseMo()]);
    expect((await dongDropCase({ caseId: CASE, ketQua: "noi_dung_khac", ketQuaKhac: " Đi du học " })).ok).toBe(true);
    expect(ghi("drop_cases").map((w) => w.payload)).toEqual([
      expect.objectContaining({ trang_thai: "da_dong", viec: "hoan_tat", ket_qua: "noi_dung_khac", ket_qua_khac: "Đi du học", dong_boi: HA })
    ]);
    expect(ghi("crm_notes")[0].payload[0]).toMatchObject({ note_type: "resolution", content: expect.stringContaining("Đi du học") });
    expect(ghi("matches")).toEqual([]);
  });

  it.each([["", ""], ["ma_la", ""], ["noi_dung_khac", "  "]])("kết quả %j / %j: không đóng", async (ketQua, ketQuaKhac) => {
    dung([caseMo()]);
    expect((await dongDropCase({ caseId: CASE, ketQua, ketQuaKhac })).ok).toBe(false);
    expect(st.db.writes).toEqual([]);
  });
});

describe("công việc", () => {
  it("chỉ người phụ trách đổi việc của mình, và không tự đánh dấu hoàn tất", async () => {
    dung([caseMo()]);
    expect((await doiViecDropCase({ caseId: CASE, viec: "dang_lam" })).ok).toBe(false);
    st.admin = { id: VY, status: "active", role: "support_team" };
    expect((await doiViecDropCase({ caseId: CASE, viec: "hoan_tat" })).ok).toBe(false);
    expect(st.db.writes).toEqual([]);
    expect((await doiViecDropCase({ caseId: CASE, viec: "dang_lam" })).ok).toBe(true);
    expect(ghi("drop_cases")[0].payload).toEqual({ viec: "dang_lam", cap_nhat_luc: expect.any(String) });
  });

  it("Công việc của tôi chỉ có case giao cho chính mình", async () => {
    dung([caseMo()]);
    expect((await viecDropCaseCuaToi()).rows).toEqual([]);
    st.admin = { id: VY, status: "active", role: "support_team" };
    expect((await viecDropCaseCuaToi()).rows).toMatchObject([{ id: CASE, mentor: "An", mentee: "Bình" }]);
  });
});

it("tóm tắt ở danh sách cặp không mang ghi chú riêng tư", async () => {
  const note = (id: string, visibility: string, created_at: string) => ({ id, match_id: MATCH, visibility, note_type: "contact_outbound", content: id, created_at });
  dung([caseMo()], [note("chung", "team", "2027-01-01T01:00:00Z"), note("rieng", "private", "2027-01-02T01:00:00Z")]);
  const { cases, notes } = await docCaseTheoCap([MATCH]);
  expect(cases.get(MATCH)?.lienHeGanNhat?.noiDung).toBe("chung");
  expect(notes.map((n) => n.id)).toEqual(["chung"]);
});
