import { describe, expect, it } from "vitest";
import { BUILTIN_FIELDS, findBuiltinField } from "@/lib/application-form-catalog";
import { optionEditPolicy } from "@/lib/application-form-option-edits-core";
import { validateBuiltinWording } from "@/lib/application-form-questions-core";
import { countsAsSameSeasonDuplicate } from "@/lib/supplementary-intake-core";
import { computeSyncPlan, sameValue, selectOverwrites, type SyncItem } from "@/lib/supplementary-form-sync-core";

const item = (over: Partial<SyncItem>): SyncItem => ({ key: "w:x", title: "X", main: null, variant: null, base: null, ...over });

describe("VAM00054 đợt 2 — kế hoạch đồng bộ một chiều", () => {
  it("bỏ qua mục form chính không đổi so với mốc", () => {
    expect(computeSyncPlan([item({ main: { label: "A" }, base: { label: "A" }, variant: { label: "B" } })])).toEqual([]);
  });
  it("mục chưa tuỳ chỉnh riêng → auto, được ghi đè", () => {
    const plan = computeSyncPlan([item({ main: { label: "Mới" }, base: { label: "Cũ" }, variant: { label: "Cũ" } })]);
    expect(plan[0].status).toBe("auto");
    expect(selectOverwrites(plan, new Set()).has("w:x")).toBe(true);
  });
  it("mục đã tuỳ chỉnh riêng → xung đột, mặc định KHÔNG ghi đè, tick thì ghi", () => {
    const plan = computeSyncPlan([item({ main: { label: "Mới" }, base: { label: "Cũ" }, variant: { label: "Riêng" } })]);
    expect(plan[0].status).toBe("conflict");
    expect(selectOverwrites(plan, new Set()).size).toBe(0);
    expect(selectOverwrites(plan, new Set(["w:x"])).has("w:x")).toBe(true);
  });
  it("bổ sung đã giống form chính → same, không ghi", () => {
    const plan = computeSyncPlan([item({ main: { label: "Mới" }, base: { label: "Cũ" }, variant: { label: "Mới" } })]);
    expect(plan[0].status).toBe("same");
    expect(selectOverwrites(plan, new Set(["w:x"])).size).toBe(0);
  });
  it("câu hỏi mới ở form chính (chưa có mốc) → auto thêm vào bổ sung", () => {
    const plan = computeSyncPlan([item({ key: "q:1", main: { label: "Q" }, base: undefined, variant: null })]);
    expect(plan[0].status).toBe("auto");
    expect(plan[0].summary).toContain("mới");
  });
  it("câu xoá ở form chính mà bổ sung đã sửa riêng → xung đột", () => {
    const plan = computeSyncPlan([item({ key: "q:1", main: null, base: { label: "Q" }, variant: { label: "Q sửa" } })]);
    expect(plan[0].status).toBe("conflict");
  });
  it("so sánh không phụ thuộc thứ tự khoá", () => {
    expect(sameValue({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
  });
});

describe("VAM00054 đợt 2 — form bổ sung dùng danh mục form mentee, câu khoá vẫn khoá", () => {
  it("cùng danh mục", () => {
    expect(BUILTIN_FIELDS.mentee_bo_sung).toBe(BUILTIN_FIELDS.mentee);
  });
  it("câu khoá không sửa chữ được ở form bổ sung", () => {
    const locked = BUILTIN_FIELDS.mentee.find((f) => f.locked)!;
    expect(validateBuiltinWording({ role: "mentee_bo_sung", fieldKey: locked.key, label: "x", description: "" }).ok).toBe(false);
    expect(optionEditPolicy("mentee_bo_sung", locked.key)).toBeNull();
    const open = BUILTIN_FIELDS.mentee.find((f) => !f.locked)!;
    expect(findBuiltinField("mentee_bo_sung", open.key)).toBeDefined();
  });
});

describe("VAM00054 đợt 2 — không chặn chéo", () => {
  it("form chính: mọi đơn cùng mùa đều tính trùng (không đổi)", () => {
    expect(countsAsSameSeasonDuplicate({}, false)).toBe(true);
    expect(countsAsSameSeasonDuplicate({ intake_channel: "bo_sung" }, false)).toBe(true);
  });
  it("form bổ sung: chỉ đơn bổ sung khác mới tính trùng", () => {
    expect(countsAsSameSeasonDuplicate({}, true)).toBe(false);
    expect(countsAsSameSeasonDuplicate(null, true)).toBe(false);
    expect(countsAsSameSeasonDuplicate({ intake_channel: "bo_sung" }, true)).toBe(true);
  });
});
