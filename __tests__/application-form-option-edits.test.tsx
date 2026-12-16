/** @vitest-environment jsdom */
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * VAM00055: admin sửa / thêm / ẩn / đổi thứ tự lựa chọn trả lời của câu có sẵn.
 * Canh: không tuỳ chỉnh = form y hệt; mã lựa chọn có sẵn không đổi; câu khoá và câu
 * nghiệp vụ dựa vào mã không bị thêm mã lạ; quyền + lệnh ghi chỉ chạm bảng lựa chọn.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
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
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));
vi.mock("@/lib/program-scope", () => ({ getAdminScopeContext: vi.fn(), getScopeLevelForSeason: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn() }));
vi.mock("@/lib/events", () => ({ writeAdminAudit: vi.fn(async () => undefined) }));
vi.mock("@/lib/application-form-texts", () => ({ readApplicationFormTextOverrides: vi.fn() }));

import { ApplyMenteeForm } from "@/app/apply/mentee/apply-mentee-form";
import { ApplyMentorForm } from "@/app/apply/mentor/apply-mentor-form";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { BUILTIN_FIELDS } from "@/lib/application-form-catalog";
import {
  OPTION_EDIT_POLICY,
  buildOptionOverrides,
  defaultFieldOptions,
  editorRows,
  optionEditPolicy,
  resolveFieldOptions,
  validateOptionEdit
} from "@/lib/application-form-option-edits-core";
import { saveBuiltinOptions } from "@/lib/application-form-questions";
import { getBuiltinOptionOverrides } from "@/lib/application-form-questions-read";
import { readApplicationFormTextOverrides } from "@/lib/application-form-texts";
import { writeAdminAudit } from "@/lib/events";
import { getAdminScopeContext, getScopeLevelForSeason } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readApplicationFormTextOverrides).mockResolvedValue({
    ok: true,
    seasonId: "season-12",
    intakeBatchId: "batch-1",
    overrides: {}
  } as never);
});

const ok = <T,>(result: T) => {
  if (!(result as any).ok) throw new Error(`không qua kiểm: ${(result as any).message}`);
  return result as Extract<T, { ok: true }>;
};

describe("bảng chính sách", () => {
  it("mọi câu trong bảng đều có thật, không khoá, và có lựa chọn mặc định", () => {
    for (const role of ["mentor", "mentee"] as const) {
      for (const key of Object.keys(OPTION_EDIT_POLICY[role])) {
        const field = BUILTIN_FIELDS[role].find((f) => f.key === key);
        expect(field, `${role}.${key}`).toBeDefined();
        expect(field!.locked, `${role}.${key}`).toBe(false);
        expect(defaultFieldOptions(role, key).length, `${role}.${key}`).toBeGreaterThan(1);
      }
    }
  });

  it("câu khoá và câu ghép cặp / duyệt dựa vào mã không thêm được mã", () => {
    for (const key of ["gender", "university", "mentoring_capacity_total", "meeting_format_preference", "programs_willing_to_join", "consent_contact_methods"]) {
      expect(optionEditPolicy("mentor", key)).toBeNull();
    }
    expect(optionEditPolicy("mentee", "gender")).toBeNull();
    expect(optionEditPolicy("mentee", "university")).toBeNull();
    for (const key of ["years_of_experience", "industry_primary", "function_primary", "secondary_industries_functions"]) {
      expect(optionEditPolicy("mentor", key)).toBe("codes");
    }
    for (const key of ["school_or_faculty", "year_of_study", "target_industry", "target_function"]) {
      expect(optionEditPolicy("mentee", key)).toBe("codes");
    }
  });
});

