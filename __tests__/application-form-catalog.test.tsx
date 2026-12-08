/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApplyMenteeForm } from "@/app/apply/mentee/apply-mentee-form";
import { ApplyMentorForm } from "@/app/apply/mentor/apply-mentor-form";
import { BUILTIN_FIELDS } from "@/lib/application-form-catalog";
import {
  planQuestionMove,
  validateBuiltinWording,
  validateQuestionDraft,
  type FormQuestion,
  type FormQuestionRole
} from "@/lib/application-form-questions-core";

vi.mock("react-dom", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFormState: () => [{ ok: false, message: null }, vi.fn()],
  useFormStatus: () => ({ pending: false })
}));
vi.mock("@/app/actions/apply", () => ({
  submitMentorApplicationAction: vi.fn(),
  submitMenteeApplicationAction: vi.fn()
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(cleanup);

const FORMS = { mentor: ApplyMentorForm, mentee: ApplyMenteeForm };

function question(role: FormQuestionRole, id: string, anchorField: string | null, sortOrder = 10): FormQuestion {
  return { id, role, label: `Câu thêm ${id}`, description: "", fieldType: "short_text", options: [], required: false, sortOrder, anchorField };
}

const names = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("[data-field-name]")).map((el) => el.getAttribute("data-field-name") as string);

describe.each(["mentor", "mentee"] as const)("form %s", (role) => {
  const Form = FORMS[role];

  it("danh mục khớp thứ tự và chữ mặc định của form thật", () => {
    const { container } = render(<Form />);
    const catalog = BUILTIN_FIELDS[role].filter((f) => f.anchor);
    const shown = names(container).filter((n) => catalog.some((f) => f.key === n));
    expect(shown).toEqual(catalog.map((f) => f.key));
    for (const field of catalog) {
      const el = container.querySelector(`[data-field-name="${field.key}"]`) as HTMLElement;
      expect(el.getAttribute("data-field-label")).toBe(field.label);
      expect(el.textContent).toContain(field.description);
    }
  });

  it("chèn câu hỏi đúng chỗ, mỗi câu hiện một lần; neo lạ rơi xuống cuối", () => {
    const anchor = BUILTIN_FIELDS[role].find((f) => f.anchor && !f.locked)!;
    const { container } = render(
      <Form customQuestions={[question(role, "a", anchor.key), question(role, "b", null), question(role, "c", "khong_con")]} />
    );
    const order = names(container);
    expect(order.filter((n) => n.startsWith("cq_")).sort()).toEqual(["cq_a", "cq_b", "cq_c"]);
    expect(order.indexOf("cq_a")).toBeGreaterThan(order.indexOf(anchor.key));
    expect(order.indexOf("cq_a")).toBeLessThan(order.indexOf("additional_notes"));
    expect(order.indexOf("cq_b")).toBeGreaterThan(order.indexOf("additional_notes"));
  });

  it("chữ đã sửa hiện trên form, mã trường giữ nguyên", () => {
    const anchor = BUILTIN_FIELDS[role].find((f) => f.anchor && !f.locked)!;
    const { container } = render(<Form wording={{ [anchor.key]: { label: "Chữ mới" } }} />);
    expect(container.querySelector(`[data-field-name="${anchor.key}"]`)?.getAttribute("data-field-label")).toBe("Chữ mới");
  });
});

describe("kiểm đầu vào", () => {
  it("câu khoá và mã lạ không sửa được chữ", () => {
    for (const fieldKey of ["full_name", "email_primary", "phone_primary", "university", "khong_co"]) {
      expect(validateBuiltinWording({ role: "mentee", fieldKey, label: "x", description: "" }).ok).toBe(false);
    }
  });

  it("chữ trùng mặc định hoặc để trống = trả về mặc định", () => {
    const field = BUILTIN_FIELDS.mentee.find((f) => f.key === "major")!;
    expect(validateBuiltinWording({ role: "mentee", fieldKey: "major", label: field.label, description: "" })).toMatchObject({
      ok: true,
      label: null,
      description: null
    });
  });

  it("từ chối vị trí chèn lạ", () => {
    const base = { role: "mentee", label: "x", description: "", fieldType: "short_text", options: "", required: false };
    expect(validateQuestionDraft({ ...base, anchorField: "khong_co" }).ok).toBe(false);
    expect(validateQuestionDraft({ ...base, anchorField: "major" }).ok).toBe(true);
  });

  it("đổi thứ tự chỉ trong cùng một vị trí", () => {
    const list = [question("mentee", "a", "major", 10), question("mentee", "b", null, 20)];
    expect(planQuestionMove(list, "b", "up")).toBeNull();
  });
});
