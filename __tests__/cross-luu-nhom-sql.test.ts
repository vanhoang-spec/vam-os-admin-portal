/**
 * Migration 20261226090000_cross_luu_nhom.sql chạy THẬT trên PostgreSQL (PGlite): lưu cửa sổ nhóm là một giao dịch.
 * Luật của từng bước đã kiểm ở cross-mentoring-sql.test.ts; ở đây kiểm việc gộp.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const read = (name: string) => readFileSync(path.resolve("supabase/migrations", name), "utf8");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SEASON = uuid(12);
const OTHER_SEASON = uuid(11);
const ADMIN = uuid(101);
const CORE = uuid(102);
const OUTSIDER = uuid(103);

type Group = { id: string; code: string; status: string; field: string | null; mentor_registration_id: string | null; members: { registration_id: string }[] };
type Args = {
  actor: string; season: string; group: string | null; add: string[]; remove: string[]; removeReason: string | null; overReason: string | null;
  field: string | null; mentor: string | null; confirm: boolean; finalize: boolean;
};

let db: PGlite;
let seq = 1000;
const rows = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

/** `field` / `mentor` có mặt trong `over` = người dùng đã đổi mục đó. */
async function save(over: Partial<Args> = {}): Promise<Group> {
  const a: Args = { actor: CORE, season: SEASON, group: null, add: [], remove: [], removeReason: null, overReason: null, field: null, mentor: null, confirm: false, finalize: false, ...over };
  await db.exec("set role service_role");
  try {
    return (
      await db.query<{ r: Group }>("select vam_cross_save_group($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) as r", [
        a.actor, a.season, a.group, a.add, a.remove, a.removeReason, a.overReason, "field" in over, a.field, "mentor" in over, a.mentor, a.confirm, a.finalize
      ])
    ).rows[0].r;
  } finally {
    await db.exec("reset role");
  }
}
async function mentee() {
  const id = uuid(++seq);
  await db.query("insert into cross_mentee_registrations(id, season_id, full_name, email) values ($1, $2, $3, $4)", [id, SEASON, `Mentee ${seq}`, `m${seq}@example.test`]);
  return id;
}
const mentees = (n: number) => Promise.all(Array.from({ length: n }, mentee));
async function mentor(max = 1) {
  const id = uuid(++seq);
  await db.query("insert into cross_mentor_registrations(id, season_id, full_name, email, max_groups_per_month) values ($1, $2, $3, $4, $5)", [id, SEASON, `Mentor ${seq}`, `r${seq}@example.test`, max]);
  return id;
}
const actions = async (group: string) => (await rows<{ action: string }>("select action from cross_group_logs where group_id = $1 order by id", [group])).map((r) => r.action);
const groupCount = async () => (await rows<{ n: number }>("select count(*)::int as n from cross_groups"))[0].n;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create table seasons(id uuid primary key, code text);
    create table people(id uuid primary key);
    create table admin_users(id uuid primary key, email text not null, full_name text, role text, status text);
    create table custom_form_responses(id uuid primary key);
    create table matches(season_id uuid, mentee_person_id uuid, mentor_person_id uuid, status text);
    create function vam084_operator_for_season(p_actor uuid, p_season_id uuid) returns boolean language sql stable set search_path to '' as $f$
      select exists (select 1 from public.admin_users where id = p_actor and role in ('admin', 'core_team'))
    $f$;
    grant select on seasons, people, admin_users, custom_form_responses, matches to service_role;
    insert into seasons values ('${SEASON}', 'UEHM-S12'), ('${OTHER_SEASON}', 'UEHM-S11');
    insert into admin_users values ('${ADMIN}', 'a@example.test', 'Admin', 'admin', 'active'),
      ('${CORE}', 'c@example.test', 'Core', 'core_team', 'active'), ('${OUTSIDER}', 'o@example.test', 'Ngoài', 'support_team', 'active');
  `);
  await db.exec(read("20261222090000_cross_mentoring.sql"));
  await db.exec(read("20261226090000_cross_luu_nhom.sql"));
}, 60_000);
afterAll(() => db.close());
beforeEach(() => db.exec("delete from cross_group_members; delete from cross_groups;"));

describe("vam_cross_save_group", () => {
  it("tạo và chốt trong một lần: đủ thành viên, lĩnh vực, Mentor", async () => {
    const r = await mentor();
    const group = await save({ add: await mentees(2), field: "Nhân sự", mentor: r, finalize: true });
    expect(group).toMatchObject({ code: "UEHCRM0001", status: "finalized", field: "Nhân sự", mentor_registration_id: r });
    expect(group.members).toHaveLength(2);
    expect(await actions(group.id)).toEqual(["create", "assign_mentor", "finalize"]);
  });

  it("một bước lỗi thì không ghi gì: không để lại nhóm lưu dở chiếm mã", async () => {
    const r = await mentor(1);
    await save({ add: await mentees(1), field: "Nhân sự", mentor: r, finalize: true });
    const before = await groupCount();
    await expect(save({ add: await mentees(1), field: "Nhân sự", mentor: r })).rejects.toThrow(/CROSS_QUOTA_FULL/);
    await expect(save({ actor: ADMIN, add: await mentees(1), field: "Nhân sự", mentor: r })).rejects.toThrow(/CROSS_QUOTA_CONFIRM/);
    await expect(save({ add: await mentees(1), field: "Nhân sự", finalize: true })).rejects.toThrow(/CROSS_NOT_READY.*chưa có Mentor/);
    expect(await groupCount()).toBe(before);
    expect((await save()).code).toBe("UEHCRM0002");
  });

  it("Admin đồng ý vượt hạn mức: gán và chốt luôn, lịch sử ghi vượt đúng một lần", async () => {
    const r = await mentor(1);
    await save({ add: await mentees(1), field: "Nhân sự", mentor: r, finalize: true });
    const group = await save({ actor: ADMIN, add: await mentees(1), field: "Nhân sự", mentor: r, confirm: true, finalize: true });
    expect(group.status).toBe("finalized");
    expect((await actions(group.id)).filter((a) => a === "quota_override")).toHaveLength(1);
  });

  it("mục không đổi thì giữ nguyên; đổi thành rỗng thì xóa trống ở nhóm nháp", async () => {
    const r = await mentor();
    const group = await save({ field: "Nhân sự", mentor: r });
    expect(await save({ group: group.id, add: await mentees(1) })).toMatchObject({ field: "Nhân sự", mentor_registration_id: r });
    expect(await save({ group: group.id, field: null, mentor: null })).toMatchObject({ field: null, mentor_registration_id: null });
  });

  it("nhóm đã chốt: đổi người, lĩnh vực và Mentor cùng lúc; bỏ người thiếu lý do thì không đổi gì", async () => {
    const [a, b] = await mentees(2);
    const [r1, r2] = [await mentor(), await mentor()];
    const group = await save({ add: [a], field: "Nhân sự", mentor: r1, finalize: true });
    await expect(save({ group: group.id, add: [b], remove: [a], field: "Kế toán – Kiểm toán", mentor: r2 })).rejects.toThrow(/CROSS_REASON_REQUIRED/);
    expect((await rows<{ field: string }>("select field from cross_groups where id = $1", [group.id]))[0].field).toBe("Nhân sự");
    const after = await save({ group: group.id, add: [b], remove: [a], removeReason: "Bạn xin rút", field: "Kế toán – Kiểm toán", mentor: r2 });
    expect(after).toMatchObject({ field: "Kế toán – Kiểm toán", mentor_registration_id: r2, status: "finalized" });
    expect(after.members.map((m) => m.registration_id)).toEqual([b]);
  });

  it("quá 4 mentee: thiếu lý do thì chặn, có thì lưu và ghi lịch sử một lần kể cả khi chốt ngay", async () => {
    const five = await mentees(5);
    const r = await mentor();
    await expect(save({ add: five })).rejects.toThrow(/CROSS_OVER_LIMIT_REASON/);
    const group = await save({ add: five, overReason: "Cùng một nhu cầu", field: "Nhân sự", mentor: r, finalize: true });
    expect((await actions(group.id)).filter((a) => a === "over_limit")).toHaveLength(1);
  });

  it("chặn người ngoài quyền, nhóm của mùa khác, và anon / authenticated", async () => {
    await expect(save({ actor: OUTSIDER })).rejects.toThrow(/CROSS_FORBIDDEN/);
    const group = await save();
    await expect(save({ group: group.id, season: OTHER_SEASON, field: "Nhân sự" })).rejects.toThrow(/CROSS_GROUP_NOT_FOUND/);
    for (const role of ["anon", "authenticated"]) {
      const [{ ok }] = await rows<{ ok: boolean }>("select bool_or(has_function_privilege($1, p.oid, 'execute')) as ok from pg_proc p where p.proname = 'vam_cross_save_group'", [role]);
      expect(ok).toBe(false);
    }
  });
});