describe("validateOptionEdit", () => {
  const defaults = defaultFieldOptions("mentee", "available_for_kickoff");

  it("trùng mặc định → null (xoá tuỳ chỉnh, form y hệt)", () => {
    expect(ok(validateOptionEdit({ role: "mentee", fieldKey: "available_for_kickoff", options: JSON.stringify(defaults) })).options).toBeNull();
    expect(ok(validateOptionEdit({ role: "mentee", fieldKey: "available_for_kickoff", options: "[]" })).options).toBeNull();
  });

  it("sửa chữ, đổi thứ tự, ẩn: giữ nguyên mã", () => {
    const sent = [
      { value: "no", label: "Không tham gia được" },
      { value: "yes", label: "Có" },
      { value: "if_scheduled_well", label: "Có nếu xếp lịch hợp lý", hidden: true }
    ];
    const result = ok(validateOptionEdit({ role: "mentee", fieldKey: "available_for_kickoff", options: JSON.stringify(sent) }));
    expect(result.options).toEqual([
      { value: "no", label: "Không tham gia được" },
      { value: "yes", label: "Có" },
      { value: "if_scheduled_well", label: "Có nếu xếp lịch hợp lý", hidden: true }
    ]);
  });

  it("thêm mới: mã = chữ; đã có mã thì giữ mã khi sửa chữ", () => {
    const sent = [...defaults, { value: "", label: "  Đợt 3:  17–18/10 " }];
    const first = ok(validateOptionEdit({ role: "mentee", fieldKey: "available_for_kickoff", options: sent }));
    expect(first.options!.at(-1)).toEqual({ value: "Đợt 3: 17–18/10", label: "Đợt 3: 17–18/10" });
    const renamed = [...defaults, { value: "Đợt 3: 17–18/10", label: "Đợt 3 (dời): 24–25/10" }];
    const second = ok(validateOptionEdit({ role: "mentee", fieldKey: "available_for_kickoff", options: renamed }));
    expect(second.options!.at(-1)).toEqual({ value: "Đợt 3: 17–18/10", label: "Đợt 3 (dời): 24–25/10" });
  });

  it("lựa chọn có sẵn quên gửi lên vẫn hiện; xoá lựa chọn mới = bỏ hẳn", () => {
    const sent = [{ value: "yes", label: "Có" }, { value: "Mới", label: "Mới", hidden: true }];
    const result = ok(validateOptionEdit({ role: "mentee", fieldKey: "available_for_kickoff", options: sent }));
    expect(result.options).toBeNull();
  });

  it("từ chối: câu khoá, mã lạ, câu codes thêm mã, trùng, trống, ẩn hết, JSON hỏng", () => {
    const bad = (input: Parameters<typeof validateOptionEdit>[0]) => validateOptionEdit(input).ok;
    expect(bad({ role: "mentor", fieldKey: "gender", options: "[]" })).toBe(false);
    expect(bad({ role: "mentor", fieldKey: "khong_co", options: "[]" })).toBe(false);
    expect(bad({ role: "admin", fieldKey: "gender", options: "[]" })).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "year_of_study", options: [{ value: "", label: "Năm 5" }] })).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "year_of_study", options: [{ value: "năm 5", label: "Năm 5" }] })).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "available_for_kickoff", options: [{ value: "", label: "other" }] })).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "available_for_kickoff", options: [{ value: "", label: "YES" }] })).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "available_for_kickoff", options: [{ value: "", label: "A" }, { value: "", label: "A" }] })).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "available_for_kickoff", options: [{ value: "yes", label: "   " }] })).toBe(false);
    expect(
      bad({ role: "mentee", fieldKey: "available_for_kickoff", options: defaults.map((o) => ({ ...o, hidden: true })) })
    ).toBe(false);
    expect(bad({ role: "mentee", fieldKey: "available_for_kickoff", options: "{" })).toBe(false);
  });

  it("câu codes: sửa chữ và ẩn được", () => {
    const sent = defaultFieldOptions("mentee", "year_of_study").map((o) =>
      o.value === "graduated" ? { ...o, hidden: true } : o.value === "1" ? { ...o, label: "Sinh viên năm nhất" } : o
    );
    const result = ok(validateOptionEdit({ role: "mentee", fieldKey: "year_of_study", options: sent }));
    expect(result.options!.map((o) => o.value)).toEqual(["1", "2", "3", "4", "graduated"]);
  });
});

