/**
 * lib/cross-form-core.ts — form tùy chỉnh ↔ đăng ký Cross Mentoring (VAM00061 giai đoạn 2), phần thuần, không I/O.
 *
 * Form gắn vai Cross vẫn là form tùy chỉnh bình thường, BTC sửa câu hỏi tự do. Bảng đăng ký thì cần biết câu nào là
 * "Số nhóm tối đa", câu nào là "Nhóm ngành". `cross_map` giữ liên kết đó theo MÃ câu hỏi: sửa chữ không đứt. Mục
 * chưa có liên kết thì đoán theo nhãn, và trình tạo form hiện kết quả để BTC chọn lại.
 */
import {
  answerText,
  dedupeEmailField,
  firstBranchPage,
  foldLabel,
  nameField,
  responseColumns,
  splitPages,
  type CustomFormAnswers,
  type CustomFormField,
  type CustomFormFieldType
} from "@/lib/custom-form-core";

export const CROSS_FORM_ROLES = ["mentee", "mentor"] as const;
export type CrossFormRole = (typeof CROSS_FORM_ROLES)[number];
export const CROSS_FORM_ROLE_LABELS: Record<CrossFormRole, string> = { mentee: "Đăng ký của Mentee", mentor: "Đăng ký của Mentor" };

/** Đúng nguyên văn BTC 22/12/2026. */
export const CROSS_NO_MATCH_MESSAGE =
  "Email hoặc số điện thoại chưa khớp với thông tin đã đăng ký UEH Mentoring. Vui lòng kiểm tra lại hoặc liên hệ BTC.";
export const CROSS_THROTTLED_MESSAGE = "Bạn đã thử nhiều lần. Vui lòng thử lại sau 1 giờ hoặc liên hệ BTC.";

export type CrossMap = Record<string, string>;
export type CrossFormSettings = { role: CrossFormRole; seasonId: string; matchProfile: boolean; map: CrossMap };

type Slot = { key: string; label: string; types: readonly CustomFormFieldType[]; guess: RegExp; required?: true; list?: true };

const TEXT: readonly CustomFormFieldType[] = ["short_text", "long_text", "number"];
const CHOICE: readonly CustomFormFieldType[] = ["single_choice", "dropdown", "multi_choice"];
const ONE_CHOICE: readonly CustomFormFieldType[] = ["single_choice", "dropdown"];

const COMMON: readonly Slot[] = [
  { key: "full_name", label: "Họ và tên", types: ["short_text"], guess: /(^|\s)ten(\s|$)/, required: true },
  { key: "phone", label: "Số điện thoại", types: ["phone"], guess: /./, required: true }
];

