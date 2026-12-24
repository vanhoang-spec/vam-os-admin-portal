/**
 * Migration 20261224090000_cross_nhan_dang_ky.sql, chạy THẬT trên PostgreSQL (PGlite) sau migration giai đoạn 1, gọi
 * bằng role service_role. Dữ liệu đi qua đúng đường của máy chủ: hai form thật (câu hỏi chép từ production 24/12/2026)
 * → buildCrossRegistration → vam_cross_submit_registration.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { buildCrossRegistration, type CrossFormRole } from "@/lib/cross-form-core";
import { crossProfileState, crossRegistrationState, type CrossGroupStatus } from "@/lib/cross-mentoring-core";
import { MENTEE_FIELDS, MENTOR_FIELDS, menteeAnswers, mentorAnswers } from "./support/cross-forms";

const read = (name: string) => readFileSync(path.resolve("supabase/migrations", name), "utf8");
const SQL = read("20261224090000_cross_nhan_dang_ky.sql");
const MENTEE_FORM = "ea53c9be-75c4-4c1b-9587-7ccef8dc1909";
const MENTOR_FORM = "11531c8a-63aa-4988-84bf-a620b2713ada";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S11 = uuid(11);
const S12 = uuid(12);
const PERSON = uuid(21);
const OTHER_FORM = uuid(31);

let db: PGlite;
const rows = async <T = Record<string, any>,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

async function submit(role: CrossFormRole, answers: Record<string, string | string[]>, over: { form?: string; ip?: string | null } = {}) {
  const fields = role === "mentee" ? MENTEE_FIELDS : MENTOR_FIELDS;
  await db.exec("set role service_role");
  try {
    const { rows: out } = await db.query<{ r: { status: string } }>("select public.vam_cross_submit_registration($1, $2, now(), $3, $4) as r", [
      over.form ?? (role === "mentee" ? MENTEE_FORM : MENTOR_FORM),
      answers,
      buildCrossRegistration(fields, answers, { role, map: {} }),
      over.ip === undefined ? "ip-1" : over.ip
    ]);
    return out[0].r.status;
  } finally {
    await db.exec("reset role");
  }
}
const requireMatch = (on: boolean) => db.query("update custom_forms set cross_match_profile = $1", [on]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create table seasons(id uuid primary key, code text);
    create table people(id uuid primary key, email_primary text not null, phone_primary text, phone_raw text);
    create table admin_users(id uuid primary key, email text, full_name text, role text, status text);
    create table custom_forms(id uuid primary key, status text not null, opens_at timestamptz, closes_at timestamptz,
      one_per_email boolean not null default true, event_id uuid, registration_limit integer);
    create table custom_form_responses(id uuid primary key default gen_random_uuid(), form_id uuid not null references custom_forms(id),
      answers jsonb not null, dedupe_key text, consent_at timestamptz not null, created_at timestamptz not null default now(), updated_at timestamptz);
    create unique index custom_form_responses_dedupe_uniq on custom_form_responses(form_id, dedupe_key) where dedupe_key is not null;
    revoke all on custom_form_responses from service_role;
    grant select, insert on custom_form_responses to service_role;
    grant update (answers, updated_at) on custom_form_responses to service_role;
    create table matches(season_id uuid, mentee_person_id uuid, mentor_person_id uuid, status text);
    create function vam084_operator_for_season(uuid, uuid) returns boolean language sql stable as 'select true';
    insert into seasons values ('${S11}', 'UEHM-S11'), ('${S12}', 'UEHM-S12');
    insert into custom_forms(id, status, one_per_email) values
      ('${MENTEE_FORM}', 'draft', false), ('${MENTOR_FORM}', 'draft', true), ('${OTHER_FORM}', 'published', true);
  `);
  await db.exec(read("20261218090000_sandbox_guard.sql"));
  await db.exec("insert into people values ('" + PERSON + "', 'An.Nguyen@Example.test', '0900 000.001', null)");
  await db.exec(read("20261222090000_cross_mentoring.sql"));
  await db.exec(SQL);
}, 60000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    truncate cross_group_members, cross_groups, cross_mentee_registrations, cross_mentor_registrations, custom_form_responses, cross_form_misses cascade;
    update custom_forms set status = 'published', opens_at = null, closes_at = null, registration_limit = null, cross_match_profile = false;
    update custom_forms set cross_season_id = '${S12}' where cross_role is not null;
  `);
});

describe("migration", () => {
  it("gắn sẵn vai và mùa 12 cho hai form của BTC, form khác để trống; chạy lại không đổi gì", async () => {
    await db.exec(SQL);
    expect(await rows("select id, cross_role, cross_season_id, cross_match_profile, one_per_email from custom_forms order by cross_role nulls last")).toEqual([
      { id: MENTEE_FORM, cross_role: "mentee", cross_season_id: S12, cross_match_profile: false, one_per_email: false },
      { id: MENTOR_FORM, cross_role: "mentor", cross_season_id: S12, cross_match_profile: false, one_per_email: true },
      { id: OTHER_FORM, cross_role: null, cross_season_id: null, cross_match_profile: false, one_per_email: true }
    ]);
  });

  it("form không gắn Cross thì hàm từ chối, không ghi gì", async () => {
    await expect(submit("mentee", menteeAnswers(), { form: OTHER_FORM })).rejects.toThrow(/CROSS_FORM_NOT_LINKED/);
    expect(await rows("select 1 from custom_form_responses")).toEqual([]);
  });

  it("anon không gọi được hàm, không đọc được bảng", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select public.vam_cross_find_person('a', 'b')")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from cross_form_misses")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("mentee", () => {
  it("mỗi lần gửi là một đăng ký, email chữ thường, đủ cột, nối câu trả lời", async () => {
    expect(await submit("mentee", menteeAnswers())).toBe("inserted");
    expect(await submit("mentee", menteeAnswers({ f_m25l4odm: "Nhân sự" }))).toBe("inserted");
    const saved = await rows("select r.*, c.form_id, c.dedupe_key from cross_mentee_registrations r join custom_form_responses c on c.id = r.form_response_id order by r.created_at");
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({
      season_id: S12, form_id: MENTEE_FORM, dedupe_key: null, full_name: "Nguyễn An", email: "an.nguyen@example.test", phone: "0900000001",
      year_of_study: "Năm 2", mentee_code: "MT-01", primary_mentor_name: "Trần Bình", industry: "Marketing – Truyền thông", position: "Brand",
      topics: ["CV và phỏng vấn", "Khác"], topic_other: "Portfolio", problem: "Chưa rõ hướng", goal: "Có lộ trình", level: "Mới bắt đầu tìm hiểu",
      talked_to_primary: "Chưa trao đổi", meeting_format: "Online"
    });
    expect(saved[0].answers[0]).toEqual({ id: "f_y6ut8ahj", label: "Họ và tên", value: "Nguyễn An" });
    expect(saved[1].industry).toBe("Nhân sự");
  });

  it("không tích ô khớp: khớp cả hai thì gắn hồ sơ, lệch một thứ thì Chưa có hồ sơ", async () => {
    await submit("mentee", menteeAnswers({ f_wwzyyv6c: "AN.nguyen@example.TEST", f_gzhhbq1o: "+84 900.000.001" }));
    await submit("mentee", menteeAnswers({ f_gzhhbq1o: "0900000002" }));
    await submit("mentee", menteeAnswers({ f_wwzyyv6c: "khac@example.test" }));
    expect((await rows("select person_id, had_profile from cross_mentee_registrations order by created_at"))).toEqual([
      { person_id: PERSON, had_profile: true },
      { person_id: null, had_profile: false },
      { person_id: null, had_profile: false }
    ]);
    expect(await rows("select 1 from cross_form_misses")).toEqual([]);
  });

  it("có tích: lệch email hay lệch SĐT trả cùng một kết quả và không ghi đăng ký nào", async () => {
    await requireMatch(true);
    expect(await submit("mentee", menteeAnswers({ f_gzhhbq1o: "0900000002" }))).toBe("no_match");
    expect(await submit("mentee", menteeAnswers({ f_wwzyyv6c: "khac@example.test" }))).toBe("no_match");
    expect(await rows("select 1 from custom_form_responses")).toEqual([]);
    expect(await rows("select 1 from cross_mentee_registrations")).toEqual([]);
    expect(await submit("mentee", menteeAnswers())).toBe("inserted");
  });

  it("hồ sơ của khu thử không tính là khớp", async () => {
    await db.exec("update people set is_sandbox = true");
    await submit("mentee", menteeAnswers());
    await db.exec("update people set is_sandbox = false");
    expect(await rows("select person_id from cross_mentee_registrations")).toEqual([{ person_id: null }]);
  });
});

describe("dò email / số điện thoại", () => {
  beforeEach(() => requireMatch(true));

  it("sai 10 lần với một email thì chặn cả lần đúng, dù đổi mạng; hết 1 giờ thì qua", async () => {
    for (let i = 0; i < 10; i++) expect(await submit("mentee", menteeAnswers({ f_gzhhbq1o: `09100000${10 + i}` }), { ip: `ip-${i}` })).toBe("no_match");
    expect(await submit("mentee", menteeAnswers(), { ip: "ip-moi" })).toBe("throttled");
    await db.exec("update cross_form_misses set created_at = now() - interval '61 minutes'");
    expect(await submit("mentee", menteeAnswers(), { ip: "ip-moi" })).toBe("inserted");
  });

  it("sai 20 lần từ một mạng thì chặn mạng đó, mạng khác vẫn gửi được", async () => {
    for (let i = 0; i < 20; i++) await submit("mentee", menteeAnswers({ f_wwzyyv6c: `x${i}@example.test` }));
    expect(await submit("mentee", menteeAnswers())).toBe("throttled");
    expect(await submit("mentee", menteeAnswers(), { ip: "ip-2" })).toBe("inserted");
  });

  it("không giữ email thường, xoá dòng quá 1 ngày", async () => {
    await submit("mentee", menteeAnswers({ f_wwzyyv6c: "khac@example.test" }));
    expect(JSON.stringify(await rows("select * from cross_form_misses"))).not.toContain("khac@");
    await db.exec("update cross_form_misses set created_at = now() - interval '2 days'");
    await submit("mentee", menteeAnswers({ f_wwzyyv6c: "khac2@example.test" }));
    expect(await rows("select 1 from cross_form_misses")).toHaveLength(1);
  });
});

describe("mentor", () => {
  it("gửi lại bằng cùng email thì cập nhật, không thêm dòng", async () => {
    expect(await submit("mentor", mentorAnswers())).toBe("inserted");
    const [before] = await rows("select id, form_response_id, gender, industries, max_groups_per_month, years_experience from cross_mentor_registrations");
    expect(before).toMatchObject({ gender: "female", industries: ["Nhân sự", "Khác"], max_groups_per_month: 1, years_experience: "8" });
    expect(await submit("mentor", mentorAnswers({ f_5yz2iu7x: "AN.NGUYEN@example.test", f_sl2r2utz: "2 nhóm/tháng", f_sumabw1m: "Giám đốc" }))).toBe("updated");
    expect(await rows("select id, form_response_id, max_groups_per_month, job_title from cross_mentor_registrations")).toEqual([
      { id: before.id, form_response_id: before.form_response_id, max_groups_per_month: 2, job_title: "Giám đốc" }
    ]);
    const [response] = await rows("select answers, updated_at from custom_form_responses");
    expect(response.answers.f_sumabw1m).toBe("Giám đốc");
    expect(response.updated_at).not.toBeNull();
  });

  it("gửi lại với số điện thoại mới: giữ hồ sơ đã gắn", async () => {
    await submit("mentor", mentorAnswers());
    await submit("mentor", mentorAnswers({ f_4h4gdmj8: "0900000009" }));
    expect(await rows("select person_id, had_profile, phone from cross_mentor_registrations")).toEqual([{ person_id: PERSON, had_profile: true, phone: "0900000009" }]);
  });

  it("tách theo mùa: cùng email ở form mùa khác là đăng ký khác", async () => {
    await submit("mentor", mentorAnswers());
    await db.query("update custom_forms set cross_role = 'mentor', cross_season_id = $1 where id = $2", [S11, OTHER_FORM]);
    await submit("mentor", mentorAnswers(), { form: OTHER_FORM });
    await db.query("update custom_forms set cross_role = null, cross_season_id = null where id = $1", [OTHER_FORM]);
    expect((await rows("select season_id from cross_mentor_registrations order by season_id")).map((r) => r.season_id)).toEqual([S11, S12]);
  });
});

describe("mở / đóng, giới hạn", () => {
  it("nháp, đã đóng, chưa tới giờ, quá giờ: không ghi", async () => {
    for (const change of ["status = 'draft'", "status = 'closed'", "opens_at = now() + interval '1 hour'", "closes_at = now() - interval '1 hour'"]) {
      await db.exec(`update custom_forms set status = 'published', opens_at = null, closes_at = null; update custom_forms set ${change}`);
      expect(await submit("mentee", menteeAnswers())).toBe("closed");
    }
    expect(await rows("select 1 from custom_form_responses")).toEqual([]);
  });

  it("đủ giới hạn thì từ chối đăng ký mới, mentor cũ vẫn cập nhật được", async () => {
    await db.exec("update custom_forms set registration_limit = 1");
    await submit("mentor", mentorAnswers());
    expect(await submit("mentor", mentorAnswers({ f_5yz2iu7x: "khac@example.test" }))).toBe("full");
    expect(await submit("mentor", mentorAnswers())).toBe("updated");
  });
});

describe("nhãn đăng ký", () => {
  it("cùng kết quả với lib/cross-mentoring-core.ts, kể cả đúng mốc 14 ngày", async () => {
    const now = new Date("2026-12-24T03:00:00Z");
    const day = 86_400_000;
    const cases: Array<{ age: number; group: CrossGroupStatus | null; person: string | null; had: boolean }> = [
      { age: 14 * day, group: null, person: null, had: false },
      { age: 14 * day + 1000, group: null, person: PERSON, had: true },
      { age: 20 * day, group: "draft", person: null, had: true },
      { age: 20 * day, group: "cancelled", person: null, had: false }
    ];
    for (const [i, c] of Array.from(cases.entries())) {
      await db.query(
        "insert into cross_mentee_registrations(id, season_id, person_id, had_profile, full_name, email, submitted_at) values ($1, $2, $3, $4, 'A', 'a@example.test', $5)",
        [uuid(500 + i), S12, c.person, c.had, new Date(now.getTime() - c.age)]
      );
      if (!c.group) continue;
      await db.query("insert into cross_groups(id, code_number, season_id, status, cancelled_at, cancel_reason) values ($1, $2, $3, $4, now(), 'x')", [uuid(600 + i), i + 1, S12, c.group]);
      await db.query("insert into cross_group_members(group_id, registration_id) values ($1, $2)", [uuid(600 + i), uuid(500 + i)]);
    }
    const got = await rows("select state, profile_state from vam_cross_mentee_states($1, $2) order by registration_id", [S12, now]);
    expect(got).toEqual(
      cases.map((c) => ({
        state: crossRegistrationState({ submittedAt: new Date(now.getTime() - c.age).toISOString(), groupStatus: c.group }, now.getTime()),
        profile_state: crossProfileState({ personId: c.person, hadProfile: c.had })
      }))
    );
    expect(got.map((r) => r.state)).toEqual(["waiting", "long_waiting", "long_waiting", "grouped"]);
  });
});