describe("đọc lựa chọn đã lưu", () => {
  it("dòng hỏng / mã đã bỏ / mã lạ ở câu codes bị lọc; mã nguồn thêm lựa chọn mới thì nó hiện ở cuối", () => {
    const stored = [
      { value: "4", label: "Năm cuối" },
      { value: "khong_con", label: "Mã đã bỏ" },
      { value: 3, label: "hỏng" },
      { value: "1", label: "Năm 1" }
    ];
    expect(resolveFieldOptions("mentee", "year_of_study", stored)!.map((o) => o.value)).toEqual(["4", "1", "2", "3", "graduated"]);
    expect(editorRows("mentee", "year_of_study", stored).every((row) => row.builtin)).toBe(true);
  });

  it("câu khoá trong database bị bỏ qua; câu y hệt mặc định không vào bảng", () => {
    const overrides = buildOptionOverrides("mentor", [
      { field_key: "gender", options: [{ value: "male", label: "Nam giới" }] },
      { field_key: "sme_mentoring_experience", options: defaultFieldOptions("mentor", "sme_mentoring_experience") },
      { field_key: "meeting_frequency", options: [{ value: "once_per_month", label: "Mỗi tháng 1 lần" }] }
    ]);
    expect(Object.keys(overrides)).toEqual(["meeting_frequency"]);
    expect(overrides.meeting_frequency[0]).toEqual({ value: "once_per_month", label: "Mỗi tháng 1 lần" });
  });
});

describe("form công khai", () => {
  const optionsOf = (root: HTMLElement, name: string) => {
    const select = root.querySelector(`select[name="${name}"]`);
    if (select) return Array.from(select.querySelectorAll("option")).filter((o) => o.value).map((o) => [o.value, o.textContent]);
    return Array.from(root.querySelectorAll(`input[name="${name}"]`)).map((input) => [
      (input as HTMLInputElement).value,
      input.closest("label")?.textContent?.trim()
    ]);
  };

  it("không tuỳ chỉnh: HTML y hệt khi truyền bảng rỗng", () => {
    const a = render(<ApplyMenteeForm />).container.innerHTML;
    cleanup();
    const b = render(<ApplyMenteeForm optionOverrides={{}} />).container.innerHTML;
    expect(b).toBe(a);
  });

  it("thay đúng câu được sửa (select + radio + checkbox), câu khác giữ nguyên", () => {
    const { container } = render(
      <ApplyMenteeForm
        optionOverrides={{
          year_of_study: [
            { value: "4", label: "Năm cuối" },
            { value: "1", label: "Năm 1" }
          ],
          available_for_kickoff: [
            { value: "yes", label: "Chắc chắn" },
            { value: "Chưa biết", label: "Chưa biết" }
          ],
          available_for_interview: [{ value: "week_2", label: "Đợt 2" }]
        }}
      />
    );
    expect(optionsOf(container, "year_of_study")).toEqual([
      ["4", "Năm cuối"],
      ["1", "Năm 1"]
    ]);
    expect(optionsOf(container, "available_for_kickoff").map((o) => o[0])).toEqual(["yes", "Chưa biết"]);
    expect(optionsOf(container, "available_for_interview").map((o) => o[0])).toEqual(["week_2"]);
    expect(optionsOf(container, "target_industry").map((o) => o[0])).toEqual(
      defaultFieldOptions("mentee", "target_industry").map((o) => o.value)
    );
  });

  it("ô khoá (hình thức gặp mentor) không nhận danh sách thay", () => {
    const base = render(<ApplyMentorForm />).container;
    const before = optionsOf(base, "meeting_format_preference");
    cleanup();
    const { container } = render(
      <ApplyMentorForm optionOverrides={{ meeting_format_preference: [{ value: "online", label: "Online" }] }} />
    );
    expect(before.length).toBeGreaterThan(0);
    expect(optionsOf(container, "meeting_format_preference")).toEqual(before);
  });
});

type Call = { op: string; table: string; payload?: unknown };