/** `key` trùng tên cột của bảng đăng ký. `guess` so với nhãn đã bỏ dấu, chữ thường. */
export const CROSS_SLOTS: Record<CrossFormRole, readonly Slot[]> = {
  mentee: [
    ...COMMON,
    { key: "year_of_study", label: "Sinh viên năm mấy", types: CHOICE, guess: /nam may|nam hoc|sinh vien nam/ },
    { key: "mentee_code", label: "Code Mentee", types: TEXT, guess: /code|ma mentee/ },
    { key: "primary_mentor_name", label: "Mentor chính", types: TEXT, guess: /mentor chinh/ },
    { key: "industry", label: "Nhóm ngành", types: ONE_CHOICE, guess: /nganh/ },
    { key: "position", label: "Vị trí / lĩnh vực cụ thể", types: TEXT, guess: /vi tri|linh vuc/ },
    { key: "topics", label: "Chủ đề cần hỗ trợ", types: CHOICE, guess: /chu de.*ho tro/, list: true },
    { key: "topic_other", label: "Chủ đề khác", types: TEXT, guess: /khac/ },
    { key: "problem", label: "Vấn đề đang gặp", types: TEXT, guess: /van de/ },
    { key: "goal", label: "Mong muốn đạt được", types: TEXT, guess: /mong muon|muc tieu/ },
    { key: "level", label: "Mức độ hiện tại", types: CHOICE, guess: /muc do/ },
    { key: "talked_to_primary", label: "Đã trao đổi với Mentor chính", types: CHOICE, guess: /trao doi.*mentor chinh/ },
    { key: "meeting_format", label: "Hình thức", types: CHOICE, guess: /hinh thuc/ }
  ],
  mentor: [
    ...COMMON,
    { key: "gender", label: "Giới tính", types: ONE_CHOICE, guess: /gioi tinh/, required: true },
    { key: "company", label: "Đơn vị công tác", types: TEXT, guess: /don vi|cong ty/ },
    { key: "job_title", label: "Chức danh", types: TEXT, guess: /chuc danh|chuc vu/ },
    { key: "years_experience", label: "Số năm kinh nghiệm", types: [...TEXT, ...CHOICE], guess: /nam kinh nghiem/ },
    { key: "industries", label: "Nhóm ngành", types: CHOICE, guess: /nganh/, list: true },
    { key: "industry_other", label: "Ngành khác", types: TEXT, guess: /khac/ },
    { key: "expertise", label: "Lĩnh vực chuyên sâu", types: TEXT, guess: /chuyen sau|chuyen mon/ },
    { key: "topics", label: "Chủ đề có thể hỗ trợ", types: TEXT, guess: /chu de/ },
    { key: "max_groups_per_month", label: "Số nhóm tối đa mỗi tháng", types: ONE_CHOICE, guess: /so nhom/, required: true },
    { key: "meeting_format", label: "Hình thức", types: CHOICE, guess: /hinh thuc/ }
  ]
};

export function crossRoleOf(value: unknown): CrossFormRole | null {
  return value === "mentee" || value === "mentor" ? value : null;
}

/** Câu hỏi dùng được cho một mục: đang hiện và đúng loại. */
export function crossSlotOptions(fields: CustomFormField[], slot: Pick<Slot, "types">): CustomFormField[] {
  return fields.filter((f) => !f.hidden && slot.types.includes(f.type));
}

/**
 * Liên kết đang có hiệu lực. Lựa chọn đã lưu được giữ khi câu hỏi còn dùng được; "" là BTC chủ ý bỏ trống (mục không
 * bắt buộc). Còn lại đoán theo nhãn trong số câu chưa ai nhận.
 */
export function resolveCrossMap(fields: CustomFormField[], role: CrossFormRole, saved: unknown): CrossMap {
  const chosen = (saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}) as Record<string, unknown>;
  const map: CrossMap = {};
  const used = new Set<string>();
  const slots = CROSS_SLOTS[role];
  for (const slot of slots) {
    const id = chosen[slot.key];
    if (id === "" && !slot.required) map[slot.key] = "";
    else if (typeof id === "string" && !used.has(id) && crossSlotOptions(fields, slot).some((f) => f.id === id)) {
      map[slot.key] = id;
      used.add(id);
    }
  }
  for (const slot of slots) {
    if (map[slot.key] !== undefined) continue;
    const free = crossSlotOptions(fields, slot).filter((f) => !used.has(f.id));
    const found = slot.key === "full_name" ? nameField(free) : free.find((f) => slot.guess.test(foldLabel(f.label)));
    if (!found) continue;
    map[slot.key] = found.id;
    used.add(found.id);
  }
  return map;
}

/** Số nhóm của một lựa chọn như "2 nhóm/tháng"; chỉ 1 hoặc 2. */
export function crossMaxGroups(option: string): 1 | 2 | null {
  const number = /\d+/.exec(option)?.[0];
  return number === "1" ? 1 : number === "2" ? 2 : null;
}

export function crossGender(option: string): "male" | "female" | null {
  const folded = foldLabel(option);
  return folded === "nam" ? "male" : folded === "nu" ? "female" : null;
}

