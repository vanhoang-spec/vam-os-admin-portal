/** VAM00057 đợt 2 — migration 20261217200000 chạy thật trên PGlite: lô custom chốt được merge_values; lô Recap giữ nguyên. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { BULK_AUDIENCES } from "@/lib/bulk-mail-core";

const read = (file: string) => readFileSync(path.resolve("supabase/migrations", file), "utf8").replace(/\r/g, "");
const BASE = read("20261106120000_email_batch_recipients.sql");
const EXTERNAL = read("20261109210000_email_batch_recipients_external.sql");
const PREV = read("20261120150000_nhom_mentee_chua_recap.sql");
const SQL = read("20261130150000_mail_thong_bao_recap.sql");

function widenBlock(file: string): string {
  const match = /do \$(\w+_widen)\$[\s\S]*?\$\1\$;/.exec(read(file));
  if (!match) throw new Error(`không thấy khối nới ràng buộc trong ${file}`);
  return match[0];
}

const SEASON = "00000000-0000-4000-8000-000000000001";
const PERSON = "00000000-0000-4000-8000-000000000003";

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

const customBatch = async () =>
  (
    await one<{ id: string }>(
      "insert into email_batches(season_id, kind, audience) values ($1, 'general_announcement', 'custom') returning id",
      [SEASON]
    )
  ).id;

const insertSql =
  "insert into email_batch_recipients(batch_id, position, relation_table, relation_id, email, full_name, role) values ($1, $2, $3, $4, $5, $6, $7)";

async function setup(withExternal = true) {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table seasons(id uuid primary key, code text);
    create table admin_users(id uuid primary key, email text);
    create table events(id uuid primary key);
    create table outbound_emails(id uuid primary key default gen_random_uuid(), kind text not null,
      constraint outbound_emails_kind_check check (kind = any (array['mentor_confirmation_link'::text, 'mentee_application_confirmation'::text,
        'mentor_application_confirmation'::text, 'review_batch_assigned'::text, 'interview_scheduled'::text,
        'reviewer_invite'::text, 'interview_round_invite'::text])));
    create function set_updated_at() returns trigger language plpgsql as $f$ begin new.updated_at = now(); return new; end $f$;
    grant usage on schema public to service_role;
  `);
  await db.exec(read("20260909150000_email_templates_and_batches.sql"));
  await db.exec(read("20260910090000_email_batches_audience.sql"));
  await db.exec(read("20260913210000_email_batches_audience_groups.sql"));
  for (const file of [
    "20261007234500_nhom_nhan_thu_mentee_rot_ho_so.sql",
    "20261008180000_thu_rut_loi_moi_pv.sql",
    "20261024120000_nhom_thu_mentee_rot_phong_van.sql"
  ]) {
    await db.exec(widenBlock(file));
  }
  await db.exec(`insert into seasons values ('${SEASON}', 'UEHM-S12'); insert into events values ('${EVENT}');`);
  await db.exec(BASE);
  await db.exec("reset role");
  if (withExternal) {
    await db.exec(EXTERNAL);
    await db.exec("reset role");
  }
  // Một dòng đã chốt TRƯỚC migration — phải còn nguyên sau đó.
  const before = await customBatch();
  await db.query(insertSql, [before, 0, "people", PERSON, "cu@x.org", "Người Cũ", "mentor"]);
}

const EVENT = "00000000-0000-4000-8000-000000000002";
const RECAP = "mentee_no_recap_month";

const NOTICE = "mentee_recap_notice";

async function batchFor(audience: string, month: string | null = null): Promise<string> {
  return (
    await one<{ id: string }>(
      "insert into email_batches(season_id, kind, audience, audience_event_id, audience_month) values ($1, 'general_announcement', $2, $3, $4) returning id",
      [SEASON, audience, audience === "event" ? EVENT : null, month]
    )
  ).id;
}


const insert = (batch: string, values: unknown) =>
  db.query(
    "insert into email_batch_recipients(batch_id, position, relation_table, relation_id, email, full_name, role, merge_values) values ($1, 0, 'people', $2, 'a@x.org', 'A', 'mentee', $3)",
    [batch, PERSON, values === null ? null : JSON.stringify(values)]
  );
const GOOD = { so_recap: 0, tu_ngay: "2026-11-01", den_ngay: "2026-11-30" };
const NEW = read("20261217210000_mail_merge_values_tuy_chinh.sql");
const HO_SO = "00000000-0000-4000-8000-0000000000aa";
const MENTOR_ROW = { ...GOOD, tong_hop_recap: [] };

describe("migration merge_values cho Danh sách tùy chỉnh", () => {
  beforeAll(async () => {
    await setup();
    await expect(db.exec(NEW)).rejects.toThrow(/PREREQ_MISSING/);
    await db.exec("rollback");
    await db.exec(PREV);
    await db.exec(SQL);
    // Dòng recap chốt TRƯỚC migration mới — phải còn nguyên.
    await insert(await batchFor(NOTICE), GOOD);
    await db.exec(NEW);
    await db.exec(NEW); // dán lại vô hại
  }, 120_000);
  afterAll(async () => {
    await db?.close();
  });

  it("không đụng dữ liệu cũ", async () => {
    expect(await one("select merge_values from email_batch_recipients where email = 'cu@x.org'")).toEqual({ merge_values: null });
    expect(await one("select count(*)::int as n from email_batch_recipients where merge_values ? 'so_recap'")).toEqual({ n: 1 });
  });

  it("lô Recap giữ nguyên hành vi: bắt buộc số liệu đúng dạng, dạng tùy chỉnh không thay được", async () => {
    await insert(await batchFor(NOTICE), GOOD);
    await insert(await batchFor(NOTICE), MENTOR_ROW);
    for (const bad of [
      null,
      {},
      { ...GOOD, so_recap: "1" },
      { ...GOOD, so_recap: -1 },
      { ...GOOD, tu_ngay: "01/11/2026" },
      { ...GOOD, tu_ngay: "2026-12-01" },
      { tu_file: { ten_to_chuc: "ABC" } },
      { ho_so: HO_SO }
    ])
      await expect(insert(await batchFor(NOTICE), bad)).rejects.toThrow();
  });

  it("lô custom: trống như cũ, hoặc dạng {tu_file, ho_so} hợp lệ", async () => {
    await insert(await batchFor("custom"), null);
    await insert(await batchFor("custom"), { tu_file: { ten_to_chuc: "Công ty ABC", xung_ho: "Chị" } });
    await insert(await batchFor("custom"), { ho_so: HO_SO });
    await insert(await batchFor("custom"), { tu_file: { gioi_tinh: "Nữ" }, ho_so: HO_SO });
    for (const bad of [
      {},
      GOOD,
      { tu_file: {} },
      { tu_file: { ten_to_chuc: 1 } },
      { tu_file: { "Ten To Chuc": "x" } },
      { tu_file: { ten_to_chuc: "<b>x</b>" } },
      { tu_file: { ten_to_chuc: "x".repeat(201) } },
      { ho_so: "khong-phai-uuid" },
      { tu_file: { a: "x" }, khac: 1 }
    ])
      await expect(insert(await batchFor("custom"), bad)).rejects.toThrow();
  });

  it("nhóm khác vẫn không mang merge_values", async () => {
    await insert(await batchFor(RECAP, "2026-11"), null);
    await expect(insert(await batchFor(RECAP, "2026-11"), { tu_file: { a: "x" } })).rejects.toThrow();
    await expect(insert(await batchFor("mentee"), null)).rejects.toThrow();
  });

  it("hàm báo đã áp: chỉ service_role gọi được", async () => {
    expect(await one("select public.email_custom_merge_values_enabled() as v")).toEqual({ v: true });
    expect(await rejected("anon", "select public.email_custom_merge_values_enabled()")).toBe(true);
    expect(await rejected("authenticated", "select public.email_custom_merge_values_enabled()")).toBe(true);
  });
});
