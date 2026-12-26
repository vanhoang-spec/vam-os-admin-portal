/** lib/cross-mentoring.ts: cổng quyền chặn TRƯỚC khi đọc, và ghép dữ liệu nhiều bảng thành màn hình. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MENTEE_FIELDS } from "./support/cross-forms";

const S12 = "11111111-2222-4333-8444-000000000012";
const FORM = "11111111-2222-4333-8444-0000000000f1";
const h = vi.hoisted(() => ({
  admin: null as Record<string, unknown> | null,
  operates: true,
  tables: {} as Record<string, Record<string, unknown>[]>,
  from: vi.fn(),
  rpc: vi.fn(),
  setStatus: vi.fn()
}));

/** Bản giả PostgREST tối thiểu: eq / in / gt lọc thật, limit cắt thật. */
function query(table: string) {
  let rows = [...(h.tables[table] ?? [])];
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
    in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
    gt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) > v)), q),
    order: (c: string) => ((rows = rows.sort((a, b) => String(a[c]).localeCompare(String(b[c])))), q),
    limit: (n: number) => ((rows = rows.slice(0, n)), q),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve)
  };
  return q;
}

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: (fn: unknown) => fn }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: async () => h.admin }));
vi.mock("@/lib/program-scope", () => ({ getAdminScopeContext: async () => ({ scopeError: null }), canOperateSeason: async () => h.operates }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: () => ({ from: h.from, rpc: h.rpc }) }));
vi.mock("@/lib/custom-forms", () => ({ setCustomFormStatus: h.setStatus }));

import { cancelCrossGroup, deleteCrossGroup, loadCrossAnswers, loadCrossBoard, loadCrossHistory, saveCrossFields, saveCrossGroup, setCrossFormOpen } from "@/lib/cross-mentoring";

const NOW = Date.parse("2026-12-26T03:00:00Z");
const save = { seasonId: S12, groupId: null, add: [], remove: [], removeReason: "", overLimitReason: "", confirmOverQuota: false, finalize: false };

beforeEach(() => {
  h.admin = { id: "u1", role: "core_team", status: "active" };
  h.operates = true;
  h.tables = {};
  h.from.mockReset().mockImplementation(query);
  h.rpc.mockReset().mockResolvedValue({ data: { code: "UEHCRM0001" }, error: null });
  h.setStatus.mockReset().mockResolvedValue({ ok: true, message: "Đã mở." });
});

describe("cổng quyền", () => {
  it.each([
    ["Support team", { id: "u1", role: "support_team", status: "active" }, true],
    ["tài khoản ngừng", { id: "u1", role: "admin", status: "inactive" }, true],
    ["ngoài phạm vi mùa", { id: "u1", role: "core_team", status: "active" }, false],
    ["chưa đăng nhập", null, true]
  ])("%s: không đọc, không ghi gì", async (_name, admin, operates) => {
    h.admin = admin;
    h.operates = operates;
    const results = await Promise.all([
      loadCrossBoard(S12), loadCrossAnswers(S12, "mentee", FORM), loadCrossHistory(S12, FORM), saveCrossGroup(save), deleteCrossGroup(S12, FORM),
      cancelCrossGroup(S12, FORM, "x", true), saveCrossFields(S12, ["A"], ["B"]), setCrossFormOpen(S12, FORM, true)
    ]);
    expect(results.every((r) => !r.ok)).toBe(true);
    expect(h.from).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.setStatus).not.toHaveBeenCalled();
  });

  it("Core Team không sửa được danh mục lĩnh vực", async () => {
    expect(await saveCrossFields(S12, ["A"], ["B"])).toMatchObject({ ok: false, message: "Chỉ Admin được sửa danh mục lĩnh vực." });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("công tắc không đụng tới form ngoài mùa đang chọn", async () => {
    h.tables.custom_forms = [{ id: FORM, cross_season_id: "mua-khac" }];
    expect((await setCrossFormOpen(S12, FORM, true)).ok).toBe(false);
    expect(h.setStatus).not.toHaveBeenCalled();
    h.tables.custom_forms = [{ id: FORM, cross_season_id: S12 }];
    expect((await setCrossFormOpen(S12, FORM, false)).ok).toBe(true);
    expect(h.setStatus).toHaveBeenCalledWith(FORM, "closed");
  });
});

describe("ghi", () => {
  it("chỉ báo đổi lĩnh vực / Mentor khi có gửi lên; người thao tác lấy từ phiên đăng nhập", async () => {
    await saveCrossGroup(save);
    expect(h.rpc).toHaveBeenLastCalledWith("vam_cross_save_group", expect.objectContaining({ p_actor: "u1", p_set_field: false, p_set_mentor: false }));
    await saveCrossGroup({ ...save, field: "", mentorId: null });
    expect(h.rpc).toHaveBeenLastCalledWith("vam_cross_save_group", expect.objectContaining({ p_set_field: true, p_field: null, p_set_mentor: true, p_mentor: null }));
  });

  it("lỗi hạn mức mở câu hỏi; lỗi lạ không lộ chữ của database", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: "CROSS_QUOTA_CONFIRM: Vẫn gán?" } });
    expect(await saveCrossGroup(save)).toMatchObject({ ok: false, message: "Vẫn gán?", needsQuotaConfirm: true });
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'duplicate key value violates "cross_groups_code_key"' } });
    expect((await saveCrossGroup(save)).message).not.toContain("cross_groups");
  });
});