/** Vì sao form chưa nhận đăng ký Cross được; null = được. */
export function crossFormProblem(fields: CustomFormField[], cross: Pick<CrossFormSettings, "role" | "map">): string | null {
  const map = resolveCrossMap(fields, cross.role, cross.map);
  const byId = new Map(fields.map((f) => [f.id, f]));
  const email = dedupeEmailField(fields);
  if (!email) return "Form Cross Mentoring cần một trường Email bắt buộc (không ẩn).";
  const needed = [email];
  for (const slot of CROSS_SLOTS[cross.role]) {
    if (!slot.required) continue;
    const field = byId.get(map[slot.key] ?? "");
    if (!field) return `Form Cross Mentoring cần câu hỏi cho mục “${slot.label}”.`;
    if (!field.required) return `Câu “${field.label}” dùng cho mục “${slot.label}” của Cross Mentoring nên phải là câu bắt buộc.`;
    needed.push(field);
  }
  const branch = firstBranchPage(fields);
  if (branch !== null) {
    const pages = splitPages(fields);
    const late = needed.find((f) => pages.findIndex((p) => p.fields.some((x) => x.id === f.id)) > branch);
    if (late) return `Form có rẽ nhánh: câu “${late.label}” phải nằm trước hoặc cùng trang với chỗ rẽ nhánh đầu tiên, để ai cũng được hỏi.`;
  }
  const quota = byId.get(map.max_groups_per_month ?? "");
  const badQuota = quota?.options.find((o) => crossMaxGroups(o) === null);
  if (badQuota !== undefined) return `Câu “${quota?.label}”: lựa chọn “${badQuota}” phải ghi 1 hoặc 2 nhóm.`;
  const gender = byId.get(map.gender ?? "");
  if (gender && !(["male", "female"] as const).every((g) => gender.options.some((o) => crossGender(o) === g))) {
    return `Câu “${gender.label}” cần có hai lựa chọn “Nam” và “Nữ” để mail xưng hô đúng.`;
  }
  return null;
}

/**
 * Câu danh sách ngành: BTC sửa và xóa được lựa chọn cả khi đã có câu trả lời (BTC 24/12/2026). Đăng ký giữ chữ đã
 * chọn, không trỏ vào danh sách, nên đăng ký cũ không đổi.
 */
export function crossFreeOptionFields(fields: CustomFormField[], cross: Pick<CrossFormSettings, "role" | "map"> | null): ReadonlySet<string> {
  if (!cross) return new Set();
  const id = resolveCrossMap(fields, cross.role, cross.map)[cross.role === "mentee" ? "industry" : "industries"];
  return new Set(id ? [id] : []);
}

/** Câu trả lời đã kiểm → các cột của bảng đăng ký. `answers` giữ cả chữ câu hỏi lúc gửi, theo thứ tự trên form. */
export function buildCrossRegistration(
  fields: CustomFormField[],
  answers: CustomFormAnswers,
  cross: Pick<CrossFormSettings, "role" | "map">
): Record<string, unknown> {
  const map = resolveCrossMap(fields, cross.role, cross.map);
  const email = dedupeEmailField(fields);
  const out: Record<string, unknown> = {
    email: email ? answerText(answers[email.id]) : "",
    answers: responseColumns(fields)
      .map(({ id, label }) => ({ id, label, value: answers[id] }))
      .filter((a) => a.value !== undefined)
  };
  for (const slot of CROSS_SLOTS[cross.role]) {
    const value = map[slot.key] ? answers[map[slot.key]] : undefined;
    if (slot.list) out[slot.key] = value === undefined ? [] : Array.isArray(value) ? value : [value];
    else if (slot.key === "gender") out.gender = crossGender(answerText(value));
    else if (slot.key === "max_groups_per_month") out.max_groups_per_month = crossMaxGroups(answerText(value));
    else out[slot.key] = answerText(value) || null;
  }
  return out;
}
