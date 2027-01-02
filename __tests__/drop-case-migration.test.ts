/** VAM00066: migration 20270102100000 chạy THẬT trên PostgreSQL (PGlite). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(path.resolve("supabase/migrations/20270102100000_drop_cases.sql"), "utf8");
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let db: PGlite;

const hong = async (sql: string) => {
  try {
    await db.exec(sql);
    return null;
  } catch (error) {
    return String((error as Error).message);
  }
};
const quyen = async (role: string, p: string) =>
  (await db.query<{ ok: boolean }>("select has_table_privilege($1, 'public.drop_cases', $2) as ok", [role, p])).rows[0].ok;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table admin_users(id uuid primary key); create table seasons(id uuid primary key); create table matches(id uuid primary key);
    insert into admin_users values ('${u(1)}'); insert into matches values ('${u(11)}'), ('${u(12)}'), ('${u(13)}');
    create table outbound_emails(kind text, constraint outbound_emails_kind_check check (kind = any (array['bao_loi_hoi_lai'::text, 'staff_invite'::text])));
    create table admin_audit_log(action_type text, constraint admin_audit_log_action_type_check check (action_type = any (array['cancel_match'::text, 'mentoring_issue_update'::text])));
  `);
  await db.exec(SQL);
}, 120_000);
afterAll(async () => db?.close());

describe("migration drop_cases", () => {
  it("một cặp chỉ có một case", async () => {
    await db.exec(`insert into drop_cases(match_id, ben_drop) values ('${u(11)}', 'mentee')`);
    expect(await hong(`insert into drop_cases(match_id, ben_drop) values ('${u(11)}', 'mentor')`)).toContain("drop_cases_match_id_key");
  });

  it("đóng case phải có kết quả, giờ đóng và việc hoàn tất; việc không hoàn tất khi case còn mở", async () => {
    const where = `where match_id = '${u(11)}'`;
    expect(await hong(`update drop_cases set trang_thai = 'da_dong' ${where}`)).toContain("drop_cases_dong_du_ket_qua");
    expect(await hong(`update drop_cases set trang_thai = 'da_dong', ket_qua = 'qua_ban', dong_luc = now() ${where}`)).toContain("drop_cases_dong_du_ket_qua");
    expect(await hong(`update drop_cases set viec = 'hoan_tat' ${where}`)).toContain("drop_cases_dong_du_ket_qua");
    expect(await hong(`update drop_cases set trang_thai = 'da_dong', viec = 'hoan_tat', ket_qua = 'noi_dung_khac', ket_qua_khac = ' ', dong_luc = now() ${where}`)).toContain("drop_cases_ly_do_khac_co_chu");
    expect(await hong(`update drop_cases set trang_thai = 'da_dong', viec = 'hoan_tat', ket_qua = 'qua_ban', dong_luc = now() ${where}`)).toBeNull();
  });

  it("khoá công khai không đọc, không ghi; máy chủ không xoá", async () => {
    for (const p of ["select", "insert", "update", "delete"]) {
      expect(await quyen("anon", p)).toBe(false);
      expect(await quyen("authenticated", p)).toBe(false);
      expect(await quyen("service_role", p)).toBe(p !== "delete");
    }
  });

  it("loại thư và loại nhật ký được nối thêm, loại cũ vẫn ghi được, loại lạ vẫn bị chặn", async () => {
    expect(await hong("insert into outbound_emails values ('drop_case_assigned'), ('bao_loi_hoi_lai'), ('staff_invite')")).toBeNull();
    expect(await hong("insert into admin_audit_log values ('drop_case_update'), ('cancel_match'), ('mentoring_issue_update')")).toBeNull();
    expect(await hong("insert into outbound_emails values ('la')")).toContain("outbound_emails_kind_check");
  });

  it("dán lại lần hai vẫn chạy, không mất dữ liệu", async () => {
    await db.exec(SQL);
    expect((await db.query<{ n: number }>("select count(*)::int as n from drop_cases")).rows[0].n).toBe(1);
  });
});
