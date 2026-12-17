/**
 * lib/application-form-option-edits-core.ts — VAM00055: admin sửa / thêm / ẩn / đổi thứ tự
 * LỰA CHỌN TRẢ LỜI của các câu có sẵn trên /apply/mentor, /apply/mentee.
 *
 * Nguyên tắc giữ dữ liệu:
 *   - Đơn lưu MÃ lựa chọn (vd. "if_scheduled_well"), không lưu chữ. Sửa chữ một lựa chọn có
 *     sẵn chỉ đổi chữ hiện trên form; mã giữ nguyên nên chấm điểm, ghép cặp, xuất file,
 *     điều kiện "Khác" (mã "other" / "OTHER") chạy như cũ.
 *   - "Xoá" một lựa chọn có sẵn = ẩn khỏi form (hidden). Đơn cũ đã chọn nó giữ nguyên.
 *   - Lựa chọn THÊM MỚI lấy mã = đúng chữ lúc thêm (chỗ đọc đơn gặp mã lạ thì in nguyên mã,
 *     nên đơn / file xuất hiện đúng chữ đó). Mã đó không đổi khi sửa chữ về sau.
 *   - Câu mà nghiệp vụ tính theo mã (ghép cặp, duyệt hồ sơ, báo cáo) thuộc nhóm "codes":
 *     sửa chữ, ẩn, đổi thứ tự được, KHÔNG thêm mã mới.
 *   - Câu khoá trong catalog (giới tính, trường, sức chứa, hình thức gặp mentor, kênh liên
 *     lạc…) không có trong bảng dưới: không sửa gì.
 *   - Không có dòng tuỳ chỉnh (hoặc tuỳ chỉnh trùng mặc định) = form y hệt mã nguồn.
 *
 * Phần thuần, an toàn cho cả client lẫn server.
 */
import {
  MENTEE_APPLICATION_FIELD_OPTIONS,
  MENTOR_APPLICATION_FIELD_OPTIONS,
  type FormOption
} from "@/lib/application-form-options";
import { findBuiltinField } from "@/lib/application-form-catalog";
import { isFormQuestionRole, type FormQuestionRole } from "@/lib/application-form-questions-core";

export type OptionEditPolicy = "open" | "codes";

/**
 * Câu nào sửa được lựa chọn, và tới đâu. Không có tên ở đây = không sửa được lựa chọn.
 * "codes": mã được lib/match-profile-core, lib/matching-round2, lib/application-approvals,
 * báo cáo tuyển / phỏng vấn đọc theo — chỉ sửa chữ, ẩn, đổi thứ tự.
 */
const BASE_OPTION_EDIT_POLICY = {
  mentor: {
    current_city: "open",
    years_of_experience: "codes",
    industry_primary: "codes",
    function_primary: "codes",
    secondary_industries_functions: "codes",
    highest_degree: "open",
    prior_vam_involvement: "open",
    sme_mentoring_experience: "open",
    can_attend_orientation: "open",
    open_to_intro_call: "open",
    meeting_frequency: "open",
    preferred_language: "open",
    activities_willing_to_support: "open",
    referrer_or_source: "open"
  },
  mentee: {
    school_or_faculty: "codes",
    year_of_study: "codes",
    target_industry: "codes",
    target_function: "codes",
    target_soft_skills: "open",
    meeting_format_preference: "open",
    mentor_gender_preference: "open",
    training_topics_interest: "open",
    available_for_interview: "open",
    available_for_kickoff: "open",
    referrer_or_source: "open"
  }
} satisfies Record<"mentor" | "mentee", Readonly<Record<string, OptionEditPolicy>>>;

export const OPTION_EDIT_POLICY: Readonly<Record<FormQuestionRole, Readonly<Record<string, OptionEditPolicy>>>> = {
  ...BASE_OPTION_EDIT_POLICY,
  mentee_bo_sung: BASE_OPTION_EDIT_POLICY.mentee
};

export const OPTION_LABEL_MAX = 200;
export const OPTION_COUNT_MAX = 40;

/** Mã có nghĩa riêng ở server (bật ô "ghi rõ"), không cho lựa chọn mới chiếm. */
const RESERVED_VALUES = ["other", "OTHER"];

/** Một dòng đã lưu: đủ danh sách theo thứ tự, lựa chọn có sẵn bị ẩn vẫn giữ để biết là ẩn. */
export type StoredOption = { value: string; label: string; hidden?: boolean };

