/**
 * VAM00058 đợt 2 — view đọc mentoring_recaps bỏ dòng thử, kết quả với dòng thật không đổi.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const VIEWS = readFileSync(path.resolve("supabase/migrations/20261218110000_sandbox_read_views.sql"), "utf8");
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create table public.mentoring_recaps (id uuid primary key default gen_random_uuid(), season_id uuid, mentee_person_id uuid,
      mentor_person_id uuid, meeting_month text, status text, is_sandbox boolean not null default false);
    insert into public.mentoring_recaps (mentee_person_id, mentor_person_id, meeting_month, status, is_sandbox) values
      ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000009', '2026-12', 'submitted', false),
      ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000008', '2026-12', 'submitted', true);
  `);
  await db.exec(VIEWS);
});
afterAll(async () => db.close());

describe("view recap bỏ dòng thử", () => {
  it("v_mentee_monthly_tracking và v_monthly_activity_summary chỉ đếm dòng thật", async () => {
    const t = await db.query<{ n: number }>("select count(*)::int n from v_mentee_monthly_tracking");
    expect(t.rows[0].n).toBe(1);
    const s = await db.query<{ recap_count: number; active_mentor_count: number }>(
      "select recap_count::int, active_mentor_count::int from v_monthly_activity_summary"
    );
    expect(s.rows).toEqual([{ recap_count: 1, active_mentor_count: 1 }]);
  });
});
