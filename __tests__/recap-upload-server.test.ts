/**
 * VAM00042 — ghi recap tải lên: máy chủ tính lại toàn bộ, quyền theo mùa, không ghi nửa chừng,
 * bấm xác nhận hai lần không ghi trùng. Dữ liệu giả.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, fakeClient, insertsFor } from "./support/fake-postgrest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn(), getSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn(async () => ({ id: "u1", role: "super_admin", email: "btc@example.test" })) }));
vi.mock("@/lib/program-scope", () => ({
  getAdminScopeContext: vi.fn(async () => ({ scopeError: null })),
  getScopeFilter: vi.fn(async () => undefined),
  canOperateAnyScope: vi.fn(() => true),
  canOperateSeason: vi.fn(async () => true)
}));

import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { canOperateSeason } from "@/lib/program-scope";
import { addManualRecap, commitRecapUpload, previewRecapUpload } from "@/lib/admin-corrections";
import { keepDecisionValue, parseKeepDecisions } from "@/lib/recap-upload-core";

const db = createFakeDb();

const TABLE = [
  "1\tSTT\tThời gian đăng\tMã code Mentee\tHình thức mentoring\tTên Mentor\tTên Mentee\tNội dung bài đăng\tLink Facebook",
  "2\t1\t15/11/2026 20:30\tME01\tMentoring\tMentor Một\tMentee Một\tBài một\thttps://facebook.com/g/posts/1",
  "3\t2\t46331\tME01\tTraining\tNgười Khác\tMentee Một\tBài hai\thttps://facebook.com/g/posts/2",
  "4\t3\t16/11/2026\t\tMentoring\tMentor Một\tMentee Một\tBài lỗi\thttps://facebook.com/g/posts/3",
  "5\t4\t17/11/2026\tME01\tMentoring\tMentor Một\tMentee Một\tTrùng bài cũ\thttps://m.facebook.com/g/posts/999/"
].join("\n");

beforeEach(() => {
  db.reset();
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(fakeClient(db) as any);
  vi.mocked(canOperateSeason).mockResolvedValue(true);
  db.tables.seasons = [{ id: "s12", code: "S12" }];
  db.tables.matches = [{ id: "m1", season_id: "s12", mentor_person_id: "p-mentor", mentee_person_id: "p-mentee", status: "active" }];
  db.tables.people = [
    { id: "p-mentor", full_name: "Mentor Một", member_code: "MT01" },
    { id: "p-mentee", full_name: "Mentee Một", member_code: "ME01" }
  ];
  db.tables.mentee_profiles = [];
  db.tables.mentoring_recaps = [
    { id: "r-old", season_id: "s12", match_id: "m1", mentor_person_id: "p-mentor", mentee_person_id: "p-mentee", meeting_date: "2026-11-01", posted_date: null, post_content: null, recap_url: "https://www.facebook.com/g/posts/999" }
  ];
  db.tables.activity_correction_log = [];
  db.tables.admin_audit_log = [];
});

async function preview() {
  const result = await previewRecapUpload("S12", TABLE);
  if (!result.ok) throw new Error(result.message);
  return result;
}

describe("commitRecapUpload", () => {
  it("ghi đúng dòng hợp lệ, một lệnh insert, đủ cột; dòng lỗi và dòng trùng không chọn giữ thì bỏ", async () => {
    const { fingerprint, preview: p } = await preview();
    expect([p.total, p.validCount, p.invalidCount, p.duplicateCount]).toEqual([4, 3, 1, 1]);

    const result = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint, keep: [], previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(result).toMatchObject({ ok: true, inserted: 2, skipped: 1, invalid: 1 });

    const inserts = insertsFor(db, "mentoring_recaps");
    expect(inserts).toHaveLength(1);
    expect(inserts[0].rows).toEqual([
      expect.objectContaining({ season_id: "s12", match_id: "m1", mentor_person_id: "p-mentor", mentee_person_id: "p-mentee", meeting_date: "2026-11-15", meeting_month: "2026-11", posted_date: "2026-11-15", post_content: "Bài một", recap_url: "https://facebook.com/g/posts/1", recap_source: "admin_input", meeting_type: "1on1_primary", status: "submitted" }),
      expect.objectContaining({ posted_date: "2026-11-05", meeting_date: "2026-11-05", meeting_type: "group", status: "needs_review" })
    ]);
    expect(insertsFor(db, "activity_correction_log")[0].rows).toHaveLength(2);
    expect(insertsFor(db, "admin_audit_log")[0].rows[0]).toMatchObject({ action_type: "add_manual_recap" });
  });

  it("dòng trùng được chọn giữ thì ghi; bấm xác nhận lần hai không ghi thêm dòng nào", async () => {
    const { fingerprint, preview: p } = await preview();
    const keep = parseKeepDecisions(p.rows.filter((row) => row.duplicates.length).map(keepDecisionValue));
    const first = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint, keep, previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(first).toMatchObject({ ok: true, inserted: 3 });

    const second = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint, keep, previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(second).toMatchObject({ ok: true, inserted: 0 });
    expect(insertsFor(db, "mentoring_recaps")).toHaveLength(1);
  });

  it("chưa có cột posted_date/post_content: báo rõ, không ghi gì", async () => {
    db.errors["mentoring_recaps"] = { message: "column mentoring_recaps.posted_date does not exist" };
    const result = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint: "x", keep: [], previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("posted_date");
    expect(db.writes).toEqual([]);
  });

  it("không có quyền operations của mùa: không đọc dữ liệu cặp, không ghi", async () => {
    vi.mocked(canOperateSeason).mockResolvedValue(false);
    const result = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint: "x", keep: [], previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(result.ok).toBe(false);
    expect(db.requests.filter((request) => request.table === "matches")).toEqual([]);
    expect(db.writes).toEqual([]);
  });

  it("file đổi so với lúc xem trước: không ghi, trả bản xem trước mới", async () => {
    const result = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint: "khac", keep: [], previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.preview?.total).toBe(4);
    expect(db.writes).toEqual([]);
  });

  it("id suy từ mã xem trước nên hai lần chạy song song đụng khoá chính; 23505 báo đã ghi", async () => {
    const { fingerprint } = await preview();
    const input = { seasonCode: "S12", table: TABLE, fingerprint, previewToken: "00000000-0000-4000-8000-000000000001", keep: [], fileName: "recap.xlsx" };
    await Promise.all([commitRecapUpload(input), commitRecapUpload(input)]);
    const ids = insertsFor(db, "mentoring_recaps").map((write) => write.rows.map((row: any) => row.id));
    expect(ids[0][0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(ids[0]).size).toBe(2);
    for (const other of ids) expect(other).toEqual(ids[0]);
    db.tables.mentoring_recaps = [];
    db.errors["insert:mentoring_recaps"] = { code: "23505", message: "duplicate key" };
    const late = await commitRecapUpload(input);
    expect(late).toMatchObject({ ok: false, message: expect.stringContaining("đã được ghi rồi") });
  });

  it("đổi mùa sau khi xem trước: không ghi", async () => {
    const { fingerprint } = await preview();
    db.tables.seasons.push({ id: "s11", code: "S11" });
    const result = await commitRecapUpload({ seasonCode: "S11", table: TABLE, fingerprint, previewToken: "00000000-0000-4000-8000-000000000001", keep: [], fileName: "recap.xlsx" });
    expect(result.ok).toBe(false);
    expect(db.writes).toEqual([]);
  });

  it("insert lỗi: báo chưa ghi dòng nào, không ghi nhật ký", async () => {
    const { fingerprint } = await preview();
    db.errors["insert:mentoring_recaps"] = { message: "boom" };
    const result = await commitRecapUpload({ seasonCode: "S12", table: TABLE, fingerprint, keep: [], previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" });
    expect(result.ok).toBe(false);
    expect(insertsFor(db, "activity_correction_log")).toEqual([]);
  });
});

describe("VAM00067: recap đã xoá mềm không chặn bài mới", () => {
  const input = { seasonCode: "S12", table: TABLE, keep: [], previewToken: "00000000-0000-4000-8000-000000000001", fileName: "recap.xlsx" };
  const old = () => db.tables.mentoring_recaps[0] as Record<string, unknown>;
  const manual = { season_code: "S12", match_id: "m1", mentor_person_id: "p-mentor", mentee_person_id: "p-mentee", meeting_date: "2026-11-01", meeting_type: "1on1_primary", status: "submitted" };

  it("upload: bài trùng chỉ còn trong Deleted thì ghi bản mới độc lập, bài cũ giữ nguyên", async () => {
    old().status = "deleted";
    const before = { ...old() };
    const { fingerprint, preview: p } = await preview();
    expect(p.duplicateCount).toBe(0);
    expect(await commitRecapUpload({ ...input, fingerprint })).toMatchObject({ ok: true, inserted: 3, skipped: 0 });
    const rows = insertsFor(db, "mentoring_recaps")[0].rows as Array<Record<string, unknown>>;
    expect(rows.map((row) => row.id)).not.toContain("r-old");
    expect(db.tables.mentoring_recaps.find((row: any) => row.id === "r-old")).toEqual(before);
  });

  it.each(["submitted", "needs_review", "invalid", "duplicate", "excluded", null])("upload: bài đang có trạng thái %s vẫn bị tính là trùng", async (status) => {
    old().status = status;
    expect((await preview()).preview.duplicateCount).toBe(1);
  });

  it("upload: vừa có bài đã xoá vừa có bài còn sống thì chỉ báo trùng bài còn sống", async () => {
    db.tables.mentoring_recaps.push({ ...old(), id: "r-xoa", status: "deleted" });
    const { preview: p } = await preview();
    expect(p.rows.flatMap((row) => row.duplicates)).toEqual([expect.objectContaining({ kind: "db", recapId: "r-old" })]);
  });

  it("thêm từng bài: chỉ còn bài đã xoá thì ghi được", async () => {
    old().status = "deleted";
    expect(await addManualRecap(manual)).toMatchObject({ ok: true });
    expect(insertsFor(db, "mentoring_recaps")).toHaveLength(1);
  });

  it.each(["submitted", "excluded", null])("thêm từng bài: còn bài %s (kèm một bài đã xoá) thì vẫn chặn", async (status) => {
    old().status = status;
    db.tables.mentoring_recaps.unshift({ ...old(), id: "r-xoa", status: "deleted" });
    expect(await addManualRecap(manual)).toMatchObject({ ok: false, message: expect.stringContaining("đã có recap") });
    expect(insertsFor(db, "mentoring_recaps")).toEqual([]);
  });
});
