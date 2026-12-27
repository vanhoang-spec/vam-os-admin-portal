/**
 * Form Confirm cho Sự kiện (đề xuất VAM00046), trên bản giả PostgREST.
 *
 *   - Form Đăng ký: sự kiện KHÔNG có form Confirm → vẫn gửi thư/QR như cũ; có form Confirm chưa đóng →
 *     ghi đăng ký nhưng không gửi thư/QR; form Confirm đã đóng → gửi như cũ.
 *   - Form Confirm: chưa đăng ký → từ chối, nhắc điền form Đăng ký, không ghi gì; đã đăng ký → Đã
 *     Confirm + thư kèm QR; Confirm lại → không lượt mới, không QR nữa; đủ sức chứa theo Confirm → từ chối.
 *   - Lõi thuần: loại liên kết mặc định, đếm Check-out.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, fakeClient } from "./support/fake-postgrest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn(), getSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendCustomFormReceipt: vi.fn(async () => ({ ok: true, skipped: false })) }));
vi.mock("@/lib/events", () => ({ issueTicketAndConfirm: vi.fn(async () => undefined) }));

import { issueTicketAndConfirm } from "@/lib/events";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { submitPublicCustomForm } from "@/lib/custom-forms";
import { parseFormSettings } from "@/lib/custom-form-core";
import {
  EVENT_CONFIRM_MESSAGES,
  capacityBasisOf,
  countCheckouts,
  eventFormLinkTypeOf,
  isCheckoutStation,
  registrationSendsTicket
} from "@/lib/event-confirm-core";

const db = createFakeDb();
const REG_FORM = "11111111-2222-4333-8444-555555555555";
const QR_FORM = "33333333-2222-4333-8444-555555555555";
const CONF_FORM = "22222222-2222-4333-8444-555555555555";
const EVENT = "aaaaaaaa-2222-4333-8444-555555555555";
const NOW = Date.parse("2026-12-03T05:00:00Z");
const field = (id: string, type: string, label: string) => ({ id, type, label, help: "", required: true, hidden: false, options: [] });
const FIELDS = [field("f_nameaaaa", "short_text", "Họ và tên"), field("f_mailaaaa", "email", "Email")];

let rpcCalls: Array<{ fn: string; args: any }> = [];
let seq = 0;

/** Mô phỏng hai hàm khoá chỗ của migration 20261203130000 trên bảng giả. */
function rpc(fn: string, args: any) {
  rpcCalls.push({ fn, args });
  const event = db.tables.events.find((e: any) => e.id === args.p_event_id);
  if (!event || event.status === "cancelled") return { data: { status: "event_closed" }, error: null };
  const live = db.tables.event_registrations.filter((r: any) => r.event_id === args.p_event_id && r.registration_status !== "cancelled");
  if (fn === "vam_custom_form_event_confirm") {
    const reg = live.find((r: any) => r.email === String(args.p_email).toLowerCase());
    if (!reg) return { data: { status: "not_registered" }, error: null };
    if (reg.event_confirmed_at) return { data: { status: "already_confirmed", id: reg.id }, error: null };
    if (!["registered", "confirmed"].includes(reg.registration_status)) return { data: { status: "not_eligible" }, error: null };
    const confirmed = live.filter((r: any) => r.event_confirmed_at).length;
    if (event.capacity_basis === "confirm" && event.capacity_limit_enabled && confirmed >= event.capacity_limit) return { data: { status: "event_full" }, error: null };
    reg.event_confirmed_at = new Date(NOW).toISOString();
    reg.event_confirm_form_id = args.p_form_id;
    return { data: { status: "confirmed", id: reg.id, full_name: reg.full_name }, error: null };
  }
  const email = String(args.p_payload.email).toLowerCase();
  const existing = live.find((r: any) => r.email === email);
  if (existing) return { data: { status: "existing", id: existing.id, full_name: existing.full_name }, error: null };
  const id = `reg-${++seq}`;
  const status = event.approval_required ? "pending_review" : "registered";
  const row: any = { ...args.p_payload, id, event_id: args.p_event_id, registration_status: status, email };
  if (fn === "vam_custom_form_event_register_qr" && status === "registered") {
    if (event.capacity_basis === "confirm" && event.capacity_limit_enabled && live.filter((r: any) => r.event_confirmed_at).length >= event.capacity_limit) {
      return { data: { status: "event_full" }, error: null };
    }
    row.event_confirmed_at = new Date(NOW).toISOString();
    row.event_confirm_form_id = args.p_form_id;
  }
  db.tables.event_registrations.push(row);
  return { data: { status: "inserted", id, registration_status: status }, error: null };
}

