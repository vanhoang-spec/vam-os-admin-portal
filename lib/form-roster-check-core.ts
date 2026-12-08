/**
 * lib/form-roster-check-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Đối chiếu câu trả lời của một form tùy chỉnh với danh sách mentee/mentor chính thức của mùa
 * (Support team 25/10/2026): ai đã nộp, ai chưa, ai nộp mà không có trong danh sách.
 *
 * Khớp người nộp với danh sách theo thứ tự tin cậy:
 *   1. Email — email trong hồ sơ, hoặc email trên đơn mùa đó (người nộp hay dùng email khác).
 *   2. Số điện thoại — đã chuẩn hoá (+84 / 84 → 0, bỏ khoảng trắng và dấu).
 *   Email/SĐT phải trỏ tới ĐÚNG MỘT người mới tính là khớp chắc chắn ("đã nộp").
 *
 * VAM00040: dòng chỉ trùng MỘT PHẦN (chỉ trùng họ tên, hoặc email/SĐT trùng nhiều người cùng lúc)
 * không còn bị xếp vào "đã nộp" — chúng vào nhóm "Cần xem xét", liệt kê ĐỦ mọi ứng viên nghi trùng
 * kèm từng trường khớp / khác / thiếu. Không tự chọn một ứng viên. Người được nêu là ứng viên vẫn ở
 * "chưa nộp" cho tới khi có người duyệt (đợt 2).
 *
 * Email/SĐT khớp một người ở VAI KIA (vd. mentor nộp form mentee) thì người nộp nằm ở "ngoài danh
 * sách" kèm ghi chú, không được tính là đã nộp.
 *
 * Module thuần, không I/O.
 */
import { foldPersonName } from "@/lib/bulk-mail-core";
import { nameField, type CustomFormAnswers, type CustomFormField } from "@/lib/custom-form-core";

export type RosterCheckRole = "mentee" | "mentor";
export const ROSTER_CHECK_ROLES: readonly RosterCheckRole[] = ["mentee", "mentor"];
export const ROSTER_CHECK_ROLE_LABELS: Record<RosterCheckRole, string> = { mentee: "Mentee", mentor: "Mentor" };

export type RosterPerson = {
  personId: string;
  name: string;
  /** Email chính trước, rồi email trên đơn mùa đó. */
  emails: string[];
  phones: string[];
  roles: RosterCheckRole[];
};

export type FormSubmission = {
  responseId: string;
  createdAt: string;
  name: string;
  emails: string[];
  phones: string[];
};

export type MatchedBy = "email" | "phone" | "name" | "duyet";
export const MATCHED_BY_LABELS: Record<MatchedBy, string> = {
  email: "Email",
  phone: "Số điện thoại",
  name: "Họ tên — cần xem lại",
  duyet: "Admin duyệt tay"
};

/**
 * VAM00040 đợt 2: quyết định tay cho một dòng "Cần xem xét" (bảng custom_form_roster_decisions).
 * nguoi = lần nộp là của ứng viên personId; vai_khac = người ở vai kia; ngoai = người ngoài hệ thống.
 */
export type ReviewDecisionKind = "nguoi" | "vai_khac" | "ngoai";
export const REVIEW_DECISION_KINDS: readonly ReviewDecisionKind[] = ["nguoi", "vai_khac", "ngoai"];
export type ReviewDecision = { responseId: string; kind: ReviewDecisionKind; personId: string | null; decidedAt: string };
export function reviewDecisionLabel(kind: ReviewDecisionKind, role: RosterCheckRole): string {
  if (kind === "nguoi") return `Là ${ROSTER_CHECK_ROLE_LABELS[role].toLowerCase()} trong danh sách`;
  if (kind === "vai_khac") return `Là ${role === "mentee" ? "mentor" : "mentee"}, không phải ${ROSTER_CHECK_ROLE_LABELS[role].toLowerCase()}`;
  return "Người ngoài hệ thống";
}
/** Một dòng đã duyệt tay — hiện riêng để còn bỏ duyệt được. */
export type DecidedEntry = { submission: FormSubmission; decision: ReviewDecision; person: RosterPerson | null };

export type SubmittedEntry = {
  person: RosterPerson;
  /** Mới nhất trước. */
  submissions: FormSubmission[];
  /** Cách khớp tin cậy nhất trong các lần nộp. */
  matchedBy: MatchedBy;
};

export type OutsiderEntry = { submission: FormSubmission; note: string };

