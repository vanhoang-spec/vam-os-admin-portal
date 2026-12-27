/**
 * @vitest-environment jsdom
 */
/**
 * Form ở đúng trần 300 trường (VAM00065): trình tạo form thêm / xoá / sắp xếp / lưu, người điền đi hết các trang và
 * gửi, máy chủ kiểm và ghi đủ 300 câu, câu rẽ nhánh vẫn chạy, file Excel đủ cột. Và chọn loại "Đăng ký nhận QR".
 */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, fakeClient } from "./support/fake-postgrest";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const h = vi.hoisted(() => ({ submit: vi.fn(), save: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn(), getSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendCustomFormReceipt: vi.fn(async () => ({ ok: true, skipped: false })) }));
vi.mock("@/app/f/[code]/actions", () => ({ submitCustomFormAction: h.submit }));
vi.mock("@/app/forms/actions", () => ({
  saveCustomFormAction: h.save,
  setCustomFormStatusAction: vi.fn(),
  sendCustomFormReceiptTestAction: vi.fn(),
  createCustomFormAction: vi.fn(),
  createEventForFormAction: vi.fn()
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), redirect: vi.fn(), notFound: vi.fn() }));

import { PublicForm } from "@/app/f/[code]/public-form";
import { FormBuilder, type BuilderForm } from "@/app/forms/[id]/form-builder";
import { CUSTOM_FORM_LIMITS, customFormDraftKey, parseDraft, parseFieldDefinitions, responseColumns, serializeDraft, type CustomFormField } from "@/lib/custom-form-core";
import { submitPublicCustomForm } from "@/lib/custom-forms";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { plainTableXlsx } from "@/lib/xlsx-grouped-table";

const N = CUSTOM_FORM_LIMITS.fields;
const CODE = "a1b2c3d4e5f6";
const NOW = Date.parse("2026-12-27T05:00:00Z");
const fid = (i: number) => `f_q${String(i).padStart(7, "0")}`;
const make = (i: number, type: CustomFormField["type"], label: string, extra: Partial<CustomFormField> = {}): CustomFormField => ({
  id: fid(i), type, label, help: "", required: true, hidden: false, options: [], ...extra
});

/** 300 trường: họ tên, email, câu rẽ nhánh Có/Không, rồi 9 trang; "Không" nhảy thẳng tới trang cuối. */
const BREAKS = [3, 40, 75, 110, 145, 180, 215, 250, 285];
const FIELDS: CustomFormField[] = Array.from({ length: N }, (_, i) => {
  if (i === 0) return make(i, "short_text", "Họ và tên");
  if (i === 1) return make(i, "email", "Email");
  if (i === 2) return make(i, "yes_no", "Bạn đã tham gia chưa?", { options: ["Có", "Không"], branches: { yes: "", no: fid(285) } });
  if (BREAKS.includes(i)) return make(i, "page_break", `Trang ${i}`, { required: false });
  if (i % 5 === 0) return make(i, "long_text", `Câu ${i}`);
  if (i % 7 === 0) return make(i, "single_choice", `Câu ${i}`, { options: ["A", "B", "C"] });
  return make(i, "short_text", `Câu ${i}`);
});
const QUESTIONS = FIELDS.filter((f) => f.type !== "page_break");
const LONG = "Trả lời dài ".repeat(400).trim();
const answerOf = (f: CustomFormField, i: number) =>
  i === 0 ? "Nguyễn Văn An" : f.type === "email" ? "an@gmail.com" : f.type === "yes_no" ? "Có" : f.type === "single_choice" ? "B" : f.type === "long_text" ? LONG : `Đáp ${f.id}`;
const ANSWERS = Object.fromEntries(QUESTIONS.map((f, i) => [f.id, answerOf(f, i)]));

