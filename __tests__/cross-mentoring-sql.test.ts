/**
 * Migration 20261222090000_cross_mentoring.sql, chạy THẬT trên PostgreSQL (PGlite), gọi bằng role service_role
 * như PostgREST. Các bảng có sẵn dựng tối thiểu; vam084_operator_for_season chép nguyên từ production (22/12/2026).
 *
 * PGlite chỉ có một kết nối nên không dựng được hai người bấm cùng lúc: phần đó kiểm bằng khoá chung có trong
 * mọi hàm ghi, và bằng unique index khi ghi thẳng vào bảng.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { CROSS_DEFAULT_FIELDS, crossFinalizeProblems, crossGroupCode, crossMonthKey, crossQuota, crossQuotaFullMessage, parseCrossRpcError } from "@/lib/cross-mentoring-core";

const read = (name: string) => readFileSync(path.resolve("supabase/migrations", name), "utf8");
const SQL = read("20261222090000_cross_mentoring.sql");
const SANDBOX_SQL = read("20261218090000_sandbox_guard.sql");

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S11 = uuid(11);
const S12 = uuid(12);
const ADMIN = uuid(101);
const CORE = uuid(102);
const SUPPORT = uuid(103);
const CORE_S11_ONLY = uuid(104);
const INACTIVE = uuid(105);

type Group = {
  id: string; code: string; status: string; field: string | null; mentor_registration_id: string | null;
  counted_month: string | null; over_limit_reason: string | null; members: { registration_id: string }[]; primary_mentor_conflicts: string[];
};

let db: PGlite;
let seq = 1000;

async function call<T = Group>(fn: string, ...args: unknown[]): Promise<T> {
  await db.exec("set role service_role");
  try {
    const marks = args.map((_, i) => `$${i + 1}`).join(", ");
    return (await db.query<{ r: T }>(`select public.${fn}(${marks}) as r`, args)).rows[0].r;
  } finally {
    await db.exec("reset role");
  }
}
const rows = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

async function person() {
  const id = uuid(++seq);
  await db.query("insert into people(id) values ($1)", [id]);
  return id;
}
async function mentee(over: { season?: string; person?: string | null; email?: string } = {}) {
  const id = uuid(++seq);
  await db.query(
    "insert into cross_mentee_registrations(id, season_id, person_id, full_name, email) values ($1, $2, $3, $4, $5)",
    [id, over.season ?? S12, over.person ?? null, `Mentee ${seq}`, over.email ?? `mentee${seq}@example.test`]
  );
  return id;
}
async function mentor(over: { season?: string; person?: string | null; max?: number } = {}) {
  const id = uuid(++seq);
  await db.query(
    "insert into cross_mentor_registrations(id, season_id, person_id, full_name, email, max_groups_per_month) values ($1, $2, $3, $4, $5, $6)",
    [id, over.season ?? S12, over.person ?? null, `Mentor ${seq}`, `mentor${seq}@example.test`, over.max ?? 1]
  );
  return id;
}
const create = (members: string[] = [], over: { actor?: string; season?: string; field?: string | null; overLimit?: string } = {}) =>
  call("vam_cross_create_group", over.actor ?? CORE, over.season ?? S12, over.field === undefined ? "Nhân sự" : over.field, members, over.overLimit ?? null);
const assign = (group: string, mentorId: string | null, actor = CORE, confirm = false) =>
  call("vam_cross_assign_mentor", actor, group, mentorId, confirm);
const finalize = (group: string, actor = CORE, confirm = false, overLimit: string | null = null) =>
  call("vam_cross_finalize_group", actor, group, confirm, overLimit);
const change = (group: string, add: string[], remove: string[] = [], reason: string | null = null, overLimit: string | null = null) =>
  call("vam_cross_change_members", CORE, group, add, remove, reason, overLimit);
const mentees = (n: number) => Promise.all(Array.from({ length: n }, () => mentee()));
const setField = (group: string, field: string) => call("vam_cross_set_field", CORE, group, field);
const fields = (season = S12) => call<string[]>("vam_cross_fields", season);
const setFields = (names: (string | null)[], expected: string[], actor = ADMIN, season = S12) =>
  call<string[]>("vam_cross_set_fields", actor, season, names, expected);
const cancel = (group: string, reason: string | null, release: boolean | null) =>
  call("vam_cross_cancel_group", CORE, group, reason, release);
const remove = (group: string) => call("vam_cross_delete_group", CORE, group);

async function finalized(mentorId?: string) {
  const group = await create([await mentee(), await mentee()]);
  await assign(group.id, mentorId ?? (await mentor()));
  return finalize(group.id);
}
/** Giai đoạn 4 mới có hàm gửi thư; ở đây đặt thẳng trạng thái. */
const markSent = (id: string) =>
  db.query("update cross_groups set status = 'sent', first_mail_at = now(), sent_at = now() where id = $1", [id]);