const form = (id: string, code: string, extra: Record<string, unknown> = {}) => ({
  id, public_code: code, title: "Form", description: "", program_id: null, status: "published", opens_at: null, closes_at: null,
  thank_you: "Cảm ơn!", one_per_email: true, auto_reply: false, auto_reply_subject: "", auto_reply_body: "", fields: FIELDS,
  event_id: EVENT, registration_limit: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...extra
});

function seed(opts: { confirmForm?: "none" | "published" | "closed"; event?: Record<string, unknown> } = {}) {
  db.reset();
  rpcCalls = [];
  seq = 0;
  db.tables.custom_forms = [form(REG_FORM, "regcode00001")];
  if ((opts.confirmForm ?? "published") !== "none") {
    db.tables.custom_forms.push(form(CONF_FORM, "confcode0001", { event_link_type: "confirm", status: opts.confirmForm ?? "published" }));
  }
  db.tables.custom_forms.push(form(QR_FORM, "qrcode000001", { event_link_type: "registration_qr" }));
  db.tables.events = [{ id: EVENT, event_name: "Training", starts_at: "2026-12-15T01:00:00Z", status: "active", capacity_limit_enabled: false, capacity_limit: null, ...opts.event }];
  db.tables.event_registrations = [];
  db.tables.custom_form_responses = [];
  db.tables.custom_form_duplicate_flags = [];
  db.tables.people = [];
  db.tables.outbound_emails = [];
  db.tables.programs = [];
}

const submit = (code: string, name: string, email: string) =>
  submitPublicCustomForm(code, { values: { f_nameaaaa: name, f_mailaaaa: email }, consent: true, trap: "" }, NOW);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  seed();
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(fakeClient(db, { rpc }) as any);
});

describe("form Đăng ký", () => {
  it("sự kiện không có form Confirm → vẫn gửi thư/QR như cũ", async () => {
    seed({ confirmForm: "none" });
    const r = await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    expect(r.ok).toBe(true);
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(vi.mocked(issueTicketAndConfirm)).toHaveBeenCalledTimes(1);
  });

  it("sự kiện có form Confirm đang mở → ghi đăng ký, KHÔNG gửi thư/QR", async () => {
    const r = await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    expect(r.ok).toBe(true);
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(db.tables.event_registrations[0].event_confirmed_at).toBeUndefined();
    expect(vi.mocked(issueTicketAndConfirm)).not.toHaveBeenCalled();
  });

  it("form Confirm đã đóng → gửi thư/QR như cũ", async () => {
    seed({ confirmForm: "closed" });
    await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    expect(vi.mocked(issueTicketAndConfirm)).toHaveBeenCalledTimes(1);
  });
});

