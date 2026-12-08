/**
 * VAM00047 — câu hỏi bổ sung trên form đăng ký.
 *
 * Canh hai điều chủ dặn:
 *  1. Chỉ người có ĐỒNG THỜI vai admin + phạm vi full_access được sửa; kiểm ở server.
 *  2. Đơn cũ giữ nguyên tuyệt đối: câu trả lời lưu kèm bản chụp câu hỏi, và không
 *     lệnh ghi nào của trang quản trị chạm bảng applications.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));
vi.mock("@/lib/program-scope", () => ({ getAdminScopeContext: vi.fn(), getScopeLevelForSeason: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn() }));
vi.mock("@/lib/events", () => ({ writeAdminAudit: vi.fn(async () => undefined) }));
vi.mock("@/lib/application-form-texts", () => ({ readApplicationFormTextOverrides: vi.fn() }));

import { getCurrentAdminUser } from "@/lib/admin-auth";
import {
  archiveFormQuestion,
  canManageFormQuestionsForSeason,
  createFormQuestion,
  updateFormQuestion
} from "@/lib/application-form-questions";
import {
  canManageApplicationFormQuestions,
  collectCustomAnswers,
  planQuestionMove,
  readCustomAnswerSnapshots,
  validateQuestionDraft,
  type FormQuestion,
  type QuestionDraft
} from "@/lib/application-form-questions-core";
import { readApplicationFormTextOverrides } from "@/lib/application-form-texts";
import { getAdminScopeContext, getScopeLevelForSeason } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

type Call = { op: string; table: string; payload?: unknown };

const EXISTING = {
  id: "q1",
  role: "mentee",
  label: "Câu cũ",
  description: "",
  field_type: "single_choice",
  options: ["A", "B"],
  required: false,
  sort_order: 10
};

function useClient() {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      order: async () => ({ data: [EXISTING], error: null }),
      maybeSingle: async () => ({ data: EXISTING, error: null }),
      insert: (payload: unknown) => {
        calls.push({ op: "insert", table, payload });
        return chain;
      },
      update: (payload: unknown) => {
        calls.push({ op: "update", table, payload });
        return chain;
      },
      delete: () => {
        calls.push({ op: "delete", table });
        return chain;
      },
      then: (resolve: (v: unknown) => void) => resolve({ error: null })
    };
    return chain;
  });
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue({ from } as never);
  return calls;
}

function signIn(role: string, level: string | null, opts: { status?: string; scopeError?: string | null } = {}) {
  const admin = { id: `u-${role}`, role, status: opts.status ?? "active" } as never;
  vi.mocked(getCurrentAdminUser).mockResolvedValue(admin);
  vi.mocked(getAdminScopeContext).mockResolvedValue({ adminUser: admin, scopeError: opts.scopeError ?? null } as never);
  vi.mocked(getScopeLevelForSeason).mockResolvedValue(level as never);
}

const draft: QuestionDraft = {
  role: "mentee",
  label: "Câu mới",
  description: "",
  fieldType: "short_text",
  options: [],
  required: false,
  anchorField: null
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readApplicationFormTextOverrides).mockResolvedValue({
    ok: true,
    seasonId: "season-12",
    intakeBatchId: "batch-1",
    overrides: {}
  });
});

describe("quyền: chỉ admin + full_access", () => {
  it.each([
    ["admin", "full_access", true],
    ["admin", "operations", false],
    ["admin", null, false],
    ["super_admin", "full_access", false],
    ["core_team", "full_access", false],
    ["reviewer", "full_access", false]
  ])("%s + %s → %s", async (role, level, expected) => {
    signIn(role, level);
    expect(await canManageFormQuestionsForSeason("season-12")).toBe(expected);
  });

  it("tài khoản không active hoặc phạm vi đọc hỏng → từ chối", async () => {
    signIn("admin", "full_access", { status: "disabled" });
    expect(await canManageFormQuestionsForSeason("season-12")).toBe(false);
    signIn("admin", "full_access", { scopeError: "hỏng" });
    expect(await canManageFormQuestionsForSeason("season-12")).toBe(false);
  });

  it("hàm thuần cũng chỉ nhận admin + full_access", () => {
    expect(canManageApplicationFormQuestions({ role: "admin", status: "active", seasonScopeLevel: "full_access" })).toBe(true);
    expect(canManageApplicationFormQuestions({ role: "core_team", status: "active", seasonScopeLevel: "full_access" })).toBe(false);
  });

  it("người không đủ quyền gọi thẳng hàm ghi thì không có lệnh ghi nào", async () => {
    const calls = useClient();
    signIn("core_team", "full_access");
    expect((await createFormQuestion(draft)).ok).toBe(false);
    expect((await updateFormQuestion("q1", draft)).ok).toBe(false);
    expect((await archiveFormQuestion("q1")).ok).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe("ghi câu hỏi không đụng đơn đã nộp", () => {
  it("thêm câu: insert đúng bảng câu hỏi, đúng đợt", async () => {
    const calls = useClient();
    signIn("admin", "full_access");
    expect((await createFormQuestion(draft)).ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ op: "insert", table: "application_form_questions" });
    expect(calls[0].payload).toMatchObject({ intake_batch_id: "batch-1", role: "mentee", label: "Câu mới", sort_order: 20 });
  });

  it("xoá câu là xoá mềm (archived_at), không DELETE, không chạm applications", async () => {
    const calls = useClient();
    signIn("admin", "full_access");
    expect((await archiveFormQuestion("q1")).ok).toBe(true);
    expect(calls.every((c) => c.table === "application_form_questions")).toBe(true);
    expect(calls.some((c) => c.op === "delete")).toBe(false);
    expect(calls[0].payload).toHaveProperty("archived_at");
  });

  it("sửa câu chỉ cập nhật bảng câu hỏi", async () => {
    const calls = useClient();
    signIn("admin", "full_access");
    expect((await updateFormQuestion("q1", { ...draft, label: "Đổi" })).ok).toBe(true);
    expect(calls.map((c) => c.table)).toEqual(["application_form_questions"]);
  });
});

function fd(entries: Array<[string, string]>) {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
}

const Q = (over: Partial<FormQuestion>): FormQuestion => ({
  id: "q1",
  role: "mentee",
  label: "Màu yêu thích",
  description: "",
  fieldType: "single_choice",
  options: ["Đỏ", "Xanh"],
  required: false,
  sortOrder: 10,
  anchorField: null,
  ...over
});

describe("câu trả lời lưu kèm bản chụp", () => {
  it("bản chụp giữ nhãn và lựa chọn lúc nộp, không phụ thuộc câu hỏi về sau", () => {
    const question = Q({});
    const result = collectCustomAnswers([question], fd([["cq_q1", "Đỏ"]]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const payload = { custom_answers: JSON.parse(JSON.stringify(result.answers)) };
    // Admin sửa / xoá câu hỏi sau đó: đối tượng câu hỏi đổi, bản chụp đã lưu thì không.
    question.label = "Nhãn mới";
    question.options.splice(0);
    expect(readCustomAnswerSnapshots(payload)).toEqual([{ label: "Màu yêu thích", answer: "Đỏ" }]);
  });

  it("câu bắt buộc thiếu → lỗi; lựa chọn giả mạo bị loại", () => {
    expect(collectCustomAnswers([Q({ required: true })], fd([["cq_q1", "Tím"]])).ok).toBe(false);
    const multi = collectCustomAnswers(
      [Q({ fieldType: "multi_choice" })],
      fd([["cq_q1", "Đỏ"], ["cq_q1", "Giả"], ["cq_q1", "Đỏ"]])
    );
    expect(multi.ok && multi.answers[0].answer).toEqual(["Đỏ"]);
  });

  it("đơn cũ không có custom_answers vẫn đọc được (rỗng)", () => {
    expect(readCustomAnswerSnapshots({ university: "UEH" })).toEqual([]);
    expect(readCustomAnswerSnapshots(null)).toEqual([]);
  });
});

describe("kiểm nội dung + thứ tự", () => {
  it("câu chọn cần ≥ 2 lựa chọn; loại lạ bị từ chối", () => {
    expect(validateQuestionDraft({ role: "mentee", label: "X", description: "", fieldType: "single_choice", options: "A", required: null }).ok).toBe(false);
    expect(validateQuestionDraft({ role: "mentee", label: "X", description: "", fieldType: "file", options: "", required: null }).ok).toBe(false);
    expect(validateQuestionDraft({ role: "staff", label: "X", description: "", fieldType: "short_text", options: "", required: null }).ok).toBe(false);
    const ok = validateQuestionDraft({ role: "mentor", label: " X ", description: "", fieldType: "multi_choice", options: "A\nB\n\nA", required: "on" });
    expect(ok.ok && ok.draft).toMatchObject({ label: "X", options: ["A", "B"], required: true });
  });

  it("đổi chỗ chỉ trong cùng form", () => {
    const list = [
      { id: "a", role: "mentee" as const, anchorField: null, sortOrder: 10 },
      { id: "m", role: "mentor" as const, anchorField: null, sortOrder: 15 },
      { id: "b", role: "mentee" as const, anchorField: null, sortOrder: 20 }
    ];
    expect(planQuestionMove(list, "b", "up")).toEqual([
      { id: "b", sortOrder: 10 },
      { id: "a", sortOrder: 20 }
    ]);
    expect(planQuestionMove(list, "a", "up")).toBeNull();
  });
});
