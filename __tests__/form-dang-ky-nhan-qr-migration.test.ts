/**
 * Migration 20261227180000_form_dang_ky_nhan_qr.sql chạy THẬT trên PostgreSQL (PGlite), sau ba migration form ↔ sự
 * kiện. VAM00065: đăng ký + Confirm trong một giao dịch, và trần 300 trường.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { CUSTOM_FORM_LIMITS } from "@/lib/custom-form-core";
import { offlineDb } from "./support/offline-postgres";

const read = (f: string) => readFileSync(path.resolve("supabase/migrations", f), "utf8").replace(/\r/g, "");
const SQL = read("20261227180000_form_dang_ky_nhan_qr.sql");

let db: PGlite;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
type R = { status: string; id?: string; registration_status?: string; confirmed?: boolean };

async function call(fn: string, eventId: string, formId: string, email: string, limit: number | null = null): Promise<R> {
  await db.exec("set role service_role");
  try {
    return (await one<{ r: R }>(`select public.${fn}($1, $2, $3, $4) as r`, [eventId, formId, limit, JSON.stringify({ email, full_name: "Bạn A", consent_given: true })])).r;
  } finally {
    await db.exec("reset role");
  }
}
const QR = "vam_custom_form_event_register_qr";
const newForm = async (type = "registration_qr") => (await one<{ id: string }>("insert into custom_forms(title, event_link_type) values ('F', $1) returning id", [type])).id;
const newEvent = async (cfg: { cap?: number; basis?: string; waitlist?: boolean; approval?: boolean; status?: string } = {}) =>
  (
    await one<{ id: string }>(
      `insert into events(status, capacity_limit_enabled, capacity_limit, waitlist_enabled, approval_required, capacity_basis)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [cfg.status ?? "active", cfg.cap !== undefined, cfg.cap ?? null, cfg.waitlist ?? false, cfg.approval ?? false, cfg.basis ?? "registration"]
    )
  ).id;
const regs = async (eventId: string) =>
  (await db.query<any>("select id, email, registration_status, event_confirmed_at, event_confirm_form_id, custom_form_id from event_registrations where event_id = $1 order by email", [eventId])).rows;

beforeAll(async () => {
  db = await offlineDb();
  await db.exec("reset role");
  await db.exec(`
    create table outbound_emails(id uuid primary key default gen_random_uuid(), kind text not null,
      constraint outbound_emails_kind_check check (kind = any (array['mentee_session_invite'::text, 'mentee_exemption_confirm'::text])));
    create table events(id uuid primary key default gen_random_uuid(), status text default 'active',
      capacity_limit_enabled boolean default false, capacity_limit integer, waitlist_enabled boolean default false,
      approval_required boolean default false);
    create table event_registrations(id uuid primary key default gen_random_uuid(),
      event_id uuid not null references events(id) on delete cascade, full_name text not null, email text not null,
      phone text, consent_given boolean not null default false, registration_status text not null default 'registered',
      attendance_status text not null default 'pending', created_at timestamptz not null default now(), updated_at timestamptz);
    create unique index event_registrations_event_lower_email_active_uidx
      on event_registrations(event_id, lower(email)) where registration_status <> 'cancelled';
    grant select, insert, update on events, event_registrations to service_role;
  `);
  for (const f of ["20261015200000_form_tuy_chinh.sql", "20261030120000_form_su_kien.sql", "20261203130000_form_confirm_su_kien.sql"]) await db.exec(read(f));
  await db.exec(SQL);
  await db.exec(SQL); // dán lại lần hai không sao
  await db.exec("reset role");
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("đăng ký + Confirm một bước", () => {
  it("đăng ký mới → registered và Đã Confirm bởi chính form này", async () => {
    const [ev, form] = [await newEvent(), await newForm()];
    expect(await call(QR, ev, form, " An@Gmail.com ")).toMatchObject({ status: "inserted", registration_status: "registered", confirmed: true });
    const rows = await regs(ev);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "an@gmail.com", custom_form_id: form, event_confirm_form_id: form });
    expect(rows[0].event_confirmed_at).toBeTruthy();
  });

  it("đủ sức chứa theo Confirm → event_full và KHÔNG để lại đăng ký vừa ghi", async () => {
    const [ev, form] = [await newEvent({ cap: 1, basis: "confirm" }), await newForm()];
    expect((await call(QR, ev, form, "a@x.test")).status).toBe("inserted");
    expect(await call(QR, ev, form, "b@x.test")).toEqual({ status: "event_full" });
    expect((await regs(ev)).map((r: any) => r.email)).toEqual(["a@x.test"]);
  });

  it("đủ sức chứa theo Đăng ký, giới hạn riêng của form, sự kiện đã huỷ → từ chối như form Đăng ký", async () => {
    const form = await newForm();
    const full = await newEvent({ cap: 1 });
    await call(QR, full, form, "a@x.test");
    expect((await call(QR, full, form, "b@x.test")).status).toBe("event_full");
    const limited = await newEvent();
    await call(QR, limited, form, "a@x.test", 1);
    expect((await call(QR, limited, form, "b@x.test", 1)).status).toBe("form_full");
    expect((await call(QR, await newEvent({ status: "cancelled" }), form, "a@x.test")).status).toBe("event_closed");
  });

  it("cần duyệt hoặc vào danh sách chờ → ghi đăng ký, chưa Confirm", async () => {
    const form = await newForm();
    const approval = await newEvent({ approval: true });
    expect(await call(QR, approval, form, "a@x.test")).toMatchObject({ status: "inserted", registration_status: "pending_review", confirmed: false });
    const waitlist = await newEvent({ cap: 1, waitlist: true });
    await call(QR, waitlist, form, "a@x.test");
    expect(await call(QR, waitlist, form, "b@x.test")).toMatchObject({ registration_status: "waitlisted", confirmed: false });
    expect((await regs(approval))[0].event_confirmed_at).toBeNull();
    expect((await regs(waitlist))[1].event_confirmed_at).toBeNull();
  });

  it("email đã đăng ký từ trước → existing, KHÔNG Confirm (máy chủ so họ tên trước)", async () => {
    const [ev, form] = [await newEvent(), await newForm()];
    await call("vam_custom_form_event_register", ev, await newForm("registration"), "a@x.test");
    expect((await call(QR, ev, form, "a@x.test")).status).toBe("existing");
    expect((await regs(ev))[0].event_confirmed_at).toBeNull();
  });

  it("form Đăng ký cũ vẫn không tự Confirm", async () => {
    const ev = await newEvent();
    await call("vam_custom_form_event_register", ev, await newForm("registration"), "a@x.test");
    expect((await regs(ev))[0].event_confirmed_at).toBeNull();
  });

  it("anon / authenticated không gọi được hàm", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect((await one<{ ok: boolean }>("select has_function_privilege($1, 'public.vam_custom_form_event_register_qr(uuid,uuid,integer,jsonb)', 'execute') as ok", [role])).ok).toBe(false);
    }
  });
});

describe("ràng buộc của custom_forms", () => {
  it("nhận đủ ba loại liên kết, chặn loại lạ", async () => {
    for (const type of ["registration", "confirm", "registration_qr"]) expect(await newForm(type)).toBeTruthy();
    await expect(newForm("la")).rejects.toThrow(/event_link_type_check/);
  });

  it("trần số trường trong database trùng với trần của mã", async () => {
    const insert = (n: number) => db.query("insert into custom_forms(title, fields) values ('F', $1)", [JSON.stringify(Array.from({ length: n }, () => ({})))]);
    await insert(CUSTOM_FORM_LIMITS.fields);
    await expect(insert(CUSTOM_FORM_LIMITS.fields + 1)).rejects.toThrow(/fields_check/);
  });
});
