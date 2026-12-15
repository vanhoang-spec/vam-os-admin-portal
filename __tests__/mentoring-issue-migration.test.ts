/**
 * Mentoring issue — migration 20261216090000 chạy THẬT trên PostgreSQL (PGlite). Anh Hoàng 16/12/2026.
 *
 * Điều phải đúng:
 *   - bảng bật RLS; anon và authenticated không đọc, không ghi (khoá công khai nằm sẵn trong mã trang web,
 *     và bảng mang tên người thật cùng lời kể về một người khác);
 *   - máy chủ thêm/sửa nhưng không xoá;
 *   - ràng buộc: vai lạ, tên rỗng, không chọn vấn đề, mã vấn đề sai hình dạng, chọn "Nội dung khác" mà
 *     không có chữ lẫn bản thu, trạng thái lạ → từ chối;
 *   - mã vấn đề MỚI (đúng hình dạng) ghi được mà không cần sửa migration (nhieu_lan_huy, 16/12/2026);
 *   - loại thao tác mentoring_issue_update được NỐI THÊM vào sổ thao tác quản trị, loại cũ vẫn ghi được;
 *   - dán lại lần hai vẫn chạy, không mất dữ liệu.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(path.resolve("supabase/migrations/20261216090000_mentoring_issue_reports.sql"), "utf8").replace(/\r/g, "");
const ADMIN = "11111111-1111-4111-8111-111111111111";
const SEASON = "22222222-2222-4222-8222-222222222222";

let db: PGlite;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

async function rejected(role: string, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query(sql, params);
    return false;
  } catch {
    return true;
  } finally {
    await db.exec("rollback");
    await db.exec("reset role");
  }
}

const INSERT = `insert into mentoring_issue_reports(season_id, vai_nguoi_bao, ten_nguoi_bao, ten_doi_phuong, van_de, noi_dung_khac, noi_dung_khac_am_thanh)
  values ($1, $2, $3, $4, $5, $6, $7) returning id`;
const hopLe = (over: Partial<Record<"vai" | "ten" | "doi" | "vanDe" | "khac" | "am", unknown>> = {}) => [
  SEASON,
  over.vai ?? "mentor",
  over.ten ?? "Nguyễn Văn A",
  over.doi ?? "Trần Thị B",
  over.vanDe ?? ["chua_lien_he"],
  over.khac ?? null,
  over.am ?? null
];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    create table seasons(id uuid primary key, code text);
    insert into seasons values ('${SEASON}', 'S12');
    create table admin_users(id uuid primary key, email text, full_name text, status text, role text);
    insert into admin_users values ('${ADMIN}', 'btc@example.test', 'BTC', 'active', 'core_team');
    -- Sổ thao tác như production: danh sách đóng đã có sẵn vài loại — migration phải NỐI THÊM.
    create table admin_audit_log(id uuid primary key default gen_random_uuid(), actor_admin_user_id uuid, action_type text not null,
      target_admin_user_id uuid, before_data jsonb, after_data jsonb,
      constraint admin_audit_log_action_type_check check (action_type = any (array['update_mentor_profile'::text, 'delete_person'::text])));
  `);
  await db.exec(SQL);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("migration 20261216090000 — mentoring issue", () => {
  it("bật RLS; mặc định trạng thái 'moi', gui_luc tự điền", async () => {
    expect((await one<{ rls: boolean }>("select relrowsecurity as rls from pg_class where oid = 'public.mentoring_issue_reports'::regclass"))!.rls).toBe(true);
    await db.exec("set role service_role");
    const row = await one<{ id: string }>(INSERT, hopLe());
    await db.exec("reset role");
    const r = await one<{ trang_thai: string; co_gio: boolean }>("select trang_thai, gui_luc is not null as co_gio from mentoring_issue_reports where id = $1", [row!.id]);
    expect(r).toEqual({ trang_thai: "moi", co_gio: true });
  });

  it("anon và authenticated: không đọc, không ghi, không sửa", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await rejected(role, "select * from mentoring_issue_reports")).toBe(true);
      expect(await rejected(role, INSERT, hopLe())).toBe(true);
      expect(await rejected(role, "update mentoring_issue_reports set trang_thai = 'da_xu_ly'")).toBe(true);
    }
  });

  it("máy chủ: thêm, sửa được nhưng không xoá", async () => {
    expect(await rejected("service_role", INSERT, hopLe())).toBe(false);
    expect(await rejected("service_role", "update mentoring_issue_reports set trang_thai = 'dang_xu_ly'")).toBe(false);
    expect(await rejected("service_role", "delete from mentoring_issue_reports")).toBe(true);
  });

  it("ràng buộc từ chối: vai lạ, tên rỗng, không vấn đề, mã sai hình dạng, Nội dung khác rỗng, trạng thái lạ", async () => {
    expect(await rejected("service_role", INSERT, hopLe({ vai: "admin" }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ ten: "  " }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ doi: "x" }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: [] }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: ["Chua lien he"] }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: ["chua_lien_he", "x;drop"] }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: ["noi_dung_khac"], khac: "   " }))).toBe(true);
    expect(await rejected("service_role", INSERT, hopLe({ ten: "a".repeat(121) }))).toBe(true);
    expect(await rejected("service_role", "update mentoring_issue_reports set trang_thai = 'xong'")).toBe(true);
  });

  it("Nội dung khác có chữ HOẶC bản thu thì ghi được; mã mới đúng hình dạng (nhieu_lan_huy) ghi được", async () => {
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: ["noi_dung_khac"], khac: "Mentee đi nước ngoài" }))).toBe(false);
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: ["noi_dung_khac"], am: "0123456789abcdef/x" }))).toBe(false);
    expect(await rejected("service_role", INSERT, hopLe({ vanDe: ["nhieu_lan_huy", "noi_dung_khac"], khac: "Huỷ 3 lần" }))).toBe(false);
  });

  it("loại thao tác mentoring_issue_update được nối thêm; loại cũ vẫn ghi; loại lạ vẫn bị chặn", async () => {
    await db.query("insert into admin_audit_log(action_type) values ('mentoring_issue_update'), ('update_mentor_profile'), ('delete_person')");
    await expect(db.query("insert into admin_audit_log(action_type) values ('loai_la')")).rejects.toThrow();
  });

  it("sổ link tải bản thu: RLS bật; anon/authenticated không đọc, không ghi; máy chủ thêm/sửa, không xoá; path duy nhất", async () => {
    expect((await one<{ rls: boolean }>("select relrowsecurity as rls from pg_class where oid = 'public.mentoring_issue_audio_links'::regclass"))!.rls).toBe(true);
    const INS = "insert into mentoring_issue_audio_links(ip_bam, path) values ($1, $2)";
    for (const role of ["anon", "authenticated"]) {
      expect(await rejected(role, "select * from mentoring_issue_audio_links")).toBe(true);
      expect(await rejected(role, INS, ["0123456789abcdef", `0123456789abcdef/${role}`])).toBe(true);
      expect(await rejected(role, "update mentoring_issue_audio_links set da_don_luc = now()")).toBe(true);
    }
    expect(await rejected("service_role", INS, ["0123456789abcdef", "0123456789abcdef/a"])).toBe(false);
    await db.exec("set role service_role");
    await db.query(INS, ["0123456789abcdef", "0123456789abcdef/b"]);
    await db.exec("reset role");
    expect(await rejected("service_role", INS, ["fedcba9876543210", "0123456789abcdef/b"])).toBe(true);
    expect(await rejected("service_role", "update mentoring_issue_audio_links set da_don_luc = now()")).toBe(false);
    expect(await rejected("service_role", "delete from mentoring_issue_audio_links")).toBe(true);
    const idx = await db.query<{ n: string }>("select indexname as n from pg_indexes where tablename = 'mentoring_issue_audio_links' order by 1");
    expect(idx.rows.map((r) => r.n)).toEqual(expect.arrayContaining(["mentoring_issue_audio_links_cap_luc_idx", "mentoring_issue_audio_links_ip_idx"]));
  });

  it("nối loại thao tác: định nghĩa dạng lạ (đếm nháy không khớp) → migration DỪNG, không viết đè ràng buộc", async () => {
    const lab = new PGlite();
    try {
      await lab.exec(`
        create role anon; create role authenticated; create role service_role bypassrls;
        create table seasons(id uuid primary key); create table admin_users(id uuid primary key);
        create table admin_audit_log(id uuid primary key default gen_random_uuid(), action_type text not null,
          constraint admin_audit_log_action_type_check check (action_type = any (array['a''b'::text, 'c'::text])));
      `);
      await expect(lab.exec(SQL)).rejects.toThrow(/SCHEMA_CONTRACT_VIOLATION/);
      const def = (await lab.query<{ d: string }>("select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'admin_audit_log_action_type_check'")).rows[0]!.d;
      expect(def).not.toMatch(/mentoring_issue_update/);
    } finally {
      await lab.close();
    }
  }, 120_000);

  it("dán lại lần hai vẫn chạy, không mất dữ liệu", async () => {
    const before = (await one<{ n: number }>("select count(*)::int as n from mentoring_issue_reports"))!.n;
    await db.exec(SQL);
    expect((await one<{ n: number }>("select count(*)::int as n from mentoring_issue_reports"))!.n).toBe(before);
    const def = (await one<{ d: string }>("select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'admin_audit_log_action_type_check'"))!.d;
    expect(def.match(/mentoring_issue_update/g)).toHaveLength(1);
  });
});
