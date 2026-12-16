/**
 * Migration 20261216230000 — chạy THẬT trên PostgreSQL (PGlite). Dữ liệu giả hoàn toàn.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(path.resolve("supabase/migrations/20261216230000_nap_recap_facebook.sql"), "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SEASON = id(1);
const BOT = id(99);
const [MENTEE_A, MENTEE_B, MENTOR_A, MENTOR_B] = [id(11), id(12), id(21), id(22)];
const MATCH_A = id(31);
let db: PGlite;

function post(n: number, patch: Record<string, unknown> = {}) {
  return {
    fb_post_id: String(n),
    recap_url: `https://www.facebook.com/groups/1/posts/${n}/`,
    content_hash: `h${n}`,
    meeting_date: "2026-12-10",
    posted_date: "2026-12-11",
    date_fallback: false,
    codes: ["UEHE0001", "UEHR0001"],
    ten_mentee: "",
    ten_mentor: "",
    post_content: `noi dung ${n}`,
    ...patch
  };
}
async function nap(rows: unknown[], dry = false) {
  const res = await db.query<{ r: any }>("select nap_recap_facebook($1::jsonb, $2) as r", [JSON.stringify(rows), dry]);
  return res.rows[0].r;
}
const recaps = async () =>
  (await db.query<any>("select * from mentoring_recaps order by fb_post_id, mentee_person_id")).rows;
const asUser = (uid: string) => db.query("select set_config('test.uid', $1, false)", [uid]);
async function isolated(run: () => Promise<void>) {
  await db.exec("begin");
  try {
    await run();
  } finally {
    await db.exec("rollback");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function is_admin_role(text[]) returns boolean language sql as $$ select coalesce(current_setting('test.admin', true), '') = 'yes' $$;
    create function admin_can_access_season(text) returns boolean language sql as $$ select true $$;
    create table seasons(id uuid primary key, code text not null);
    create table people(id uuid primary key, full_name text not null, member_code text);
    create table matches(id uuid primary key, season_id uuid, mentee_person_id uuid, mentor_person_id uuid, status text, ended_at timestamptz);
    create table mentoring_recaps(
      id uuid primary key default gen_random_uuid(), season_id uuid, match_id uuid,
      mentor_person_id uuid, mentee_person_id uuid,
      meeting_date date not null, meeting_month text not null, recap_url text not null,
      recap_source text not null default 'facebook_group', issue_flag boolean not null default false,
      status text not null default 'submitted', admin_notes text,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      meeting_type text not null default '1on1_primary', captured_by text, posted_date date, post_content text);
  `);
  // Phần sau "commit" không có; chạy hai lần để chắc migration chạy lại được.
  await db.exec(SQL);
  await db.exec(SQL);
  await db.query("insert into seasons values($1, 'UEHM-S12')", [SEASON]);
  await db.query(
    `insert into people values($1,'Đặng Thử Một','UEHE0001'),($2,'Lê Thử Hai','UEHE0002'),
       ($3,'Trần Mẫu Một','UEHR0001'),($4,'Phạm Mẫu Hai','UEHR0002')`,
    [MENTEE_A, MENTEE_B, MENTOR_A, MENTOR_B]
  );
  await db.query(
    "insert into matches values($1,$2,$3,$4,'active',null),($5,$2,$6,$7,'active',null)",
    [MATCH_A, SEASON, MENTEE_A, MENTOR_A, id(32), MENTEE_B, MENTOR_B]
  );
  await db.query("insert into recap_sync_config values($1)", [BOT]);
  await asUser(BOT);
}, 60_000);
afterAll(async () => db?.close());

describe("nap_recap_facebook", () => {
  it("mã mentee + mã mentor khớp → submitted; chạy lần hai thêm 0", () =>
    isolated(async () => {
      expect((await nap([post(1)])).inserted).toBe(1);
      const [row] = await recaps();
      expect(row).toMatchObject({
        match_id: MATCH_A, mentee_person_id: MENTEE_A, mentor_person_id: MENTOR_A,
        status: "submitted", captured_by: "auto-fb-sync", recap_source: "facebook_group",
        meeting_month: "2026-12", fb_post_id: "1", issue_flag: false
      });
      expect(await nap([post(1)])).toMatchObject({ inserted: 0, skipped_existing: 1 });
      expect(await recaps()).toHaveLength(1);
    }));

  it.each([
    ["chỉ mã mentee (0,6)", { codes: ["UEHE0001"] }, "needs_review"],
    ["mã + tên mentee không dấu (0,8)", { codes: ["UEHE0001"], ten_mentee: "dang  thu mot" }, "submitted"],
    ["ngày lấy từ ngày đăng trừ 0,1 (0,7)", { date_fallback: true }, "needs_review"],
    ["không mã, tên mentee duy nhất (0,5)", { codes: [], ten_mentee: "Đặng Thử Một" }, "needs_review"]
  ])("%s → %s", (_name, patch, status) =>
    isolated(async () => {
      await nap([post(2, patch)]);
      expect((await recaps()).map((r) => r.status)).toEqual([status]);
    })
  );

  it.each([
    ["mã mentor của cặp khác", { codes: ["UEHE0001", "UEHR0002"] }, "diem_thap"],
    ["không mã, không tên", { codes: [] }, "khong_co_cap"],
    ["mã không có trong mùa", { codes: ["UEHE9999"] }, "khong_co_cap"]
  ])("%s → chờ ghép (%s), không ghi recap", (_name, patch, reason) =>
    isolated(async () => {
      expect(await nap([post(3, patch)])).toMatchObject({ pending: 1, inserted: 0 });
      expect(await recaps()).toHaveLength(0);
      expect((await db.query<any>("select reason from recap_sync_pending")).rows).toEqual([{ reason }]);
      expect((await nap([post(3, patch)])).pending).toBe(0);
    })
  );

  it("cặp dropped chỉ nhận buổi gặp trước ngày dừng", () =>
    isolated(async () => {
      await db.query("update matches set status='dropped', ended_at='2026-12-05' where id=$1", [MATCH_A]);
      expect((await nap([post(4)])).pending).toBe(1);
      expect((await nap([post(5, { meeting_date: "2026-12-01" })])).inserted).toBe(1);
    }));

  it("một bài hai mã mentee → hai dòng group cùng post_id", () =>
    isolated(async () => {
      await nap([post(6, { codes: ["UEHE0001", "UEHE0002"], date_fallback: false })]);
      const rows = await recaps();
      expect(rows.map((r) => r.mentee_person_id)).toEqual([MENTEE_A, MENTEE_B]);
      expect(new Set(rows.map((r) => r.meeting_type))).toEqual(new Set(["group"]));
    }));

  it.each([
    ["dòng cũ chưa có fb_post_id", null, "https://www.facebook.com/groups/1/posts/7/"],
    ["dòng cũ dạng permalink", null, "https://www.facebook.com/groups/1/permalink/7?x=1"],
    ["dòng đã có fb_post_id", "7", "https://example.test/khac"]
  ])("bài đã xoá mềm (%s) không quay lại", (_name, fbId, url) =>
    isolated(async () => {
      await db.query(
        "insert into mentoring_recaps(meeting_date, meeting_month, recap_url, status, fb_post_id) values('2026-11-01','2026-11',$1,'deleted',$2)",
        [url, fbId]
      );
      expect(await nap([post(7)])).toMatchObject({ skipped_deleted: 1, inserted: 0, pending: 0 });
    })
  );

  it("id chỉ là tiền tố của id khác thì không tính là trùng", () =>
    isolated(async () => {
      await db.query(
        "insert into mentoring_recaps(meeting_date, meeting_month, recap_url, status) values('2026-11-01','2026-11','https://www.facebook.com/groups/1/posts/78/','deleted')"
      );
      expect((await nap([post(7)])).inserted).toBe(1);
    }));

  it("cùng buổi đã nhập tay (±1 ngày) → duplicate, trỏ tới dòng kia", () =>
    isolated(async () => {
      await db.query(
        "insert into mentoring_recaps(id, match_id, meeting_date, meeting_month, recap_url, recap_source) values($1,$2,'2026-12-09','2026-12','x','admin_input')",
        [id(500), MATCH_A]
      );
      expect((await nap([post(8)])).duplicate).toBe(1);
      const row = (await recaps()).find((r) => r.fb_post_id === "8");
      expect(row.status).toBe("duplicate");
      expect(row.admin_notes).toContain(id(500));
    }));

  it("bài bị sửa sau khi nạp → không ghi đè, vào chờ lý do da_sua", () =>
    isolated(async () => {
      await nap([post(9)]);
      expect((await nap([post(9, { content_hash: "khac", post_content: "da sua" })])).pending).toBe(1);
      expect((await recaps())[0].post_content).toBe("noi dung 9");
    }));

  it("chạy thử trả số liệu nhưng không để lại gì, kể cả nhật ký", () =>
    isolated(async () => {
      const r = await nap([post(10), post(11, { codes: [] })], true);
      expect(r).toMatchObject({ dry_run: true, inserted: 1, pending: 1 });
      expect(r.run_id).toBeUndefined();
      for (const t of ["mentoring_recaps", "recap_sync_pending", "recap_sync_runs"]) {
        expect((await db.query<any>(`select count(*)::int n from ${t}`)).rows[0].n).toBe(0);
      }
    }));

  it("một bài hỏng thì cả lô không ghi gì", () =>
    isolated(async () => {
      await db.exec("savepoint s");
      await expect(nap([post(12), post(13, { meeting_month: "2026-01" })])).rejects.toThrow(/meeting_month/);
      await db.exec("rollback to s");
      expect(await recaps()).toHaveLength(0);
    }));

  it("quá 300 bài bị từ chối", () =>
    isolated(async () => {
      await expect(nap(Array.from({ length: 301 }, (_, i) => post(i + 1000)))).rejects.toThrow(/300/);
    }));
});

describe("quyền", () => {
  it.each(["nap_recap_facebook('[]'::jsonb)", "xuat_recap_kb()", "ghi_loi_nap_recap('loi')"])(
    "%s từ chối người không phải bot",
    (call) =>
      isolated(async () => {
        await asUser(id(98));
        await expect(db.query(`select ${call}`)).rejects.toThrow(/không có quyền/);
      })
  );

  it("anon không có quyền gọi hàm hay đọc bảng", async () => {
    const { rows } = await db.query<any>(
      `select has_function_privilege('anon','nap_recap_facebook(jsonb,boolean,text)','execute') a,
              has_table_privilege('anon','recap_sync_pending','select') b,
              has_table_privilege('authenticated','recap_sync_pending','insert') c,
              has_table_privilege('authenticated','recap_sync_config','select') d`
    );
    expect(rows[0]).toEqual({ a: false, b: false, c: false, d: false });
  });
});

describe("xuat_recap_kb", () => {
  it("chỉ trả submitted / needs_review có nội dung", () =>
    isolated(async () => {
      for (const [status, content] of [["submitted", "a"], ["needs_review", "b"], ["deleted", "c"], ["duplicate", "d"], ["invalid", "e"], ["excluded", "f"], ["submitted", " "]]) {
        await db.query(
          "insert into mentoring_recaps(season_id, meeting_date, meeting_month, recap_url, status, post_content) values($1,'2026-12-01','2026-12','x',$2,$3)",
          [SEASON, status, content]
        );
      }
      const { rows } = await db.query<any>("select xuat_recap_kb() r");
      expect(rows[0].r.rows.map((x: any) => x.content).sort()).toEqual(["a", "b"]);
    }));
});

describe("ghep_recap_cho", () => {
  const admin = () => db.exec("select set_config('test.admin', 'yes', true)");
  const pendingId = async () => (await db.query<any>("select id from recap_sync_pending")).rows[0].id as string;
  const ghep = async (p: string, code: string | null) =>
    (await db.query<any>("select ghep_recap_cho($1, $2) r", [p, code])).rows[0].r;

  it("không phải admin thì từ chối", () =>
    isolated(async () => {
      await nap([post(20, { codes: [] })]);
      await expect(ghep(await pendingId(), "UEHE0001")).rejects.toThrow(/KHONG_CO_QUYEN/);
    }));

  it("mã sai không ghi gì; mã đúng tạo dòng needs_review; bấm lại báo đã xử lý", () =>
    isolated(async () => {
      await nap([post(21, { codes: [] })]);
      await admin();
      const p = await pendingId();
      expect(await ghep(p, "UEHE9999")).toMatchObject({ ok: false, code: "KHONG_CO_CAP" });
      expect(await recaps()).toHaveLength(0);
      expect(await ghep(p, "#uehe0001")).toMatchObject({ ok: true, code: "DA_GHEP" });
      expect((await recaps())[0]).toMatchObject({ match_id: MATCH_A, status: "needs_review", admin_notes: "ghep_tay" });
      expect(await ghep(p, "UEHE0001")).toMatchObject({ ok: false, code: "DA_XU_LY" });
    }));

  it("bỏ qua thì lần nạp sau không đưa bài trở lại", () =>
    isolated(async () => {
      await nap([post(22, { codes: [] })]);
      await admin();
      expect(await ghep(await pendingId(), null)).toMatchObject({ code: "BO_QUA" });
      expect(await nap([post(22, { codes: [] })])).toMatchObject({ pending: 0, skipped_existing: 1 });
    }));
});