/** Lựa chọn đang hiện trên form công khai, theo mã trường. Thiếu = mặc định trong mã. */
export type BuiltinOptionOverrides = Record<string, FormOption[]>;

/** Dòng trong trình sửa: lựa chọn có sẵn (builtin) hay thêm mới. */
export type OptionEditorRow = { value: string; label: string; hidden: boolean; builtin: boolean; defaultLabel: string };

export function optionEditPolicy(role: FormQuestionRole, fieldKey: string): OptionEditPolicy | null {
  const field = findBuiltinField(role, fieldKey);
  if (!field || field.locked) return null;
  return OPTION_EDIT_POLICY[role][fieldKey] ?? null;
}

export function defaultFieldOptions(role: FormQuestionRole, fieldKey: string): readonly FormOption[] {
  const table = role === "mentor" ? MENTOR_APPLICATION_FIELD_OPTIONS : MENTEE_APPLICATION_FIELD_OPTIONS;
  const list = table[fieldKey] ?? [];
  // secondary_industries_functions ghép hai danh sách; form cũng bỏ mã trùng như vậy.
  return Array.from(new Map(list.map((option) => [option.value, { value: option.value, label: option.label }])).values());
}

function parseStored(raw: unknown): StoredOption[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredOption[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const value = typeof entry.value === "string" ? entry.value : "";
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!value || !label) continue;
    out.push({ value, label, ...(entry.hidden === true ? { hidden: true } : {}) });
  }
  return out;
}

/**
 * Danh sách cho trình sửa: theo thứ tự đã lưu; lựa chọn có sẵn mà dòng lưu không nhắc
 * (vd. mã nguồn thêm sau) nối vào cuối, đang hiện. Mã có sẵn đã bị gỡ khỏi mã nguồn bị bỏ;
 * câu "codes" không nhận mã ngoài danh sách có sẵn.
 */
export function editorRows(role: FormQuestionRole, fieldKey: string, stored: unknown): OptionEditorRow[] {
  const policy = optionEditPolicy(role, fieldKey);
  const defaults = defaultFieldOptions(role, fieldKey);
  const defaultLabel = new Map(defaults.map((option) => [option.value, option.label]));
  const rows: OptionEditorRow[] = [];
  const seen = new Set<string>();
  if (policy) {
    for (const entry of parseStored(stored)) {
      if (seen.has(entry.value)) continue;
      const builtin = defaultLabel.has(entry.value);
      if (!builtin && policy !== "open") continue;
      seen.add(entry.value);
      rows.push({
        value: entry.value,
        label: entry.label,
        hidden: entry.hidden === true,
        builtin,
        defaultLabel: defaultLabel.get(entry.value) ?? ""
      });
    }
  }
  for (const option of defaults) {
    if (seen.has(option.value)) continue;
    rows.push({ value: option.value, label: option.label, hidden: false, builtin: true, defaultLabel: option.label });
  }
  return rows;
}

/** Lựa chọn đang hiện của một câu, hoặc null nếu y hệt mặc định (form giữ nguyên mã nguồn). */
export function resolveFieldOptions(role: FormQuestionRole, fieldKey: string, stored: unknown): FormOption[] | null {
  if (!optionEditPolicy(role, fieldKey)) return null;
  const rows = editorRows(role, fieldKey, stored);
  const visible = rows.filter((row) => !row.hidden).map((row) => ({ value: row.value, label: row.label }));
  if (visible.length === 0) return null;
  const defaults = defaultFieldOptions(role, fieldKey);
  const same =
    visible.length === defaults.length &&
    visible.every((option, i) => option.value === defaults[i].value && option.label === defaults[i].label);
  return same ? null : visible;
}

/** Gom các dòng database của một form thành bảng lựa chọn đang hiện. */
export function buildOptionOverrides(
  role: FormQuestionRole,
  rows: ReadonlyArray<{ field_key?: unknown; options?: unknown }>
): BuiltinOptionOverrides {
  const out: BuiltinOptionOverrides = {};
  for (const row of rows) {
    const key = String(row.field_key ?? "");
    const resolved = resolveFieldOptions(role, key, row.options);
    if (resolved) out[key] = resolved;
  }
  return out;
}

