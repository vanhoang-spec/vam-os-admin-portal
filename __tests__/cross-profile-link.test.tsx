/** /ho-so/<mã> từ mail Cross Mentoring: mở theo NHÓM, và đóng ngay khi nhóm hủy hoặc người xem rời nhóm. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createFakeDb, fakeClient } from "./support/fake-postgrest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn(), getSupabaseServerClient: vi.fn() }));

import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { mintBearerToken } from "@/lib/bearer-token";
import { PROFILE_LINK_FAILURE_MESSAGE } from "@/lib/match-profile-core";
import MatchProfilePage from "@/app/ho-so/[token]/page";

const db = createFakeDb();
let toMentor = "";
let toMentee = "";

beforeEach(() => {
  db.reset();
  (getSupabaseServiceRoleClient as Mock).mockReturnValue(fakeClient(db));
  const [a, b] = [mintBearerToken(), mintBearerToken()];
  toMentor = a.token;
  toMentee = b.token;
  const link = (id: string, role: string, viewer: string, subject: string, hash: string) => ({
    id, group_id: "g", subject_role: role, viewer_registration_id: viewer, subject_registration_id: subject, token_hash: hash, revoked_at: null, first_viewed_at: null, last_viewed_at: null
  });
  Object.assign(db.tables, {
    seasons: [{ id: "s11", code: "UEHM-S11" }, { id: "s12", code: "UEHM-S12" }],
    match_profile_links: [],
    cross_profile_links: [link("l1", "mentor", "q1", "r1", a.tokenHash), link("l2", "mentee", "r1", "q1", b.tokenHash)],
    cross_groups: [{ id: "g", season_id: "s11", status: "finalized", mentor_registration_id: "r1" }],
    cross_group_members: [{ id: "m1", group_id: "g", registration_id: "q1", ended_at: null }],
    cross_mentor_registrations: [{ id: "r1", person_id: "pr" }],
    cross_mentee_registrations: [{ id: "q1", person_id: "pq" }],
    person_season_memberships: [{ id: "x", person_id: "pr", season_id: "s11", role: "mentor", status: "active" }],
    people: [
      { id: "pr", full_name: "Mentor Hồ Sơ", email_primary: "r@example.test", phone_primary: "0900 111 222" },
      { id: "pq", full_name: "Mentee Hồ Sơ", email_primary: "q@example.test", phone_primary: "0900 333 444" }
    ],
    applications: [], matching_industry_assignments: [], mentor_profiles: [], mentee_profiles: [], application_reviews: []
  });
});

const page = async (token: string) => renderToStaticMarkup(await MatchProfilePage({ params: Promise.resolve({ token }) }));

describe("link hồ sơ trong mail Cross Mentoring", () => {
  it("Mentee mở hồ sơ Mentor, Mentor mở hồ sơ mentee; mùa theo nhóm; ghi mốc mở vào đúng bảng", async () => {
    const mentor = await page(toMentor);
    expect(mentor).toContain("Hồ sơ Cross Mentor");
    expect(mentor).toContain("Mentor Hồ Sơ");
    expect(mentor).toContain("0900 111 222");
    expect(mentor).toContain("Mùa 11");
    expect(mentor).toContain("thành viên nhóm Cross Mentoring");
    expect(await page(toMentee)).toContain("Mentee Hồ Sơ");
    expect(db.tables.cross_profile_links.every((l) => l.first_viewed_at && l.last_viewed_at)).toBe(true);
  });

  it.each([
    ["nhóm đã hủy", () => (db.tables.cross_groups[0].status = "cancelled")],
    ["nhóm về nháp", () => (db.tables.cross_groups[0].status = "draft")],
    ["mentee rời nhóm", () => (db.tables.cross_group_members[0].ended_at = "2026-12-26T00:00:00Z")],
    ["đổi Mentor", () => (db.tables.cross_groups[0].mentor_registration_id = "r2")],
    ["hồ sơ bị gỡ", () => (db.tables.cross_mentor_registrations[0].person_id = null)],
    ["Mentor đã rút khỏi mùa", () => (db.tables.person_season_memberships[0].status = "withdrawn")],
    ["link bị thu hồi", () => (db.tables.cross_profile_links[0].revoked_at = "2026-12-26T00:00:00Z")]
  ])("%s: không mở, không lộ gì, không ghi gì", async (_name, spoil) => {
    spoil();
    const html = await page(toMentor);
    expect(html).toContain(PROFILE_LINK_FAILURE_MESSAGE);
    expect(html).not.toContain("0900 111 222");
    expect(db.tables.cross_profile_links[0].first_viewed_at).toBeNull();
  });
});
