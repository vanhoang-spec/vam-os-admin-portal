/** Migration 20261226150000_cross_gui_mail.sql chạy THẬT trên PostgreSQL (PGlite): chống gửi trùng, đủ thư mới "Đã gửi mail". */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const read = (name: string) => readFileSync(path.resolve("supabase/migrations", name), "utf8");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SEASON = uuid(12);
const ADMIN = uuid(101);
const CORE = uuid(102);
const OUTSIDER = uuid(103);

let db: PGlite;
let seq = 1000;
let group: string;
let mentor: string;
let mentees: string[];

const rows = async <T = Record<string, any>,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
/** Chạy như máy chủ thật: vai service_role. */
async function call<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  await db.exec("set role service_role");
  try {
    return (await db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0].r;
  } finally {
    await db.exec("reset role");
  }
}
const state = async () => (await rows("select status, first_mail_at, sent_at, updated_at::text as version from cross_groups where id = $1", [group]))[0];
async function claim(role: "mentee" | "mentor", registration: string, expected: string | null = null, over: { actor?: string; version?: string } = {}) {
  return call<{ id: string; email: string }>("vam_cross_mail_claim($1,$2,$3::timestamptz,$4,$5,$6,'Tiêu đề')", [over.actor ?? CORE, group, over.version ?? (await state()).version, role, registration, expected]);
}
const finish = (id: string, sent = true) => call<string | null>("vam_cross_mail_finish($1,$2,$3)", [id, sent, sent ? null : "hộp thư hỏng"]);
async function send(role: "mentee" | "mentor", registration: string, sent = true, expected: string | null = null) {
  const mail = await claim(role, registration, expected);
  await finish(mail.id, sent);
  return mail.id;
}
async function newMentee() {
  const id = uuid(++seq);
  await db.query("insert into cross_mentee_registrations(id, season_id, full_name, email) values ($1, $2, $3, $4)", [id, SEASON, `Mentee ${seq}`, `m${seq}@example.test`]);
  return id;
}
const change = (add: string[], remove: string[]) => call("vam_cross_change_members($1,$2,$3,$4,'lý do')", [CORE, group, add, remove]);
const logs = async () => (await rows<{ action: string }>("select action from cross_group_logs where group_id = $1 order by id", [group])).map((r) => r.action);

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
    create table outbound_emails(id uuid primary key default gen_random_uuid(), kind text not null, related_table text, related_id uuid, status text,
      constraint outbound_emails_kind_check check (kind in ('general_announcement', 'mentor_mentee_package')));
    create function vam084_operator_for_season(p_actor uuid, p_season_id uuid) returns boolean language sql stable set search_path to '' as $f$
      select exists (select 1 from public.admin_users where id = p_actor and role in ('admin', 'core_team'))
    $f$;
    grant select on seasons, people, admin_users, custom_form_responses, matches, outbound_emails to service_role;
    insert into seasons values ('${SEASON}', 'UEHM-S12');
    insert into admin_users values ('${ADMIN}', 'a@example.test', 'Admin', 'admin', 'active'),
      ('${CORE}', 'c@example.test', 'Core', 'core_team', 'active'), ('${OUTSIDER}', 'o@example.test', 'Ngoài', 'support_team', 'active');
  `);
  await db.exec(read("20261222090000_cross_mentoring.sql"));
  await db.exec(read("20261226090000_cross_luu_nhom.sql"));
  await db.exec(read("20261226150000_cross_gui_mail.sql"));
}, 60_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("delete from cross_group_mails; delete from cross_group_members; delete from cross_groups; delete from cross_mail_templates; delete from outbound_emails;");
  mentees = [await newMentee(), await newMentee()];
  mentor = uuid(++seq);
  await db.query("insert into cross_mentor_registrations(id, season_id, full_name, email, max_groups_per_month) values ($1, $2, 'Mentor', $3, 2)", [mentor, SEASON, `r${seq}@example.test`]);
  group = (await call<{ id: string }>("vam_cross_save_group($1,$2,null,$3,'{}',null,null,true,'Nhân sự',true,$4,false,true)", [CORE, SEASON, mentees, mentor])).id;
});

describe("đủ thư mới Đã gửi mail", () => {
  it("thư đầu ghi first_mail_at, thư cuối chuyển trạng thái; mỗi thư một dòng lịch sử", async () => {
    await send("mentee", mentees[0]);
    expect(await state()).toMatchObject({ status: "finalized", sent_at: null });
    expect((await state()).first_mail_at).not.toBeNull();
    await send("mentor", mentor);
    expect((await state()).status).toBe("finalized");
    await send("mentee", mentees[1]);
    expect(await state()).toMatchObject({ status: "sent" });
    expect((await state()).sent_at).not.toBeNull();
    expect((await logs()).slice(-4)).toEqual(["mail_sent", "mail_sent", "mail_sent", "mail_complete"]);
  });

  it("thư lỗi: không tính, nhóm chưa có thư nào đi thì vẫn xóa được; gửi lại riêng người đó thì đủ", async () => {
    await send("mentee", mentees[0], false);
    expect(await state()).toMatchObject({ status: "finalized", first_mail_at: null });
    await send("mentor", mentor);
    await send("mentee", mentees[1]);
    expect((await state()).status).toBe("finalized");
    await expect(call("vam_cross_delete_group($1,$2)", [CORE, group])).rejects.toThrow(/CROSS_BAD_STATUS/);
    await send("mentee", mentees[0]);
    expect((await state()).status).toBe("sent");
    const [log] = await rows("select note from cross_group_logs where group_id = $1 and action = 'mail_failed'", [group]);
    expect(log.note).toMatch(/^Mentee Mentee \d+ \(m\d+@example\.test\): hộp thư hỏng$/);
  });

  it("bỏ người bị lỗi thì nhóm đủ thư; đổi bằng người mới thì chưa", async () => {
    await send("mentor", mentor);
    await send("mentee", mentees[0]);
    const fresh = await newMentee();
    await change([fresh], [mentees[1]]);
    expect((await state()).status).toBe("finalized");
    await change([], [fresh]);
    expect((await state()).status).toBe("sent");
  });
});

describe("chống gửi trùng", () => {
  it("đang gửi thì lượt khác bị chặn; gửi xong thì người còn thấy bản cũ bị chặn", async () => {
    const first = await claim("mentee", mentees[0]);
    await expect(claim("mentee", mentees[0])).rejects.toThrow(/CROSS_MAIL_SENDING/);
    await finish(first.id);
    await expect(claim("mentee", mentees[0])).rejects.toThrow(/CROSS_MAIL_ALREADY/);
    // Gửi lại có chủ ý: đang thấy đúng lá thư gần nhất. Bấm hai lần thì lần sau dừng.
    await send("mentee", mentees[0], true, first.id);
    await expect(claim("mentee", mentees[0], first.id)).rejects.toThrow(/CROSS_MAIL_ALREADY/);
  });

  it("không rõ kết quả: người còn thấy bản cũ bị chặn, gửi lại có chủ ý thì được; nhóm không xóa được nữa", async () => {
    const first = await claim("mentee", mentees[0]);
    await call("vam_cross_mail_finish($1,false,'hết giờ chờ',true)", [first.id]);
    expect(await rows("select status, uncertain from cross_group_mails")).toEqual([{ status: "failed", uncertain: true }]);
    expect(await state()).toMatchObject({ status: "finalized" });
    await expect(call("vam_cross_delete_group($1,$2)", [CORE, group])).rejects.toThrow(/CROSS_BAD_STATUS/);
    await expect(claim("mentee", mentees[0])).rejects.toThrow(/CROSS_MAIL_ALREADY/);
    // Lần gửi lại hỏng hẳn không xoá nghi vấn của lần đầu.
    await send("mentee", mentees[0], false, first.id);
    await expect(claim("mentee", mentees[0])).rejects.toThrow(/CROSS_MAIL_ALREADY/);
    await send("mentee", mentees[0], true, first.id);
    await send("mentee", mentees[1]);
    await send("mentor", mentor);
    expect((await state()).status).toBe("sent");
  });

  it("chốt kết quả hai lần không đổi gì", async () => {
    const mail = await claim("mentor", mentor);
    await finish(mail.id);
    expect(await finish(mail.id, false)).toBeNull();
    expect((await rows("select status from cross_group_mails")).map((r) => r.status)).toEqual(["sent"]);
  });

  it("nhóm đổi sau khi xem trước, người ngoài nhóm, người không có quyền, nhóm đã hủy: không nhận chỗ", async () => {
    const { version } = await state();
    const extra = await newMentee();
    await change([extra], []);
    await expect(claim("mentee", mentees[0], null, { version })).rejects.toThrow(/CROSS_MAIL_STALE/);
    await expect(claim("mentee", await newMentee())).rejects.toThrow(/CROSS_MAIL_RECIPIENT/);
    await expect(claim("mentee", mentor)).rejects.toThrow(/CROSS_MAIL_RECIPIENT/);
    await expect(claim("mentee", mentees[0], null, { actor: OUTSIDER })).rejects.toThrow(/CROSS_FORBIDDEN/);
    await send("mentor", mentor);
    await call("vam_cross_cancel_group($1,$2,'x',true)", [CORE, group]);
    await expect(claim("mentor", mentor)).rejects.toThrow(/CROSS_BAD_STATUS/);
    expect(await rows("select 1 from cross_group_mails")).toHaveLength(1);
  });
});

describe("thư đang trên đường đi", () => {
  it("không xóa, đổi thành viên, đổi lĩnh vực, đổi Mentor, hủy", async () => {
    await send("mentee", mentees[0], false);
    const mail = await claim("mentee", mentees[0]);
    await expect(call("vam_cross_delete_group($1,$2)", [CORE, group])).rejects.toThrow(/CROSS_MAIL_SENDING/);
    await expect(call("vam_cross_set_field($1,$2,'Kế toán – Kiểm toán')", [CORE, group])).rejects.toThrow(/CROSS_MAIL_SENDING/);
    await expect(change([await newMentee()], [])).rejects.toThrow(/CROSS_MAIL_SENDING/);
    await expect(change([], [mentees[1]])).rejects.toThrow(/CROSS_MAIL_SENDING/);
    await finish(mail.id, false);
    await call("vam_cross_delete_group($1,$2)", [CORE, group]);
    expect(await rows("select 1 from cross_groups")).toHaveLength(0);
    expect(await rows("select 1 from cross_group_mails where group_id = $1", [group])).toHaveLength(2);
  });

  it("lượt gửi chết: quá 10 phút thì tra sổ thư, đã đi thì ghi nhận, không thì lỗi không rõ kết quả; mới thì để yên", async () => {
    const [a, b, c] = [await claim("mentee", mentees[0]), await claim("mentee", mentees[1]), await claim("mentor", mentor)];
    await db.query("update cross_group_mails set created_at = now() - interval '11 minutes' where id in ($1, $2)", [a.id, b.id]);
    await db.query("insert into outbound_emails(kind, related_table, related_id, status) values ('cross_group_mentee', 'cross_group_mails', $1, 'sent'), ('cross_group_mentee', 'cross_group_mails', $2, 'failed')", [a.id, b.id]);
    expect(await call("vam_cross_mail_recover($1)", [[group]])).toBe(2);
    const status = Object.fromEntries((await rows("select id, status, uncertain from cross_group_mails")).map((r) => [r.id, [r.status, r.uncertain]]));
    expect(status).toEqual({ [a.id]: ["sent", false], [b.id]: ["failed", true], [c.id]: ["sending", false] });
    expect((await state()).first_mail_at).not.toBeNull();
  });
});

describe("mẫu mail và ràng buộc", () => {
  const save = (actor: string, version: number) => call<number>("vam_cross_set_mail_template($1,'mentee','T','N',$2)", [actor, version]);
  it("chỉ Admin sửa; người sửa sau trên bản cũ bị chặn", async () => {
    await expect(save(CORE, 0)).rejects.toThrow(/CROSS_FORBIDDEN/);
    expect(await save(ADMIN, 0)).toBe(1);
    await expect(save(ADMIN, 0)).rejects.toThrow(/CROSS_TEMPLATE_CHANGED/);
    expect(await save(ADMIN, 1)).toBe(2);
  });

  it("loại thư cũ giữ nguyên, loại lạ vẫn bị chặn; chạy lại migration không sao", async () => {
    await db.exec(read("20261226150000_cross_gui_mail.sql"));
    await db.exec("insert into outbound_emails(kind) values ('general_announcement'), ('mentor_mentee_package'), ('cross_group_mentor')");
    await expect(db.exec("insert into outbound_emails(kind) values ('la')")).rejects.toThrow(/kind_check/);
  });
});