export type ValidatedOptionEdit =
  | { ok: true; role: FormQuestionRole; fieldKey: string; options: StoredOption[] | null }
  | { ok: false; message: string };

/**
 * Kiểm danh sách admin gửi lên (JSON: [{ value, label, hidden }], value rỗng = thêm mới).
 * Trả `options: null` khi danh sách trùng mặc định (= xoá tuỳ chỉnh).
 * Câu khoá / mã lạ / thêm mã vào câu "codes" bị từ chối ở đây, không chỉ ẩn nút.
 */
export function validateOptionEdit(input: { role: unknown; fieldKey: unknown; options: unknown }): ValidatedOptionEdit {
  if (!isFormQuestionRole(input.role)) return { ok: false, message: "Form không hợp lệ (mentor / mentee)." };
  const role = input.role;
  const fieldKey = String(input.fieldKey ?? "");
  const policy = optionEditPolicy(role, fieldKey);
  if (!policy) return { ok: false, message: "Lựa chọn của câu này bị khoá, không sửa được." };

  let parsed: unknown = input.options;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return { ok: false, message: "Danh sách lựa chọn không đọc được. Tải lại trang rồi thử lại." };
    }
  }
  if (!Array.isArray(parsed)) return { ok: false, message: "Danh sách lựa chọn không đọc được." };
  if (parsed.length > OPTION_COUNT_MAX) return { ok: false, message: `Tối đa ${OPTION_COUNT_MAX} lựa chọn.` };

  const defaults = defaultFieldOptions(role, fieldKey);
  const defaultValues = new Set(defaults.map((option) => option.value));
  const taken = new Set<string>();
  const takenFolded = new Set<string>([...RESERVED_VALUES, ...defaults.map((o) => o.value)].map((v) => v.toLowerCase()));
  const out: StoredOption[] = [];

  for (const item of parsed) {
    if (!item || typeof item !== "object") return { ok: false, message: "Danh sách lựa chọn không hợp lệ." };
    const entry = item as Record<string, unknown>;
    const label = String(entry.label ?? "").replace(/\s+/g, " ").trim();
    const rawValue = typeof entry.value === "string" ? entry.value : "";
    const hidden = entry.hidden === true;
    if (!label) return { ok: false, message: "Có lựa chọn đang để trống chữ." };
    if (label.length > OPTION_LABEL_MAX) return { ok: false, message: `Mỗi lựa chọn tối đa ${OPTION_LABEL_MAX} ký tự.` };

    if (rawValue && defaultValues.has(rawValue)) {
      if (taken.has(rawValue)) return { ok: false, message: "Danh sách lựa chọn bị lặp." };
      taken.add(rawValue);
      out.push({ value: rawValue, label, ...(hidden ? { hidden: true } : {}) });
      continue;
    }
    if (policy !== "open") {
      return { ok: false, message: "Câu này chỉ sửa chữ, ẩn hoặc đổi thứ tự lựa chọn — không thêm được lựa chọn mới vì ghép cặp / báo cáo dùng mã của nó." };
    }
    // Lựa chọn thêm mới: đã lưu trước đó thì giữ mã cũ; mới tinh thì mã = chữ.
    const value = rawValue || label;
    if (taken.has(value)) return { ok: false, message: `Lựa chọn "${label}" bị trùng.` };
    if (!rawValue && takenFolded.has(value.toLowerCase())) {
      return { ok: false, message: `Lựa chọn "${label}" trùng với một lựa chọn có sẵn — sửa chữ hoặc bật lại lựa chọn đó.` };
    }
    if (hidden) continue; // ẩn một lựa chọn thêm mới = bỏ hẳn; đơn cũ vẫn giữ mã của nó.
    taken.add(value);
    takenFolded.add(value.toLowerCase());
    out.push({ value, label });
  }

  // Lựa chọn có sẵn không được gửi lên thì coi như vẫn hiện (không lỡ tay làm mất).
  for (const option of defaults) {
    if (!taken.has(option.value)) out.push({ value: option.value, label: option.label });
  }
  if (!out.some((option) => !option.hidden)) return { ok: false, message: "Phải còn ít nhất một lựa chọn đang hiện." };

  const isDefault =
    out.length === defaults.length &&
    out.every((option, i) => !option.hidden && option.value === defaults[i].value && option.label === defaults[i].label);
  return { ok: true, role, fieldKey, options: isDefault ? null : out };
}