describe("form Confirm", () => {
  it("chưa đăng ký → từ chối, nhắc điền form Đăng ký, không ghi gì, không gửi thư", async () => {
    const r = await submit("confcode0001", "Nguyễn Văn An", "an@gmail.com");
    expect(r).toEqual({ ok: false, message: EVENT_CONFIRM_MESSAGES.notRegistered, errors: {} });
    expect(db.tables.event_registrations).toHaveLength(0);
    expect(db.tables.custom_form_responses).toHaveLength(0);
    expect(rpcCalls.map((c) => c.fn)).toEqual(["vam_custom_form_event_confirm"]);
    expect(vi.mocked(issueTicketAndConfirm)).not.toHaveBeenCalled();
  });

  it("đã đăng ký → Đã Confirm, một câu trả lời nối sang đăng ký, một thư kèm QR", async () => {
    await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    const r = await submit("confcode0001", "Nguyễn Văn An", "AN@gmail.com");
    expect(r).toEqual({ ok: true, message: "Cảm ơn!", errors: {} });
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(db.tables.event_registrations[0]).toMatchObject({ event_confirm_form_id: CONF_FORM });
    expect(db.tables.event_registrations[0].event_confirmed_at).toBeTruthy();
    expect(db.tables.custom_form_responses.filter((x: any) => x.form_id === CONF_FORM)).toEqual([
      expect.objectContaining({ dedupe_key: "an@gmail.com", event_registration_id: "reg-1" })
    ]);
    expect(vi.mocked(issueTicketAndConfirm)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(issueTicketAndConfirm).mock.calls[0][0]).toMatchObject({ registrationId: "reg-1", pendingApproval: false });
  });

  it("Confirm lại → không lượt mới, không gửi QR nữa", async () => {
    await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    await submit("confcode0001", "Nguyễn Văn An", "an@gmail.com");
    vi.mocked(issueTicketAndConfirm).mockClear();
    const r = await submit("confcode0001", "Nguyễn Văn An", "an@gmail.com");
    expect(r).toEqual({ ok: false, message: EVENT_CONFIRM_MESSAGES.alreadyConfirmed, errors: {} });
    expect(db.tables.custom_form_responses.filter((x: any) => x.form_id === CONF_FORM)).toHaveLength(1);
    expect(vi.mocked(issueTicketAndConfirm)).not.toHaveBeenCalled();
  });

  it("sức chứa theo Confirm đã đủ → từ chối, không đánh dấu", async () => {
    seed({ event: { capacity_basis: "confirm", capacity_limit_enabled: true, capacity_limit: 1 } });
    await submit("regcode00001", "An", "an@gmail.com");
    await submit("regcode00001", "Binh", "binh@gmail.com");
    expect((await submit("confcode0001", "An", "an@gmail.com")).ok).toBe(true);
    const r = await submit("confcode0001", "Binh", "binh@gmail.com");
    expect(r.message).toBe(EVENT_CONFIRM_MESSAGES.eventFull);
    expect(db.tables.event_registrations.filter((x: any) => x.event_confirmed_at)).toHaveLength(1);
  });
});