function useClient(opts: { rows?: unknown[]; readError?: boolean } = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    let pending: { op: string } | null = null;
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      upsert: (payload: unknown) => {
        calls.push({ op: "upsert", table, payload });
        pending = { op: "upsert" };
        return chain;
      },
      delete: () => {
        calls.push({ op: "delete", table });
        pending = { op: "delete" };
        return chain;
      },
      then: (resolve: (v: unknown) => void) =>
        resolve(
          pending
            ? { error: null }
            : opts.readError
              ? { data: null, error: { code: "42P01", message: "relation does not exist" } }
              : { data: opts.rows ?? [], error: null }
        )
    };
    return chain;
  });
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue({ from } as never);
  return calls;
}

function signIn(role: string, level: string | null) {
  const admin = { id: `u-${role}`, role, status: "active" } as never;
  vi.mocked(getCurrentAdminUser).mockResolvedValue(admin);
  vi.mocked(getAdminScopeContext).mockResolvedValue({ adminUser: admin, scopeError: null } as never);
  vi.mocked(getScopeLevelForSeason).mockResolvedValue(level as never);
}

describe("ghi lựa chọn", () => {
  const options = [{ value: "yes", label: "Chắc chắn" }, { value: "no", label: "Không" }];

  it("admin + full_access: upsert đúng bảng lựa chọn, đúng đợt; có nhật ký; không chạm applications", async () => {
    const calls = useClient();
    signIn("admin", "full_access");
    const result = await saveBuiltinOptions({ role: "mentee", fieldKey: "available_for_kickoff", options });
    expect(result.ok).toBe(true);
    expect(calls).toEqual([
      {
        op: "upsert",
        table: "application_form_field_options",
        payload: expect.objectContaining({ intake_batch_id: "batch-1", role: "mentee", field_key: "available_for_kickoff", options })
      }
    ]);
    expect(writeAdminAudit).toHaveBeenCalledTimes(1);
  });

  it("về mặc định = xoá dòng tuỳ chỉnh của đúng bảng", async () => {
    const calls = useClient();
    signIn("admin", "full_access");
    expect((await saveBuiltinOptions({ role: "mentee", fieldKey: "available_for_kickoff", options: null })).ok).toBe(true);
    expect(calls).toEqual([{ op: "delete", table: "application_form_field_options" }]);
  });

  it("không đủ quyền (core_team full_access, admin không full_access) → không ghi gì", async () => {
    for (const [role, level] of [["core_team", "full_access"], ["admin", "season_lead"], ["super_admin", "full_access"]] as const) {
      const calls = useClient();
      signIn(role, level);
      expect((await saveBuiltinOptions({ role: "mentee", fieldKey: "available_for_kickoff", options })).ok).toBe(false);
      expect(calls).toEqual([]);
    }
    expect(writeAdminAudit).not.toHaveBeenCalled();
  });

  it("bảng chưa có (migration chưa áp) → báo lỗi, không ghi", async () => {
    const calls = useClient({ readError: true });
    signIn("admin", "full_access");
    const result = await saveBuiltinOptions({ role: "mentee", fieldKey: "available_for_kickoff", options });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("20261216150000");
    expect(calls).toEqual([]);
  });
});

describe("đọc cho form công khai", () => {
  it("bảng chưa có → rỗng (form như cũ), không ném lỗi", async () => {
    useClient({ readError: true });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await getBuiltinOptionOverrides("mentee")).toEqual({});
  });

  it("có dòng → lựa chọn đang hiện", async () => {
    useClient({
      rows: [
        {
          field_key: "available_for_kickoff",
          options: [
            { value: "yes", label: "Có" },
            { value: "if_scheduled_well", label: "x", hidden: true },
            { value: "no", label: "Không" }
          ]
        }
      ]
    });
    expect(await getBuiltinOptionOverrides("mentee")).toEqual({
      available_for_kickoff: [
        { value: "yes", label: "Có" },
        { value: "no", label: "Không" }
      ]
    });
  });
});
