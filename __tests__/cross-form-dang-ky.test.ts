/**
 * Form tùy chỉnh ↔ Cross Mentoring (VAM00061 giai đoạn 2): liên kết câu hỏi, luật cấu hình, và đường lưu / gửi ở máy
 * chủ trên bản giả PostgREST. Phần ghi thật nằm ở cross-form-dang-ky-sql.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, fakeClient } from "./support/fake-postgrest";
import { MENTEE_FIELDS, MENTOR_FIELDS, menteeAnswers, mentorAnswers } from "./support/cross-forms";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn(), getSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendCustomFormReceipt: vi.fn(async () => ({ ok: true, skipped: false })) }));

import { getCurrentAdminUser } from "@/lib/admin-auth";
import { CROSS_SLOTS, crossFormProblem, resolveCrossMap } from "@/lib/cross-form-core";
import { saveCustomForm, setCustomFormStatus, submitPublicCustomForm } from "@/lib/custom-forms";
import type { CustomFormSavePayload } from "@/lib/custom-form-action-types";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

const FORM = "11111111-2222-4333-8444-555555555555";
const SEASON = "11111111-2222-4333-8444-000000000012";
const SEASON_11 = "11111111-2222-4333-8444-000000000011";
const CODE = "a1b2c3d4e5f6";
const db = createFakeDb();
const rpc = vi.fn();

const edit = (fields: typeof MENTOR_FIELDS, id: string, patch: object) => fields.map((f) => (f.id === id ? { ...f, ...patch } : f));

describe("liên kết câu hỏi", () => {
  it("đoán đủ mọi mục của hai form thật, mỗi câu một mục", () => {
    for (const [role, fields] of [["mentee", MENTEE_FIELDS], ["mentor", MENTOR_FIELDS]] as const) {
      const map = resolveCrossMap(fields, role, {});
      expect(Object.keys(map).sort()).toEqual(CROSS_SLOTS[role].map((s) => s.key).sort());
      expect(new Set(Object.values(map)).size).toBe(CROSS_SLOTS[role].length);
      expect(crossFormProblem(fields, { role, map: {} })).toBeNull();
    }
    expect(resolveCrossMap(MENTOR_FIELDS, "mentor", {})).toMatchObject({ industry_other: "f_92lvyasx", topics: "f_hivb3zkf", expertise: "f_iyi5yt6c" });
    expect(resolveCrossMap(MENTEE_FIELDS, "mentee", {})).toMatchObject({ primary_mentor_name: "f_1ygzdx3r", level: "f_p7ameeu0", talked_to_primary: "f_e8nn5l1i" });
  });

  it("đã lưu thì sửa chữ câu hỏi không đứt; bỏ trống chủ ý được giữ; mã lạ bị bỏ", () => {
    const saved = resolveCrossMap(MENTOR_FIELDS, "mentor", {});
    const renamed = edit(MENTOR_FIELDS, "f_sl2r2utz", { label: "Mỗi tháng Anh/Chị nhận được bao nhiêu?" });
    expect(resolveCrossMap(renamed, "mentor", saved).max_groups_per_month).toBe("f_sl2r2utz");
    expect(resolveCrossMap(MENTOR_FIELDS, "mentor", { company: "", job_title: "f_khongco1", la: "x" })).toMatchObject({ company: "", job_title: "f_sumabw1m" });
    expect(resolveCrossMap(MENTOR_FIELDS, "mentor", { la: "x" })).not.toHaveProperty("la");
  });

  it("chặn cấu hình thiếu: ẩn SĐT, giới tính không bắt buộc, 3 nhóm, thiếu Nữ", () => {
    const problem = (id: string, patch: object) => crossFormProblem(edit(MENTOR_FIELDS, id, patch), { role: "mentor", map: {} });
    expect(problem("f_4h4gdmj8", { hidden: true })).toContain("Số điện thoại");
    expect(problem("f_wwldjfgz", { required: false })).toContain("bắt buộc");
    expect(problem("f_sl2r2utz", { options: ["1 nhóm/tháng", "3 nhóm/tháng"] })).toContain("3 nhóm/tháng");
    expect(problem("f_wwldjfgz", { options: ["Nam", "Khác"] })).toContain("Nữ");
  });
});

describe("máy chủ", () => {
  const seed = (role: "mentee" | "mentor" | null, extra: Record<string, unknown> = {}) => {
    db.tables.custom_forms = [
      {
        id: FORM, public_code: CODE, title: "Form", description: "", program_id: null, status: "published", opens_at: null, closes_at: null, thank_you: "Cảm ơn",
        one_per_email: role !== "mentee", fields: role === "mentee" ? MENTEE_FIELDS : MENTOR_FIELDS, cross_role: role, cross_season_id: role ? SEASON : null,
        cross_match_profile: false, cross_map: {}, ...extra
      }
    ];
    db.tables.custom_form_responses = [];
  };
  const payload = (over: Partial<CustomFormSavePayload> = {}): CustomFormSavePayload => ({
    title: "Form", description: "", programId: "", thankYou: "", onePerEmail: false, autoReply: false, autoReplySubject: "", autoReplyBody: "",
    opensAt: "", closesAt: "", fields: MENTOR_FIELDS, crossRole: "mentor", crossSeasonId: SEASON, crossMatchProfile: true, ...over
  });
  const as = (role: string) => vi.mocked(getCurrentAdminUser).mockResolvedValue({ id: "admin-1", role, status: "active", email: "a@example.test" } as never);
  const writes = () => db.writes.filter((w) => w.table === "custom_forms");

  beforeEach(() => {
    db.writes.length = 0;
    db.tables.seasons = [{ id: SEASON, code: "UEHM-S12", name: "S12" }, { id: SEASON_11, code: "UEHM-S11", name: "S11" }];
    rpc.mockReset().mockResolvedValue({ data: { status: "inserted" }, error: null });
    vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(fakeClient(db, { rpc }) as never);
    as("core_team");
    seed("mentor");
  });

  it("lưu: ghi vai, mùa, ô khớp, liên kết; vai mentor ép mỗi email một câu trả lời", async () => {
    expect(await saveCustomForm(FORM, payload())).toEqual({ ok: true, message: "Đã lưu form." });
    expect(writes()[0].rows[0]).toMatchObject({ cross_role: "mentor", cross_season_id: SEASON, cross_match_profile: true, one_per_email: true });
    expect(writes()[0].rows[0].cross_map.max_groups_per_month).toBe("f_sl2r2utz");
  });

  it("form thường: lưu không chạm cột cross nào", async () => {
    seed(null);
    expect((await saveCustomForm(FORM, payload({ crossRole: "", onePerEmail: true }))).ok).toBe(true);
    expect(Object.keys(writes()[0].rows[0]).filter((k) => k.startsWith("cross_"))).toEqual([]);
  });

  it("Support team không gắn, không sửa, không mở / đóng được form Cross", async () => {
    as("support_team");
    expect((await saveCustomForm(FORM, payload())).message).toContain("chỉ Admin và Core Team");
    expect((await saveCustomForm(FORM, payload({ crossRole: "" }))).message).toContain("chỉ Admin và Core Team");
    expect((await setCustomFormStatus(FORM, "closed")).message).toContain("chỉ Admin và Core Team");
    expect(writes()).toEqual([]);
  });

  it("mùa lạ, gắn cùng sự kiện: từ chối", async () => {
    expect((await saveCustomForm(FORM, payload({ crossSeasonId: FORM }))).message).toContain("mùa");
    expect((await saveCustomForm(FORM, payload({ eventId: FORM }))).message).toContain("sự kiện");
    expect(writes()).toEqual([]);
  });

  it("đã có câu trả lời: sửa / xóa ngành được, xóa lựa chọn câu khác và đổi mùa thì không", async () => {
    db.tables.custom_form_responses = [{ id: "r1", form_id: FORM, answers: {} }];
    const industries = edit(MENTOR_FIELDS, "f_sk1oh1b9", { options: ["Nhân sự", "Ngành mới"] });
    expect((await saveCustomForm(FORM, payload({ fields: industries }))).ok).toBe(true);
    expect((await saveCustomForm(FORM, payload({ fields: edit(MENTOR_FIELDS, "f_kprr87nt", { options: ["Online"] }) }))).message).toContain("Offline");
    expect((await saveCustomForm(FORM, payload({ crossSeasonId: SEASON_11 }))).message).toContain("tạo form mới");
    expect(writes()).toHaveLength(1);
  });

  it("gửi: đi qua đúng một RPC, IP chỉ gửi bản băm", async () => {
    seed("mentee");
    const result = await submitPublicCustomForm(CODE, { values: menteeAnswers({ f_wwzyyv6c: " An.Nguyen@Example.TEST ", f_gzhhbq1o: "+84 900.000.001" }), consent: true, trap: "", ip: "203.0.113.9" });
    expect(result).toEqual({ ok: true, message: "Cảm ơn", errors: {} });
    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("vam_cross_submit_registration");
    expect(args.p_registration).toMatchObject({ email: "an.nguyen@example.test", phone: "0900000001" });
    expect(JSON.stringify(args)).not.toContain("203.0.113.9");
    expect(db.writes).toEqual([]);
  });

  it("không khớp: đúng nguyên văn câu của BTC, không chỉ ra ô nào sai; lỗi database báo câu chung", async () => {
    const send = () => submitPublicCustomForm(CODE, { values: mentorAnswers(), consent: true, trap: "" });
    rpc.mockResolvedValue({ data: { status: "no_match" }, error: null });
    expect(await send()).toEqual({
      ok: false,
      message: "Email hoặc số điện thoại chưa khớp với thông tin đã đăng ký UEH Mentoring. Vui lòng kiểm tra lại hoặc liên hệ BTC.",
      errors: {}
    });
    rpc.mockResolvedValue({ data: null, error: { message: "relation people" } });
    expect((await send()).message).toBe("Hệ thống đang bận, thử lại sau ít phút.");
  });
});