const FORM: BuilderForm = {
  id: "11111111-2222-4333-8444-555555555555", publicCode: CODE, title: "Khảo sát dài", description: "", programId: null, status: "draft",
  opensAt: null, closesAt: null, thankYou: "", onePerEmail: true, autoReply: false, autoReplySubject: "", autoReplyBody: "",
  mentorForward: false, mentorForwardSubject: "", mentorForwardBody: "", fields: FIELDS, eventId: null, registrationLimit: null,
  requireKnownPerson: false, themeColor: null, bannerPath: null, logoPath: null, logoPosition: "left"
};
const EVENTS = [{ id: "ev-1", name: "Training", startsAt: "2027-01-15T01:00:00Z", capacity: null, status: "active", blocker: null }];
const build = (form: BuilderForm = FORM) => render(<FormBuilder form={form} programs={[]} events={EVENTS} responseCount={0} publicUrl="https://os.test/f/x" />);
const buttons = (c: HTMLElement, text: string) => Array.from(c.querySelectorAll("button")).filter((b) => b.textContent?.trim() === text);

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  h.save.mockResolvedValue({ ok: true, message: "Đã lưu form." });
  h.submit.mockResolvedValue({ ok: true, message: "Cảm ơn!", errors: {} });
});
afterEach(cleanup);

describe("máy chủ và dữ liệu", () => {
  it("định nghĩa 300 trường đọc lại nguyên vẹn, 301 thì chặn", () => {
    const parsed = parseFieldDefinitions(FIELDS);
    expect(parsed.ok && parsed.fields.map((f) => f.id)).toEqual(FIELDS.map((f) => f.id));
    expect(parseFieldDefinitions([...FIELDS, make(300, "short_text", "Thừa")]).ok).toBe(false);
  });

  it("gửi đủ câu → ghi đủ, đúng từng câu; rẽ nhánh 'Không' chỉ cần các trang đi qua", async () => {
    const db = createFakeDb();
    db.reset();
    db.tables.custom_forms = [{
      id: FORM.id, public_code: CODE, title: "F", description: "", status: "published", opens_at: null, closes_at: null, thank_you: "",
      one_per_email: true, auto_reply: false, fields: FIELDS, event_id: null, registration_limit: null
    }];
    db.tables.custom_form_responses = [];
    vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(fakeClient(db) as any);
    const send = (values: Record<string, unknown>) => submitPublicCustomForm(CODE, { values, consent: true, trap: "" }, NOW);

    expect((await send(ANSWERS)).ok).toBe(true);
    expect(db.tables.custom_form_responses[0].answers).toEqual(ANSWERS);

    const missing = { ...ANSWERS, [fid(1)]: "b@gmail.com" } as Record<string, unknown>;
    delete missing[fid(200)];
    expect(Object.keys((await send(missing)).errors)).toEqual([fid(200)]);

    const last = QUESTIONS.filter((f) => FIELDS.indexOf(f) > 285);
    const short = Object.fromEntries([...QUESTIONS.slice(0, 3), ...last].map((f) => [f.id, ANSWERS[f.id]]));
    const r = await send({ ...short, [fid(1)]: "c@gmail.com", [fid(2)]: "Không" });
    expect(r).toMatchObject({ ok: true, errors: {} });
    expect(Object.keys(db.tables.custom_form_responses[1].answers)).toHaveLength(3 + last.length);
  });

  it("nháp và file Excel đủ mọi câu", () => {
    expect(parseDraft(FIELDS, serializeDraft(ANSWERS, 2, NOW), NOW)?.values).toEqual(ANSWERS);
    const columns = responseColumns(FIELDS);
    expect(columns).toHaveLength(QUESTIONS.length);
    const bytes = plainTableXlsx(columns.map((c) => c.label), [columns.map((c) => String(ANSWERS[c.id]))], { sheetName: "T" });
    expect(bytes.length).toBeGreaterThan(1000);
  });
});