export type FieldMatch = "khop" | "khac" | "thieu";
export const FIELD_MATCH_LABELS: Record<FieldMatch, string> = { khop: "khớp", khac: "khác", thieu: "thiếu" };
export type ReviewCandidate = {
  person: RosterPerson;
  name: FieldMatch;
  email: FieldMatch;
  phone: FieldMatch;
};
/** Một lần nộp chỉ trùng một phần với người trong danh sách — chờ người xem xét. */
export type ReviewEntry = { submission: FormSubmission; candidates: ReviewCandidate[] };

/** "Nguyễn A: họ tên khớp, email khác, SĐT thiếu" — một dòng cho mỗi ứng viên. */
export function describeCandidate(c: ReviewCandidate): string {
  return `${c.person.name || "(không tên)"}: họ tên ${FIELD_MATCH_LABELS[c.name]}, email ${FIELD_MATCH_LABELS[c.email]}, SĐT ${FIELD_MATCH_LABELS[c.phone]}`;
}

export type RosterCheckResult = {
  role: RosterCheckRole;
  rosterSize: number;
  submitted: SubmittedEntry[];
  notSubmitted: RosterPerson[];
  outsiders: OutsiderEntry[];
  /** Trùng một phần — không tính đã nộp, không tính ngoài danh sách. */
  review: ReviewEntry[];
  /** Dòng trùng một phần đã có quyết định tay còn hợp lệ. */
  decided: DecidedEntry[];
};

export function normalizeMatchEmail(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

/** "+84 912 345 678", "84912345678", "0912.345.678" → "0912345678". Không đủ 9 chữ số thì bỏ. */
export function normalizeMatchPhone(value: unknown): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length === 11) digits = `0${digits.slice(2)}`;
  return digits.length >= 9 ? digits : "";
}

/** Ô họ tên — một định nghĩa, dùng chung với luật của form gắn sự kiện. */
export { nameField };

function texts(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v ?? ""));
  return value === undefined || value === null ? [] : [String(value)];
}

/** Họ tên, mọi email và mọi SĐT người nộp đã điền — kể cả ở câu đang ẩn: dữ liệu cũ vẫn là của họ. */
export function submissionIdentity(
  fields: CustomFormField[],
  response: { id: string; createdAt: string; answers: CustomFormAnswers }
): FormSubmission {
  const name = nameField(fields);
  const pick = (type: CustomFormField["type"], norm: (v: unknown) => string) =>
    Array.from(new Set(fields.filter((f) => f.type === type).flatMap((f) => texts(response.answers[f.id]).map(norm)).filter(Boolean)));
  return {
    responseId: response.id,
    createdAt: response.createdAt,
    name: name ? texts(response.answers[name.id]).join(" ").trim() : "",
    emails: pick("email", normalizeMatchEmail),
    phones: pick("phone", normalizeMatchPhone)
  };
}

function index(people: RosterPerson[], keys: (p: RosterPerson) => string[]): Map<string, RosterPerson[]> {
  const map = new Map<string, RosterPerson[]>();
  for (const person of people) {
    for (const key of Array.from(new Set(keys(person).filter(Boolean)))) map.set(key, [...(map.get(key) ?? []), person]);
  }
  return map;
}

const RANK: Record<MatchedBy, number> = { email: 0, phone: 1, name: 2, duyet: 3 };