const logs = (group: string) =>
  rows<{ action: string; actor_id: string; note: string | null }>("select action, actor_id, note from cross_group_logs where group_id = $1 order by id", [group]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    -- Supabase cấp sẵn quyền cho bảng / hàm mới: dựng lại để biết migration có thật sự thu hồi.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create table seasons(id uuid primary key, code text);
    create table people(id uuid primary key);
    create table admin_users(id uuid primary key, auth_user_id uuid, email text not null, full_name text, role text, status text);
    create table admin_scope_access(user_id uuid, status text, season_id text, role text);
    create table custom_form_responses(id uuid primary key);
    create table matches(season_id uuid, mentee_person_id uuid, mentor_person_id uuid, status text);
    create function vam084_operator_for_season(p_actor uuid, p_season_id uuid) returns boolean
    language sql stable set search_path to '' as $f$
      select current_user = 'service_role' and exists (
        select 1 from public.admin_users au
        where au.id = p_actor and au.status = 'active' and au.role in ('super_admin', 'admin', 'core_team')
          and (au.role = 'super_admin' or exists (
            select 1 from public.admin_scope_access asa
            where asa.user_id = au.auth_user_id and asa.status = 'active'
              and asa.season_id = p_season_id::text and asa.role in ('operations', 'full_access'))))
    $f$;
    insert into seasons values ('${S11}', 'UEHM-S11'), ('${S12}', 'UEHM-S12');
    insert into admin_users values
      ('${ADMIN}', '${ADMIN}', 'admin@example.test', 'Admin', 'admin', 'active'),
      ('${CORE}', '${CORE}', 'core@example.test', 'Core', 'core_team', 'active'),
      ('${SUPPORT}', '${SUPPORT}', 'support@example.test', 'Support', 'support_team', 'active'),
      ('${CORE_S11_ONLY}', '${CORE_S11_ONLY}', 'core11@example.test', 'Core 11', 'core_team', 'active'),
      ('${INACTIVE}', '${INACTIVE}', 'cu@example.test', 'Cũ', 'admin', 'inactive');
    insert into admin_scope_access
      select u, 'active', s, 'operations'
        from unnest(array['${ADMIN}', '${CORE}', '${SUPPORT}', '${INACTIVE}']::uuid[]) u, unnest(array['${S11}', '${S12}']) s;
    insert into admin_scope_access values ('${CORE_S11_ONLY}', 'active', '${S11}', 'operations');
  `);
  await db.exec(SANDBOX_SQL);
  await db.exec(SQL);
}, 60000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec("truncate cross_field_lists, cross_group_logs, cross_group_members, cross_groups, cross_mentee_registrations, cross_mentor_registrations, matches");
});

describe("cấp mã", () => {
  it("số trống nhỏ nhất: xoá nháp 0002 thì nhóm sau nhận lại 0002", async () => {
    const [a, b, c] = [await create(), await create(), await create()];
    expect([a.code, b.code, c.code]).toEqual([1, 2, 3].map(crossGroupCode));
    await remove(b.id);
    expect((await create()).code).toBe("UEHCRM0002");
    expect((await create()).code).toBe("UEHCRM0004");
  });

  it("xoá nhóm 0001 thì cấp lại 0001", async () => {
    const a = await create();
    await create();
    await remove(a.id);
    expect((await create()).code).toBe("UEHCRM0001");
  });

  it("chạy chung mọi mùa", async () => {
    await create([], { season: S11 });
    expect((await create([], { season: S12 })).code).toBe("UEHCRM0002");
  });

  it("nhóm đã hủy giữ mã, không cấp lại", async () => {
    const group = await finalized();
    await markSent(group.id);
    await cancel(group.id, "Hai bên thống nhất không gặp", true);
    expect((await create()).code).toBe("UEHCRM0002");
  });

  it("mã quá 9999 không bị cắt; ghi thẳng trùng số bị chặn", async () => {
    await db.query("insert into cross_groups(code_number, season_id) values (12345, $1)", [S12]);
    expect(await rows("select code from cross_groups")).toEqual([{ code: crossGroupCode(12345) }]);
    await expect(db.query("insert into cross_groups(code_number, season_id) values (12345, $1)", [S11])).rejects.toThrow(/unique/);
  });

  it("mọi hàm ghi nhóm đều giữ khoá chung", async () => {
    const defs = await rows<{ name: string; def: string }>(
      `select proname as name, prosrc as def from pg_proc
        where proname in ('vam_cross_create_group','vam_cross_change_members','vam_cross_set_field','vam_cross_assign_mentor',
                          'vam_cross_finalize_group','vam_cross_cancel_group','vam_cross_delete_group','vam_cross_set_fields')`
    );
    expect(defs).toHaveLength(8);
    for (const { name, def } of defs) expect(def, name).toMatch(/vam_cross_(lock|open_group)\(/);
    // Khoá phải có TRƯỚC khi đọc số trống.
    const createDef = defs.find((d) => d.name === "vam_cross_create_group")!.def;
    expect(createDef.indexOf("vam_cross_lock()")).toBeLessThan(createDef.indexOf("code_number"));
  });
});

describe("thành viên", () => {
  it("một đăng ký chỉ ở một nhóm, kể cả nhóm nháp; lỗi nói rõ mã nhóm kia", async () => {
    const reg = await mentee();
    await create([reg]);
    const other = await create();
    await expect(change(other.id, [reg])).rejects.toThrow(/CROSS_REGISTRATION_TAKEN: .*UEHCRM0001/);
    await expect(
      db.query("insert into cross_group_members(group_id, registration_id) values ($1, $2)", [other.id, reg])
    ).rejects.toThrow(/cross_group_members_one_group_key/);
  });

  it("một mentee vào nhiều nhóm được bằng nhiều đăng ký, nhưng không hai lần trong một nhóm", async () => {
    const p = await person();
    const [byPerson1, byPerson2] = [await mentee({ person: p }), await mentee({ person: p })];
    await expect(create([byPerson1, byPerson2])).rejects.toThrow(/CROSS_MENTEE_DUPLICATE/);
    const [byEmail1, byEmail2] = [await mentee({ email: "a@example.test" }), await mentee({ email: "a@example.test" })];
    await expect(create([byEmail1, byEmail2])).rejects.toThrow(/CROSS_MENTEE_DUPLICATE/);
    await create([byPerson1, byEmail1]);
    expect((await create([byPerson2, byEmail2])).members).toHaveLength(2);
  });

  it("tạo hỏng thì không để lại nhóm nào", async () => {
    const five = [await mentee(), await mentee(), await mentee(), await mentee(), await mentee()];
    await expect(create(five)).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
    expect(await rows("select 1 from cross_groups")).toEqual([]);
    expect(await rows("select 1 from cross_group_logs")).toEqual([]);
  });

  it("nhóm đủ 4: thêm mà không ghi lý do bị chặn, đổi một lấy một thì được", async () => {
    const four = [await mentee(), await mentee(), await mentee(), await mentee()];
    const extra = await mentee();
    const group = await create(four);
    await expect(change(group.id, [extra])).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
    const after = await change(group.id, [extra], [four[0]]);
    expect(after.members.map((m) => m.registration_id).sort()).toEqual([...four.slice(1), extra].sort());
    // Người bị bỏ về Chờ gom: vào nhóm khác được.
    expect((await create([four[0]])).members).toHaveLength(1);
  });

  it("vượt 4 có lý do: Core Team làm được ở lúc tạo, thêm vào nháp, đã chốt, đã gửi; mỗi lần thêm một lý do vào lịch sử", async () => {
    const group = await create(await mentees(5), { overLimit: " Cùng nhu cầu " });
    expect(group.over_limit_reason).toBe("Cùng nhu cầu");
    await expect(change(group.id, [await mentee()])).rejects.toThrow(/CROSS_OVER_LIMIT_REASON: .* 6 mentee/);
    await change(group.id, [await mentee()], [], null, "Lần 2");
    await assign(group.id, await mentor());
    await finalize(group.id);
    await expect(change(group.id, [await mentee()], [], null, "  ")).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
    await change(group.id, [await mentee()], [], null, "Lần 3");
    await markSent(group.id);
    await expect(change(group.id, [await mentee()])).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
    expect((await change(group.id, [await mentee()], [], null, "Lần 4")).members).toHaveLength(8);
    expect((await logs(group.id)).filter((l) => l.action === "over_limit").map((l) => [l.actor_id, l.note])).toEqual(
      ["Cùng nhu cầu", "Lần 2", "Lần 3", "Lần 4"].map((note) => [CORE, note])
    );
  });

  it("lý do bỏ người không thay được lý do vượt mức; bỏ bớt thì không hỏi; về 4 là hết hiệu lực lý do cũ", async () => {
    const group = await create(await mentees(6), { overLimit: "Cùng nhu cầu" });
    const [a, b] = group.members.map((m) => m.registration_id);
    await expect(change(group.id, [await mentee()], [a], "Xin rút")).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
    expect((await change(group.id, [], [a])).over_limit_reason).toBe("Cùng nhu cầu");
    expect((await change(group.id, [], [b])).over_limit_reason).toBeNull();
    await expect(change(group.id, [a])).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
  });

  it("đã chốt hoặc đã gửi mail: còn ít nhất 1, bỏ người phải ghi lý do", async () => {
    const group = await finalized();
    const [a, b] = group.members.map((m) => m.registration_id);
    await expect(change(group.id, [], [a])).rejects.toThrow(/CROSS_REASON_REQUIRED/);
    expect((await change(group.id, [], [a], "Xin rút")).members).toHaveLength(1);
    await expect(change(group.id, [], [b], "Xin rút")).rejects.toThrow(/CROSS_TOO_FEW/);
    await markSent(group.id);
    await expect(change(group.id, [], [b], "Xin rút")).rejects.toThrow(/CROSS_TOO_FEW/);
    expect((await change(group.id, [a], [b], "Đổi người")).members.map((m) => m.registration_id)).toEqual([a]);
  });

  it("mùa khác và hồ sơ đã bị xoá không thêm được; chưa có hồ sơ thì được; nhóm cũ giữ nguyên", async () => {
    await expect(create([await mentee({ season: S11 })])).rejects.toThrow(/CROSS_REGISTRATION_NOT_FOUND/);
    const p = await person();
    const [old, fresh] = [await mentee({ person: p }), await mentee({ person: p })];
    const group = await create([old]);
    await db.query("delete from people where id = $1", [p]);
    await expect(create([fresh])).rejects.toThrow(/CROSS_PROFILE_REMOVED/);
    expect((await change(group.id, [await mentee()])).members).toHaveLength(2);
  });

  it("bỏ người không có trong nhóm: báo lỗi, không ghi gì", async () => {
    const group = await create([await mentee()]);
    await expect(change(group.id, [await mentee()], [await mentee()])).rejects.toThrow(/CROSS_MEMBER_NOT_FOUND/);
    expect(await rows("select 1 from cross_group_members")).toHaveLength(1);
    expect(await logs(group.id)).toHaveLength(1);
  });
});

describe("chốt nhóm", () => {
  it("báo rõ từng điều kiện thiếu, cùng chữ với màn hình, và giữ Nháp", async () => {
    const group = await create([], { field: null });
    const problems = crossFinalizeProblems({ memberCount: 0, hasMentor: false, field: null });
    const error = await finalize(group.id).catch((e: Error) => e);
    expect(parseCrossRpcError(error as Error).message).toBe(`Chưa chốt được nhóm: ${problems.join("; ")}.`);
    expect(await rows("select status from cross_groups")).toEqual([{ status: "draft" }]);
  });

  it("một mentee là chốt được", async () => {
    const group = await create([await mentee()]);
    await assign(group.id, await mentor());
    expect((await finalize(group.id)).status).toBe("finalized");
  });

  it("quá 4 mà chưa có lý do thì không chốt, kể cả khi thành viên bị ghi thẳng vào bảng; ghi lý do lúc chốt thì được", async () => {
    const group = await create(await mentees(4));
    await assign(group.id, await mentor());
    await db.query("insert into cross_group_members(group_id, registration_id) values ($1, $2)", [group.id, await mentee()]);
    const problems = crossFinalizeProblems({ memberCount: 5, hasMentor: true, field: "Nhân sự" });
    const error = await finalize(group.id).catch((e: Error) => e);
    expect(parseCrossRpcError(error as Error).message).toBe(`Chưa chốt được nhóm: ${problems.join("; ")}.`);
    expect(await finalize(group.id, CORE, false, "Cùng nhu cầu")).toMatchObject({ status: "finalized", over_limit_reason: "Cùng nhu cầu" });
    expect((await logs(group.id)).at(-1)).toMatchObject({ action: "over_limit", actor_id: CORE, note: "Cùng nhu cầu" });
  });

  it("đủ điều kiện: Đã chốt, tính vào tháng này giờ Việt Nam", async () => {
    const group = await finalized();
    expect(group).toMatchObject({ status: "finalized", counted_month: crossMonthKey(new Date().toISOString()) });
    await expect(finalize(group.id)).rejects.toThrow(/CROSS_BAD_STATUS/);
  });

  it("hồ sơ gắn sau làm lộ hai đăng ký cùng một người: không chốt", async () => {
    const [a, b] = [await mentee(), await mentee()];
    const group = await create([a, b]);
    await assign(group.id, await mentor());
    await db.query("update cross_mentee_registrations set person_id = $1", [await person()]);
    await expect(finalize(group.id)).rejects.toThrow(/CROSS_MENTEE_DUPLICATE/);
  });

  it("đã chốt thì không bỏ trống mentor hay lĩnh vực", async () => {
    const group = await finalized();
    await expect(assign(group.id, null)).rejects.toThrow(/CROSS_MENTOR_REQUIRED/);
    await expect(call("vam_cross_set_field", CORE, group.id, " ")).rejects.toThrow(/CROSS_FIELD_REQUIRED/);
  });
});

describe("hạn mức mentor", () => {
  const usage = (id: string) =>
    rows<{ used: number; max_groups: number }>("select used, max_groups from vam_cross_mentor_usage($1) where mentor_registration_id = $2", [S12, id]);

  it("tháng đổi lúc 0 giờ Việt Nam", async () => {
    for (const at of ["2026-12-31T16:59:59Z", "2026-12-31T17:00:00Z"]) {
      expect(await rows("select vam_cross_month($1::timestamptz)::text as m", [at])).toEqual([{ m: crossMonthKey(at) }]);
    }
  });

  it("gán ở nhóm nháp chưa tính; chốt mới tính", async () => {
    const m = await mentor();
    const group = await create([await mentee(), await mentee()]);
    await assign(group.id, m);
    expect(await usage(m)).toEqual([{ used: 0, max_groups: 1 }]);
    await finalize(group.id);
    expect(await usage(m)).toEqual([{ used: 1, max_groups: 1 }]);
  });

  it("đủ chỗ: Core Team bị chặn kể cả khi gửi xác nhận; Admin phải xác nhận; lần vượt vào lịch sử", async () => {
    const m = await mentor();
    await finalized(m);
    const group = await create([await mentee(), await mentee()]);
    const blocked = await assign(group.id, m, CORE, true).catch((e: Error) => e);
    expect(parseCrossRpcError(blocked as Error)).toMatchObject({ code: "CROSS_QUOTA_FULL", message: crossQuotaFullMessage(crossQuota(1, 1)) });
    const ask = await assign(group.id, m, ADMIN).catch((e: Error) => e);
    expect(parseCrossRpcError(ask as Error).needsQuotaConfirm).toBe(true);
    expect((await logs(group.id)).map((l) => l.action)).toEqual(["create"]);

    await assign(group.id, m, ADMIN, true);
    // Admin đã đồng ý thì Core Team chốt được, không hỏi lại.
    await finalize(group.id, CORE);
    expect((await logs(group.id)).map((l) => [l.action, l.actor_id])).toEqual([
      ["create", CORE], ["assign_mentor", ADMIN], ["quota_override", ADMIN], ["finalize", CORE]
    ]);
    expect((await usage(m))[0].used).toBe(2);
  });

  it("nhóm khác chốt trước: kiểm lại lúc chốt", async () => {
    const m = await mentor();
    const late = await create([await mentee(), await mentee()]);
    await assign(late.id, m);
    await finalized(m);
    await expect(finalize(late.id, CORE, true)).rejects.toThrow(/CROSS_QUOTA_FULL/);
    await expect(finalize(late.id, ADMIN)).rejects.toThrow(/CROSS_QUOTA_CONFIRM/);
    await finalize(late.id, ADMIN, true);
    expect((await logs(late.id)).map((l) => l.action)).toContain("quota_override");
  });

  it("đồng ý vượt chỉ có giá trị cho mentor đó, không theo sang mentor khác", async () => {
    const [m1, m2] = [await mentor(), await mentor()];
    await finalized(m1);
    const group = await create([await mentee(), await mentee()]);
    await assign(group.id, m1, ADMIN, true);
    await assign(group.id, m2);
    await finalized(m2);
    await expect(finalize(group.id)).rejects.toThrow(/CROSS_QUOTA_FULL/);
  });

  it("sang tháng mới đếm lại từ 0", async () => {
    const m = await mentor();
    const old = await finalized(m);
    await db.query("update cross_groups set counted_month = (counted_month - interval '1 month')::date where id = $1", [old.id]);
    expect((await usage(m))[0].used).toBe(0);
    await finalized(m);
  });

  it("hủy trong tháng trả lại chỗ; đổi mentor trả chỗ cho người cũ, tính cho người mới", async () => {
    const [m1, m2] = [await mentor(), await mentor()];
    const group = await finalized(m1);
    await assign(group.id, m2);
    expect([(await usage(m1))[0].used, (await usage(m2))[0].used]).toEqual([0, 1]);
    await markSent(group.id);
    await cancel(group.id, "Không gặp", false);
    expect((await usage(m2))[0].used).toBe(0);
  });

  it("đổi sang mentor đã đủ ở nhóm đã chốt: chỉ Admin sau xác nhận; tính vào tháng đổi", async () => {
    const [m1, m2] = [await mentor(), await mentor()];
    await finalized(m2);
    const group = await finalized(m1);
    await db.query("update cross_groups set counted_month = (counted_month - interval '1 month')::date where id = $1", [group.id]);
    await expect(assign(group.id, m2, CORE, true)).rejects.toThrow(/CROSS_QUOTA_FULL/);
    await expect(assign(group.id, m2, ADMIN)).rejects.toThrow(/CROSS_QUOTA_CONFIRM/);
    expect((await assign(group.id, m2, ADMIN, true)).counted_month).toBe(crossMonthKey(new Date().toISOString()));
    expect((await usage(m2))[0].used).toBe(2);
  });

  it("giảm số tối đa: nhóm đã chốt giữ nguyên, chỉ khóa nhận thêm", async () => {
    const m = await mentor({ max: 2 });
    const kept = await finalized(m);
    await db.query("update cross_mentor_registrations set max_groups_per_month = 1 where id = $1", [m]);
    expect(await rows("select status from cross_groups where id = $1", [kept.id])).toEqual([{ status: "finalized" }]);
    await expect(assign((await create()).id, m)).rejects.toThrow(/CROSS_QUOTA_FULL/);
  });

  it("một người đăng ký hai email trong mùa không được thêm suất; mùa khác tính riêng", async () => {
    const p = await person();
    const [a, b, other] = [await mentor({ person: p }), await mentor({ person: p }), await mentor({ person: p, season: S11 })];
    await finalized(a);
    await expect(assign((await create()).id, b)).rejects.toThrow(/CROSS_QUOTA_FULL/);
    await assign((await create([], { season: S11 })).id, other);
  });

  it("trùng Mentor chính của thành viên: cảnh báo, vẫn gán", async () => {
    const [mp, tp] = [await person(), await person()];
    const reg = await mentee({ person: mp });
    await db.query("insert into matches(season_id, mentee_person_id, mentor_person_id, status) values ($1, $2, $3, 'active')", [S12, mp, tp]);
    const group = await create([reg, await mentee()]);
    expect((await assign(group.id, await mentor({ person: tp }))).primary_mentor_conflicts).toEqual([reg]);
    expect((await assign(group.id, await mentor())).primary_mentor_conflicts).toEqual([]);
  });
});

describe("xoá và hủy", () => {
  it("nhóm chưa gửi: xoá được, không hủy được; lịch sử còn sau khi xoá", async () => {
    const group = await finalized();
    await expect(cancel(group.id, "x", true)).rejects.toThrow(/CROSS_BAD_STATUS/);
    await remove(group.id);
    expect((await logs(group.id)).at(-1)).toMatchObject({ action: "delete", actor_id: CORE });
    expect((await create(group.members.map((m) => m.registration_id))).members).toHaveLength(2);
  });

  it("đã có thư đi, dù chưa đủ: không xoá, không đổi mentor / lĩnh vực, hủy được", async () => {
    const group = await finalized();
    await db.query("update cross_groups set first_mail_at = now() where id = $1", [group.id]);
    await expect(remove(group.id)).rejects.toThrow(/CROSS_BAD_STATUS/);
    await expect(assign(group.id, await mentor())).rejects.toThrow(/CROSS_BAD_STATUS/);
    await expect(setField(group.id, "Kế toán – Kiểm toán")).rejects.toThrow(/CROSS_BAD_STATUS/);
    expect((await cancel(group.id, "Không gặp", true)).status).toBe("cancelled");
  });

  it("hủy bắt buộc lý do và lựa chọn đưa về Chờ gom", async () => {
    const group = await finalized();
    await markSent(group.id);
    await expect(cancel(group.id, "  ", true)).rejects.toThrow(/CROSS_REASON_REQUIRED/);
    await expect(cancel(group.id, "Không gặp", null)).rejects.toThrow(/CROSS_CHOICE_REQUIRED/);
    expect(await rows("select status from cross_groups")).toEqual([{ status: "sent" }]);
  });

  it.each([true, false])("đưa đăng ký về Chờ gom = %s", async (release) => {
    const group = await finalized();
    await markSent(group.id);
    await cancel(group.id, "Không gặp", release);
    const again = create(group.members.map((m) => m.registration_id));
    if (release) expect((await again).members).toHaveLength(2);
    else await expect(again).rejects.toThrow(/CROSS_REGISTRATION_TAKEN/);
    await expect(change(group.id, [await mentee()])).rejects.toThrow(/CROSS_BAD_STATUS/);
  });

  it("đã gửi mail: không đổi mentor, lĩnh vực", async () => {
    const group = await finalized();
    await markSent(group.id);
    await expect(assign(group.id, await mentor())).rejects.toThrow(/CROSS_BAD_STATUS/);
    await expect(call("vam_cross_set_field", CORE, group.id, "Khác")).rejects.toThrow(/CROSS_BAD_STATUS/);
  });
});

describe("danh mục lĩnh vực", () => {
  it("mùa chưa sửa có đúng 9 ngành của form; sửa mùa này không đổi mùa khác", async () => {
    const defaults = await fields();
    expect(defaults).toEqual([...CROSS_DEFAULT_FIELDS]);
    expect(await setFields([" Giáo dục ", ...defaults.slice(1)], defaults)).toEqual(["Giáo dục", ...defaults.slice(1)]);
    expect((await fields())[0]).toBe("Giáo dục");
    expect(await fields(S11)).toEqual(defaults);
  });

  it("xóa ngành: nhóm cũ giữ tên và vẫn chốt được, nhóm mới không chọn được nữa", async () => {
    const [old, again] = [await create([await mentee()]), await create()];
    const defaults = await fields();
    await setFields(defaults.filter((f) => f !== "Nhân sự"), defaults);
    expect((await setField(old.id, "Nhân sự")).field).toBe("Nhân sự");
    await assign(old.id, await mentor());
    expect(await finalize(old.id)).toMatchObject({ status: "finalized", field: "Nhân sự" });
    await setField(again.id, "Kế toán – Kiểm toán");
    await expect(setField(again.id, "Nhân sự")).rejects.toThrow(/CROSS_FIELD_UNKNOWN/);
    await expect(create()).rejects.toThrow(/CROSS_FIELD_UNKNOWN/);
  });

  it("chỉ Admin có quyền ở mùa đó sửa được", async () => {
    const defaults = await fields();
    for (const actor of [CORE, SUPPORT, INACTIVE]) {
      await expect(setFields(["A"], defaults, actor)).rejects.toThrow(/CROSS_FORBIDDEN/);
    }
    await db.query("delete from admin_scope_access where user_id = $1 and season_id = $2", [ADMIN, S11]);
    try {
      await expect(setFields(["A"], defaults, ADMIN, S11)).rejects.toThrow(/CROSS_FORBIDDEN/);
    } finally {
      await db.query("insert into admin_scope_access values ($1, 'active', $2, 'operations')", [ADMIN, S11]);
    }
    expect(await rows("select 1 from cross_field_lists")).toEqual([]);
  });

  it("sửa trên bản cũ, để trống, trùng tên hoặc xóa hết: báo lỗi, không ghi", async () => {
    const defaults = await fields();
    await setFields(["A", "B"], defaults);
    await expect(setFields(["C"], defaults)).rejects.toThrow(/CROSS_FIELDS_CHANGED/);
    // "é" gõ hai kiểu Unicode vẫn là một tên.
    for (const bad of [[], ["A", " "], ["A", null], ["A", "a"], ["Cà phé", "Cà phé".normalize("NFD")]]) {
      await expect(setFields(bad, ["A", "B"])).rejects.toThrow(/CROSS_FIELDS_INVALID/);
    }
    expect(await fields()).toEqual(["A", "B"]);
  });
});

describe("quyền", () => {
  it("support, tài khoản khóa, core team của mùa khác bị từ chối và không ghi gì", async () => {
    for (const actor of [SUPPORT, INACTIVE, CORE_S11_ONLY, uuid(999)]) {
      await expect(create([], { actor })).rejects.toThrow(/CROSS_FORBIDDEN/);
    }
    expect(await rows("select 1 from cross_groups")).toEqual([]);
    const group = await create();
    await expect(call("vam_cross_delete_group", CORE_S11_ONLY, group.id)).rejects.toThrow(/CROSS_FORBIDDEN/);
  });

  it("anon / authenticated không đọc bảng, không gọi hàm; máy chủ không sửa được lịch sử", async () => {
    await create();
    for (const [role, sql] of [
      ["anon", "select * from cross_mentee_registrations"],
      ["authenticated", "select * from cross_groups"],
      ["authenticated", "select * from cross_field_lists"],
      ["authenticated", `select vam_cross_mentor_usage('${S12}')`],
      ["service_role", "update cross_group_logs set note = 'x'"],
      ["service_role", "delete from cross_group_logs"]
    ]) {
      await db.exec(`set role ${role}`);
      try {
        await expect(db.exec(sql), `${role}: ${sql}`).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("reset role");
      }
    }
  });

  it("chế độ thử không ghi được, không tiêu mã thật", async () => {
    await db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ "x-vam-sandbox": "1" })]);
    try {
      await expect(create()).rejects.toThrow(/VAM_SANDBOX/);
    } finally {
      await db.query("select set_config('request.headers', '', false)");
    }
    expect((await create()).code).toBe("UEHCRM0001");
  });
});

it("chạy lại migration an toàn, giữ dữ liệu", async () => {
  const group = await create([await mentee()]);
  await db.exec(SQL);
  expect(await rows("select id from cross_groups")).toEqual([{ id: group.id }]);
}, 30000);