describe("giao diện", () => {
  it("trình tạo form ở trần: khoá nút thêm; xoá một trường thì thêm lại được; Lưu gửi đủ 300", async () => {
    const { container } = build();
    const add = container.querySelector('[data-testid="add-field"]') as HTMLButtonElement;
    expect(container.querySelector('[data-testid="field-count"]')?.textContent).toBe(`${N}/${N} trường`);
    expect(add.disabled).toBe(true);
    fireEvent.click(container.querySelectorAll('button[aria-label="Đưa xuống"]')[10]);
    await act(async () => {
      fireEvent.click(buttons(container, "Lưu form")[0]);
    });
    const sent = h.save.mock.calls[0].find((a: any) => a && typeof a === "object" && Array.isArray(a.fields)).fields as CustomFormField[];
    const expected = FIELDS.map((f) => f.id);
    [expected[10], expected[11]] = [expected[11], expected[10]];
    expect(sent.map((f) => f.id)).toEqual(expected);
  }, 60_000);

  it("khung không vẽ lại vẫn chạy trên danh sách mới nhất: xoá / đổi loại ngắt trang không làm mất chữ vừa gõ", async () => {
    const { container } = build({ ...FORM, fields: [FIELDS[0], FIELDS[1], FIELDS[3], make(4, "short_text", "Sau trang"), FIELDS[40], make(41, "short_text", "Cuối")] });
    const box = (id: string) => container.querySelector(`[data-field="${id}"]`) as HTMLElement;
    const label = (id: string) => box(id).querySelector("input") as HTMLInputElement;
    fireEvent.change(label(fid(0)), { target: { value: "Họ và tên đầy đủ" } });
    fireEvent.click(buttons(box(fid(3)), "Xoá")[0]);
    expect(label(fid(0)).value).toBe("Họ và tên đầy đủ");
    fireEvent.change(label(fid(1)), { target: { value: "Email liên hệ" } });
    fireEvent.change(box(fid(40)).querySelector("select")!, { target: { value: "short_text" } });
    expect(label(fid(1)).value).toBe("Email liên hệ");
    fireEvent.click(box(fid(41)).querySelector('button[aria-label="Đưa lên"]')!);
    await act(async () => {
      fireEvent.click(buttons(container, "Lưu form")[0]);
    });
    const sent = h.save.mock.calls[0].find((a: any) => Array.isArray(a?.fields)).fields as CustomFormField[];
    expect(sent.map((f) => [f.id, f.label])).toEqual([
      [fid(0), "Họ và tên đầy đủ"], [fid(1), "Email liên hệ"], [fid(4), "Sau trang"], [fid(41), "Cuối"], [fid(40), "Trang 40"]
    ]);
  });

  it("người điền đi hết các trang và gửi đủ câu", async () => {
    // Phần lớn câu trả lời đến từ nháp đã lưu (cũng là đường 300 câu phải đi qua); gõ tay một câu ở trang đầu.
    const { [fid(0)]: name, ...rest } = ANSWERS;
    window.localStorage.setItem(customFormDraftKey(CODE), serializeDraft(rest, 0, Date.now()));
    const { container } = render(<PublicForm code={CODE} fields={FIELDS} />);
    fireEvent.change(container.querySelector(`[data-field="${fid(0)}"] input`)!, { target: { value: name } });
    for (let guard = 0; guard < 12; guard += 1) {
      const next = buttons(container, "Tiếp")[0];
      if (!next) break;
      await act(async () => {
        fireEvent.click(next);
      });
    }
    fireEvent.click(container.querySelector('input[type="checkbox"]')!);
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(h.submit).toHaveBeenCalledTimes(1);
    expect(h.submit.mock.calls[0].find((a: any) => a?.values).values).toEqual(ANSWERS);
  }, 60_000);

  it("chọn được Đăng ký nhận QR, Lưu gửi đúng loại; mở lại vẫn giữ", async () => {
    const small = { ...FORM, fields: FIELDS.slice(0, 2), eventId: "ev-1" };
    const { container, unmount } = build(small);
    const select = () => document.querySelector('[data-testid="event-link-type"]') as HTMLSelectElement;
    expect(Array.from(select().options).map((o) => o.textContent)).toEqual(["Đăng ký", "Confirm", "Đăng ký nhận QR"]);
    fireEvent.change(select(), { target: { value: "registration_qr" } });
    await act(async () => {
      fireEvent.click(buttons(container, "Lưu form")[0]);
    });
    expect(JSON.stringify(h.save.mock.calls[0])).toContain('"eventLinkType":"registration_qr"');
    unmount();
    build({ ...small, eventLinkType: "registration_qr" });
    expect(select().value).toBe("registration_qr");
  });
});