describe("form Đăng ký nhận QR (VAM00065)", () => {
  const ticket = vi.mocked(issueTicketAndConfirm);

  it("một lần gửi: đăng ký + Đã Confirm + một thư kèm QR, kể cả khi còn form Confirm đang mở", async () => {
    const r = await submit("qrcode000001", "Nguyễn Văn An", "AN@gmail.com");
    expect(r).toEqual({ ok: true, message: "Cảm ơn!", errors: {} });
    expect(rpcCalls.map((c) => c.fn)).toEqual(["vam_custom_form_event_register_qr"]);
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(db.tables.event_registrations[0]).toMatchObject({ email: "an@gmail.com", event_confirm_form_id: QR_FORM });
    expect(db.tables.custom_form_responses).toEqual([expect.objectContaining({ form_id: QR_FORM, event_registration_id: "reg-1" })]);
    expect(ticket).toHaveBeenCalledTimes(1);
    expect(ticket.mock.calls[0][0]).toMatchObject({ registrationId: "reg-1", toEmail: "an@gmail.com", pendingApproval: false });
  });

  it("gửi lại → cập nhật, không đăng ký thứ hai, không gửi QR nữa", async () => {
    await submit("qrcode000001", "Nguyễn Văn An", "an@gmail.com");
    ticket.mockClear();
    const r = await submit("qrcode000001", "nguyen van an", "an@gmail.com");
    expect(r).toEqual({ ok: true, message: "Đã cập nhật đăng ký của bạn.", errors: {} });
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(ticket).not.toHaveBeenCalled();
  });

  it("đã đăng ký ở form Đăng ký (chưa Confirm) → Confirm và gửi QR đúng một lần", async () => {
    await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    expect(ticket).not.toHaveBeenCalled();
    const r = await submit("qrcode000001", "Nguyễn Văn An", "an@gmail.com");
    expect(r).toEqual({ ok: true, message: "Cảm ơn!", errors: {} });
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(db.tables.event_registrations[0].event_confirmed_at).toBeTruthy();
    expect(ticket).toHaveBeenCalledTimes(1);
  });

  it("trùng email người khác, khác họ tên → chỉ lưu cảnh báo: KHÔNG Confirm hộ, không gửi QR", async () => {
    await submit("regcode00001", "Nguyễn Văn An", "an@gmail.com");
    const r = await submit("qrcode000001", "Trần Thị Bình", "an@gmail.com");
    expect(r.ok).toBe(true);
    expect(db.tables.custom_form_duplicate_flags).toHaveLength(1);
    expect(db.tables.event_registrations[0].event_confirmed_at).toBeUndefined();
    expect(rpcCalls.map((c) => c.fn)).not.toContain("vam_custom_form_event_confirm");
    expect(ticket).not.toHaveBeenCalled();
  });

  it("sự kiện cần duyệt → thư chờ duyệt, chưa Confirm; duyệt xong gửi lại thì Confirm + QR", async () => {
    seed({ event: { approval_required: true } });
    await submit("qrcode000001", "Nguyễn Văn An", "an@gmail.com");
    expect(db.tables.event_registrations[0]).toMatchObject({ registration_status: "pending_review" });
    expect(db.tables.event_registrations[0].event_confirmed_at).toBeUndefined();
    expect(ticket.mock.calls[0][0]).toMatchObject({ pendingApproval: true });
    ticket.mockClear();
    expect((await submit("qrcode000001", "Nguyễn Văn An", "an@gmail.com")).message).toBe("Đã cập nhật đăng ký của bạn.");
    expect(ticket).not.toHaveBeenCalled();
    db.tables.event_registrations[0].registration_status = "registered";
    expect((await submit("qrcode000001", "Nguyễn Văn An", "an@gmail.com")).message).toBe("Cảm ơn!");
    expect(db.tables.event_registrations[0].event_confirmed_at).toBeTruthy();
    expect(ticket).toHaveBeenCalledTimes(1);
  });

  it("đủ sức chứa theo Confirm → báo đã đủ, không ghi câu trả lời, không gửi thư", async () => {
    seed({ event: { capacity_basis: "confirm", capacity_limit_enabled: true, capacity_limit: 1 } });
    await submit("qrcode000001", "An", "an@gmail.com");
    ticket.mockClear();
    const r = await submit("qrcode000001", "Binh", "binh@gmail.com");
    expect(r.ok).toBe(false);
    expect(db.tables.event_registrations).toHaveLength(1);
    expect(db.tables.custom_form_responses).toHaveLength(1);
    expect(ticket).not.toHaveBeenCalled();
  });
});

describe("lõi thuần", () => {
  it("loại liên kết và cơ sở sức chứa mặc định là Đăng ký", () => {
    expect(eventFormLinkTypeOf(undefined)).toBe("registration");
    expect(eventFormLinkTypeOf("lạ")).toBe("registration");
    expect(eventFormLinkTypeOf("confirm")).toBe("confirm");
    expect(eventFormLinkTypeOf("registration_qr")).toBe("registration_qr");
    expect(registrationSendsTicket("registration_qr", true)).toBe(true);
    expect(capacityBasisOf({})).toBe("registration");
    expect(capacityBasisOf({ capacity_basis: "confirm" })).toBe("confirm");
    expect(registrationSendsTicket("registration", false)).toBe(true);
    expect(registrationSendsTicket("registration", true)).toBe(false);
  });

  it("parseFormSettings giữ loại liên kết, mặc định Đăng ký", () => {
    const base = { title: "T", description: "", programId: "", thankYou: "", onePerEmail: true, opensAt: null, closesAt: null };
    const a = parseFormSettings(base);
    const b = parseFormSettings({ ...base, eventLinkType: "confirm" });
    expect(a.ok && a.settings.eventLinkType).toBe("registration");
    expect(b.ok && b.settings.eventLinkType).toBe("confirm");
  });

  it("đếm Check-out: mỗi người một lần, chỉ trạm Check out, chỉ đăng ký còn hiệu lực", () => {
    expect(isCheckoutStation("checkout_2")).toBe(true);
    expect(isCheckoutStation("checkoutx")).toBe(false);
    const scans = [
      { registrationId: "a", station: "checkout" },
      { registrationId: "a", station: "checkout_2" },
      { registrationId: "b", station: "entrance" },
      { registrationId: "c", station: "checkout" }
    ];
    expect(countCheckouts(scans, new Set(["a", "b"]))).toBe(1);
  });
});