describe("loadCrossBoard", () => {
  it("ghép nhóm, trạng thái, số nhóm theo người, Mentor chính và lựa chọn bộ lọc", async () => {
    const reg = (id: string, over = {}) => ({ id, season_id: S12, person_id: null, had_profile: false, full_name: `Mentee ${id}`, email: `${id}@example.test`, topics: [], submitted_at: "2026-12-25T00:00:00Z", ...over });
    const grp = (id: string, status: string, over = {}) => ({ id, season_id: S12, code: `UEHCRM000${id.slice(1)}`, status, mentor_registration_id: "r1", created_by: "u1", created_at: "2026-12-25T00:00:00Z", ...over });
    const mem = (id: string, group: string, registration: string, over = {}) => ({ id, group_id: group, registration_id: registration, added_at: id, ended_at: null, end_kind: null, ...over });
    h.tables = {
      cross_mentee_registrations: [
        reg("a1", { person_id: "p1", had_profile: true, email: "chung@example.test" }),
        reg("a2", { email: "chung@example.test", submitted_at: "2026-12-01T00:00:00Z", industry: "Ngành đã xóa khỏi form" }),
        reg("b", { had_profile: true }),
        reg("c"),
        reg("ngoai", { season_id: "mua-khac" })
      ],
      cross_mentor_registrations: [{ id: "r1", season_id: S12, person_id: "pm", had_profile: true, full_name: "Mentor", email: "r@example.test", industries: ["Nhân sự"], max_groups_per_month: 2, submitted_at: "2026-12-01T00:00:00Z" }],
      cross_groups: [grp("g1", "finalized"), grp("g2", "draft"), grp("g3", "cancelled")],
      cross_group_members: [
        mem("m1", "g1", "a1"),
        mem("m2", "g1", "c", { ended_at: "t", end_kind: "removed" }),
        mem("m3", "g2", "b"),
        mem("m4", "g3", "c", { ended_at: "t", end_kind: "group_cancelled" })
      ],
      matches: [{ id: "x", season_id: S12, status: "active", mentee_person_id: "p1", mentor_person_id: "pm" }, { id: "y", season_id: S12, status: "ended", mentee_person_id: "p1", mentor_person_id: "khac" }],
      admin_users: [{ id: "u1", full_name: "Core", email: "c@example.test" }],
      custom_forms: [{ id: FORM, title: "Form", status: "draft", cross_season_id: S12, cross_role: "mentee", cross_map: {}, fields: MENTEE_FIELDS }]
    };
    h.rpc.mockImplementation(async (fn: string) => ({ data: fn === "vam_cross_fields" ? ["Nhân sự"] : [{ mentor_registration_id: "r1", used: 1 }], error: null }));

    const result = await loadCrossBoard(S12, NOW);
    if (!result.ok) throw new Error(result.message);
    const { groups, mentees, mentors, forms, options, fields } = result.data;
    const by = (id: string) => mentees.find((m) => m.id === id);
    expect(mentees).toHaveLength(4);
    expect(by("a1")).toMatchObject({ state: "grouped", groupCode: "UEHCRM0001", groupCount: 1, profile: "linked", primaryMentorIds: ["r1"] });
    // Đăng ký thứ hai của cùng người: vẫn chờ, nhưng thấy bạn đó đã có 1 nhóm.
    expect(by("a2")).toMatchObject({ state: "long_waiting", groupId: null, groupCount: 1, profile: "none" });
    // Nhóm nháp giữ đăng ký nhưng chưa tính là đã vào nhóm.
    expect(by("b")).toMatchObject({ state: "waiting", groupId: "g2", groupCount: 0, profile: "deleted" });
    // Bỏ khỏi nhóm / nhóm hủy trả về: chờ gom lại.
    expect(by("c")).toMatchObject({ state: "waiting", groupId: null });
    expect(groups.map((g) => [g.id, g.memberNames, g.createdByName])).toEqual([["g1", ["Mentee a1"], "Core"], ["g2", ["Mentee b"], "Core"], ["g3", ["Mentee c"], "Core"]]);
    expect(mentors[0]).toMatchObject({ used: 1, max: 2 });
    expect(forms).toMatchObject([{ role: "mentee", availability: "draft" }]);
    expect(fields).toEqual(["Nhân sự"]);
    expect(options.mentee.industry.length).toBeGreaterThan(1);
    expect(options.mentee.industry.at(-1)).toBe("Ngành đã xóa khỏi form");
  });
});
