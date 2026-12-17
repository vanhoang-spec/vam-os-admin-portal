/**
 * VAM00058 đợt 2 · lớp 5 — seed / đặt lại dữ liệu thử, chạy THẬT trên PGlite với cả hai migration.
 * Phải đúng: seed tạo 1 mentor + 3 mentee + 3 cặp, đều is_sandbox, chạy lại không nhân đôi; reset
 * chỉ xoá dòng thử (dữ liệu thật nguyên vẹn, kể cả trong chế độ thử không xoá được dòng thật);
 * status lên version 2 kèm mentor thử.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const GUARD = readFileSync(path.resolve("supabase/migrations/20261218090000_sandbox_guard.sql"), "utf8");
// Trigger sức chứa thật của Vòng ghép (mùa UEHM-S12): đòi đúng 1 mentor_profiles cho mentor.
const OFFLINE = readFileSync(path.resolve("supabase/migrations/20260927090000_mentee_offline_workflow.sql"), "utf8");
const CAPACITY_GUARD = OFFLINE.slice(
  OFFLINE.indexOf("create or replace function public.vam104_match_capacity_guard()"),
  OFFLINE.indexOf("-- Phiếu offline phải sửa qua RPC")
);
const TESTERS = readFileSync(path.resolve("supabase/migrations/20261218100000_sandbox_testers.sql"), "utf8");

let db: PGlite;
const count = async (sql: string) => Number((await db.query<{ n: number }>(sql)).rows[0].n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.seasons (id uuid primary key default gen_random_uuid(), program_id uuid, code text, starts_on date, created_at timestamptz default now());
    create table public.people (id uuid primary key default gen_random_uuid(), full_name text not null, email_primary text not null unique);
    create table public.person_season_memberships (id uuid primary key default gen_random_uuid(), person_id uuid not null references public.people(id), program_id uuid not null, season_id uuid not null, role text not null, status text, source text, notes text, unique (person_id, season_id, role));
    create table public.matches (id uuid primary key default gen_random_uuid(), season_id uuid, mentor_person_id uuid references public.people(id), mentee_person_id uuid references public.people(id), match_type text, status text, notes text);
    create table public.mentor_profiles (id uuid primary key default gen_random_uuid(), person_id uuid references public.people(id), capacity_target integer, admin_notes text);
    create table public.member_code_calls (person_id uuid);
    create function public.vam124_auto_member_code(p_person_id uuid, p_group text) returns void language sql as $$ insert into public.member_code_calls values (p_person_id) $$;
    create function public.vam124_mentor_profile_member_code() returns trigger language plpgsql as $$ begin perform public.vam124_auto_member_code(new.person_id, 'R'); return new; end; $$;
    create trigger vam124_mentor_profile_member_code after insert or update of person_id on public.mentor_profiles for each row execute function public.vam124_mentor_profile_member_code();
    create table public.outbound_emails (id serial primary key);
    create table public.admin_audit_log (id serial primary key);
    insert into public.seasons (program_id, code, starts_on) values (gen_random_uuid(), 'UEHM-S12', '2026-09-01');
    insert into public.people (full_name, email_primary) values ('Người thật', 'that@x.vn');
    insert into public.matches (mentor_person_id, mentee_person_id, status) select id, id, 'active' from public.people;
  `);
  await db.exec(CAPACITY_GUARD);
  await db.exec(GUARD);
  await db.exec(TESTERS);
});

afterAll(async () => {
  await db.close();
});

describe("seed / reset khu thử", () => {
  it("seed: 1 mentor, 3 mentee, 3 cặp, đều là dữ liệu thử; chạy lại không nhân đôi", async () => {
    await db.exec("select vam_sandbox_seed()");
    await db.exec("select vam_sandbox_seed()");
    expect(await count("select count(*)::int n from people where is_sandbox")).toBe(4);
    expect(await count("select count(*)::int n from matches where is_sandbox")).toBe(3);
    expect(await count("select count(*)::int n from mentor_profiles where is_sandbox")).toBe(1);
    expect(await count("select count(*)::int n from member_code_calls")).toBe(0);
    expect(await count("select count(*)::int n from person_season_memberships where is_sandbox and role = 'mentor'")).toBe(1);
    expect(await count("select count(*)::int n from people where is_sandbox and email_primary not like '%.invalid'")).toBe(0);
    const status = (await db.query<{ s: { version: number; mentor_person_id: string | null; unguarded: string[] } }>("select vam_sandbox_status() s")).rows[0].s;
    expect(status.version).toBe(2);
    expect(status.mentor_person_id).toBeTruthy();
    expect(status.unguarded).toEqual([]);
  });

  it("mentor thật vẫn được cấp mã khi tạo hồ sơ (trigger mã thành viên giữ hành vi cũ)", async () => {
    await db.exec("insert into mentor_profiles (person_id) select id from people where not is_sandbox");
    expect(await count("select count(*)::int n from member_code_calls")).toBe(1);
    await db.exec("delete from mentor_profiles where not is_sandbox; delete from member_code_calls");
  });

  it("chế độ thử: ghi thêm vào dữ liệu thử được, sửa dòng thật không được", async () => {
    await db.exec("begin");
    await db.query("select set_config('request.headers', $1, true)", [JSON.stringify({ "x-vam-sandbox": "1" })]);
    await db.exec("update matches set notes = 'mentor thử ghi chú' where is_sandbox");
    await expect(db.exec("update matches set notes = 'x' where not is_sandbox")).rejects.toThrow(/VAM_SANDBOX/);
    await db.exec("rollback");
  });

  it("reset: xoá sạch dòng thử rồi tạo lại, dữ liệu thật nguyên vẹn", async () => {
    await db.exec("insert into matches (mentor_person_id, mentee_person_id, status, is_sandbox) select id, id, 'active', true from people where is_sandbox limit 1");
    expect(await count("select count(*)::int n from matches where is_sandbox")).toBe(4);
    await db.exec("select vam_sandbox_reset()");
    expect(await count("select count(*)::int n from matches where is_sandbox")).toBe(3);
    expect(await count("select count(*)::int n from people where not is_sandbox")).toBe(1);
    expect(await count("select count(*)::int n from matches where not is_sandbox")).toBe(1);
  });

  it("sandbox_testers bị chặn ghi trong chế độ thử", async () => {
    await db.exec("begin");
    await db.query("select set_config('request.headers', $1, true)", [JSON.stringify({ "x-vam-sandbox": "1" })]);
    await expect(db.exec("insert into sandbox_testers (auth_user_id) values (gen_random_uuid())")).rejects.toThrow(/VAM_SANDBOX/);
    await db.exec("rollback");
  });
});