export function checkFormAgainstRoster(input: {
  role: RosterCheckRole;
  /** Mọi thành viên chính thức của mùa, cả hai vai — để nhận ra người nộp nhầm vai. */
  people: RosterPerson[];
  submissions: FormSubmission[];
  /** Quyết định tay đã lưu cho vai này. Chỉ áp vào dòng trùng một phần — không đè khớp chắc chắn. */
  decisions?: ReviewDecision[];
}): RosterCheckResult {
  const decisionByResponse = new Map((input.decisions ?? []).map((d) => [d.responseId, d]));
  const decided: DecidedEntry[] = [];
  const target = input.people.filter((p) => p.roles.includes(input.role));
  const others = input.people.filter((p) => !p.roles.includes(input.role));
  // Chuẩn hoá cả hai phía ở đây, không trông vào người gọi: một email còn chữ hoa là một người nộp
  // bị báo "chưa nộp".
  const emailsOf = (list: string[]) => list.map(normalizeMatchEmail);
  const phonesOf = (list: string[]) => list.map(normalizeMatchPhone);
  const byEmail = index(target, (p) => emailsOf(p.emails));
  const byPhone = index(target, (p) => phonesOf(p.phones));
  const byName = index(target, (p) => [foldPersonName(p.name)]);
  const otherByEmail = index(others, (p) => emailsOf(p.emails));
  const otherByPhone = index(others, (p) => phonesOf(p.phones));

  const hits = new Map<string, SubmittedEntry>();
  const outsiders: OutsiderEntry[] = [];
  const review: ReviewEntry[] = [];
  const unique = (list: RosterPerson[] | undefined) => {
    const ids = new Set((list ?? []).map((p) => p.personId));
    return ids.size === 1 ? list![0] : null;
  };
  const firstUnique = (keys: string[], map: Map<string, RosterPerson[]>) => {
    for (const key of keys) {
      const person = unique(map.get(key));
      if (person) return person;
    }
    return null;
  };

  for (const submission of input.submissions) {
    const emails = emailsOf(submission.emails).filter(Boolean);
    const phones = phonesOf(submission.phones).filter(Boolean);
    let person: RosterPerson | null = firstUnique(emails, byEmail);
    let matchedBy: MatchedBy = "email";
    if (!person) {
      person = firstUnique(phones, byPhone);
      matchedBy = "phone";
    }
    if (person) {
      const entry = hits.get(person.personId) ?? { person, submissions: [], matchedBy };
      entry.submissions.push(submission);
      if (RANK[matchedBy] < RANK[entry.matchedBy]) entry.matchedBy = matchedBy;
      hits.set(person.personId, entry);
      continue;
    }
    // Trùng một phần: gom MỌI ứng viên theo email, SĐT, họ tên — không chọn hộ.
    const nameKey = foldPersonName(submission.name);
    const candidateMap = new Map<string, RosterPerson>();
    const add = (list: RosterPerson[] | undefined) => (list ?? []).forEach((p) => candidateMap.set(p.personId, p));
    emails.forEach((e) => add(byEmail.get(e)));
    phones.forEach((ph) => add(byPhone.get(ph)));
    if (nameKey) add(byName.get(nameKey));
    if (candidateMap.size) {
      const status = (mine: string[], theirs: string[]): FieldMatch =>
        !mine.length || !theirs.length ? "thieu" : mine.some((v) => theirs.includes(v)) ? "khop" : "khac";
      const candidates = Array.from(candidateMap.values())
        .map((p) => ({
          person: p,
          name: status(nameKey ? [nameKey] : [], foldPersonName(p.name) ? [foldPersonName(p.name)] : []),
          email: status(emails, emailsOf(p.emails).filter(Boolean)),
          phone: status(phones, phonesOf(p.phones).filter(Boolean))
        }))
        .sort((a, b) => a.person.name.localeCompare(b.person.name, "vi") || a.person.personId.localeCompare(b.person.personId));
      const decision = decisionByResponse.get(submission.responseId);
      // Quyết định "nguoi" chỉ còn hợp lệ khi người đó vẫn là ứng viên: dữ liệu đổi (người rời danh
      // sách, email sửa) thì dòng quay lại "Cần xem xét" thay vì lặng lẽ tính cho người không còn khớp.
      const chosen = decision?.kind === "nguoi" ? candidates.find((c) => c.person.personId === decision.personId)?.person ?? null : null;
      if (decision && chosen) {
        const entry = hits.get(chosen.personId) ?? { person: chosen, submissions: [], matchedBy: "duyet" as MatchedBy };
        entry.submissions.push(submission);
        hits.set(chosen.personId, entry);
        decided.push({ submission, decision, person: chosen });
        continue;
      }
      if (decision && decision.kind !== "nguoi") {
        outsiders.push({ submission, note: `Đã duyệt: ${reviewDecisionLabel(decision.kind, input.role)}` });
        decided.push({ submission, decision, person: null });
        continue;
      }
      review.push({ submission, candidates });
      continue;
    }
    const other = firstUnique(emails, otherByEmail) ?? firstUnique(phones, otherByPhone);
    outsiders.push({
      submission,
      note: other
        ? `Email/SĐT trùng ${other.roles.map((r) => ROSTER_CHECK_ROLE_LABELS[r].toLowerCase()).join(", ")} ${other.name} — không phải ${ROSTER_CHECK_ROLE_LABELS[input.role].toLowerCase()}`
        : ""
    });
  }

  const byNewest = (a: FormSubmission, b: FormSubmission) => b.createdAt.localeCompare(a.createdAt) || b.responseId.localeCompare(a.responseId);
  const byName2 = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "vi");
  const submitted = Array.from(hits.values()).map((e) => ({ ...e, submissions: [...e.submissions].sort(byNewest) }));
  return {
    role: input.role,
    rosterSize: target.length,
    submitted: submitted.sort((a, b) => byName2(a.person, b.person)),
    notSubmitted: target.filter((p) => !hits.has(p.personId)).sort(byName2),
    outsiders: outsiders.sort((a, b) => byNewest(a.submission, b.submission)),
    review: review.sort((a, b) => byNewest(a.submission, b.submission)),
    decided: decided.sort((a, b) => byNewest(a.submission, b.submission))
  };
}
