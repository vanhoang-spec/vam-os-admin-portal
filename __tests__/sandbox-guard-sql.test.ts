/**
 * VAM00058 đợt 2 · lớp 1 — trigger khu thử, chạy THẬT trên PostgreSQL (PGlite).
 *
 * Điều phải đúng:
 *  - Không có header x-vam-sandbox: ghi như cũ, kể cả sửa / xoá dòng thật (người dùng thật không bị chặn).
 *  - Có header: INSERT vào bảng có khu thử tự gắn is_sandbox; UPDATE / DELETE dòng thật bị từ chối;
 *    sửa dòng thử được; không gỡ được cờ thử; bảng không có khu thử thì chặn mọi ghi.
 *  - request.headers hỏng (không phải JSON) vẫn không chặn người dùng thật.
 *  - Bảng tạo sau migration mà quên attach thì vam_sandbox_status() báo.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const FILE = "20261218090000_sandbox_guard.sql";
const SQL = readFileSync(path.resolve("supabase/migrations", FILE), "utf8");

let db: PGlite;

async function asRequest(headers: string | null, sql: string) {
  await db.exec("begin");
  try {
    if (headers !== null) await db.query("select set_config('request.headers', $1, true)", [headers]);
    const result = await db.exec(sql);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

const SANDBOX = JSON.stringify({ "x-vam-sandbox": "1", "content-type": "application/json" });
const REAL = JSON.stringify({ "content-type": "application/json" });

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.matches (id int primary key, note text);
    create table public.admin_audit_log (id serial primary key, action text);
    create table public.seasons (id int primary key, name text);
    insert into public.matches values (1, 'thật');
    insert into public.seasons values (1, 'S12');
  `);
  await db.exec(SQL);
});

afterAll(async () => {
  await db.close();
});

describe("trigger khu thử", () => {
  it("người dùng thật (không header) ghi, sửa, xoá như cũ", async () => {
    await asRequest(REAL, "insert into matches values (2, 'thật 2'); update matches set note = 'sửa' where id = 1; delete from matches where id = 2; update seasons set name = 'S12b'");
    await asRequest(null, "update matches set note = 'sửa 2' where id = 1");
    await asRequest("không phải json {", "update matches set note = 'sửa 3' where id = 1");
    const rows = (await db.query<{ id: number; note: string; is_sandbox: boolean }>("select id, note, is_sandbox from matches order by id")).rows;
    expect(rows).toEqual([{ id: 1, note: "sửa 3", is_sandbox: false }]);
  });

  it("chế độ thử: INSERT tự gắn is_sandbox, kể cả khi gửi false", async () => {
    await asRequest(SANDBOX, "insert into matches (id, note, is_sandbox) values (10, 'thử', false)");
    const row = (await db.query<{ is_sandbox: boolean }>("select is_sandbox from matches where id = 10")).rows[0];
    expect(row.is_sandbox).toBe(true);
  });

  it("chế độ thử: không sửa / xoá được dòng thật", async () => {
    await expect(asRequest(SANDBOX, "update matches set note = 'hack' where id = 1")).rejects.toThrow(/VAM_SANDBOX/);
    await expect(asRequest(SANDBOX, "delete from matches where id = 1")).rejects.toThrow(/VAM_SANDBOX/);
    const row = (await db.query<{ note: string }>("select note from matches where id = 1")).rows[0];
    expect(row.note).toBe("sửa 3");
  });

  it("chế độ thử: sửa dòng thử được, không gỡ được cờ", async () => {
    await asRequest(SANDBOX, "update matches set note = 'thử 2', is_sandbox = false where id = 10");
    const row = (await db.query<{ note: string; is_sandbox: boolean }>("select note, is_sandbox from matches where id = 10")).rows[0];
    expect(row).toEqual({ note: "thử 2", is_sandbox: true });
    await asRequest(SANDBOX, "delete from matches where id = 10");
    expect((await db.query("select 1 from matches where id = 10")).rows).toHaveLength(0);
  });

  it("chế độ thử: bảng không có khu thử bị chặn mọi ghi", async () => {
    await expect(asRequest(SANDBOX, "update seasons set name = 'x'")).rejects.toThrow(/VAM_SANDBOX/);
    await expect(asRequest(SANDBOX, "insert into seasons values (2, 'x')")).rejects.toThrow(/VAM_SANDBOX/);
    await expect(asRequest(SANDBOX, "truncate seasons")).rejects.toThrow(/VAM_SANDBOX/);
  });

  it("nhật ký admin có khu thử: ghi được, gắn cờ thử", async () => {
    await asRequest(SANDBOX, "insert into admin_audit_log (action) values ('x')");
    const row = (await db.query<{ is_sandbox: boolean }>("select is_sandbox from admin_audit_log")).rows[0];
    expect(row.is_sandbox).toBe(true);
  });

  it("bảng mới quên attach thì status báo; attach xong thì hết", async () => {
    await db.exec("create table public.bang_moi (id int)");
    const before = (await db.query<{ s: { unguarded: string[] } }>("select vam_sandbox_status() as s")).rows[0].s;
    expect(before.unguarded).toEqual(["bang_moi"]);
    await db.exec("select vam_sandbox_attach('public.bang_moi', false)");
    const after = (await db.query<{ s: { unguarded: string[]; capable: string[] } }>("select vam_sandbox_status() as s")).rows[0].s;
    expect(after.unguarded).toEqual([]);
    expect(after.capable).toEqual(["admin_audit_log", "matches"]);
  });

  it("chạy lại migration an toàn", async () => {
    await db.exec(SQL);
    expect((await db.query("select 1 from matches where id = 1")).rows).toHaveLength(1);
  });
});

describe("migration sau này phải gắn khu thử cho bảng mới", () => {
  it("mỗi create table trong migration mới hơn có vam_sandbox_attach đi kèm", () => {
    const dir = path.resolve("supabase/migrations");
    const later = readdirSync(dir).filter((name) => name.endsWith(".sql") && name > FILE);
    const missing: string[] = [];
    for (const name of later) {
      const text = readFileSync(path.join(dir, name), "utf8");
      for (const match of Array.from(text.matchAll(/create table (?:if not exists )?(?:public\.)?([a-z_0-9]+)/gi))) {
        if (!new RegExp(`vam_sandbox_attach\\('public\\.${match[1]}'`, "i").test(text)) missing.push(`${name}: ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
