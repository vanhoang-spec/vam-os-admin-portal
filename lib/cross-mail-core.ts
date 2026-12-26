/**
 * lib/cross-mail-core.ts — mail kết quả ghép nhóm Cross Mentoring (VAM00061 giai đoạn 4), phần thuần, không I/O.
 *
 * Mẫu mail là CHỮ THUẦN có ô {{…}} và **chữ đậm**. Cùng một hàm dựng thư chạy ở bản xem trước (trình duyệt) và lúc
 * gửi (máy chủ), nên cái người gửi thấy là cái người nhận đọc; chỉ khác link hồ sơ, mã của nó tạo ngay trước khi gửi.
 */
import type { CrossGroupStatus } from "@/lib/cross-mentoring-core";
import { MAX_BODY_LENGTH, MAX_SUBJECT_LENGTH, escapeHtmlValue } from "@/lib/email-templates-core";

export type CrossMailRole = "mentee" | "mentor";
export const CROSS_MAIL_ROLES: readonly CrossMailRole[] = ["mentee", "mentor"];
export const CROSS_MAIL_ROLE_LABELS: Record<CrossMailRole, string> = { mentee: "Mentee", mentor: "Mentor" };

export type CrossMailText = { subject: string; body: string };
export type CrossMailTexts = Record<CrossMailRole, CrossMailText>;

// ── Mẫu mặc định (đặc tả, thẻ Mail) ─────────────────────────────────────────

/** Còn chuỗi này trong thư thì không gửi. Tên và số hotline do BTC điền ở mẫu, không nằm trong mã nguồn công khai. */
export const CROSS_HOTLINE_TODO = "[BTC điền tên và số hotline]";

export const CROSS_MAIL_DEFAULTS: CrossMailTexts = {
  mentee: {
    subject: "THÔNG BÁO KẾT QUẢ GHÉP NHÓM CROSS MENTORING {{ma_nhom}} - UEH MENTORING {{mua_in_hoa}}",
    body: `Thân gửi bạn {{ho_ten}},

Ban Tổ chức UEH Mentoring {{mua}} xin chúc mừng bạn đã được ghép nhóm Cross Mentoring thành công.

**Mã nhóm: {{ma_nhom}}**
**Lĩnh vực: {{linh_vuc}}**

BTC hy vọng buổi trao đổi sắp tới sẽ mang đến cho bạn thêm góc nhìn mới và gợi ý cho nhu cầu bạn đã chia sẻ. Mentor chính vẫn là người đồng hành cùng bạn trong suốt mùa.

Để chuẩn bị tốt nhất, bạn vui lòng lưu ý các thông tin sau:

**1. THÔNG TIN CROSS MENTOR HỖ TRỢ**

{{ho_so_mentor}}

BTC khuyến khích bạn tìm hiểu thông tin về Cross Mentor và chủ động cùng nhóm liên hệ, tạo tiền đề thuận lợi cho buổi trao đổi.

**2. THÀNH VIÊN TRONG NHÓM**

{{danh_sach_thanh_vien}}

**3. VIỆC CẦN LÀM**

- Liên hệ các thành viên và cử đại diện liên hệ Mentor.
- Cả nhóm chuẩn bị câu hỏi trước buổi trao đổi.
- Sau 7 ngày chưa chốt được lịch, đại diện nhóm báo BTC để được hỗ trợ.

Thông tin liên hệ của Cross Mentor chỉ dùng trong nhóm, bạn vui lòng không chia sẻ ra ngoài và không chuyển tiếp thư này.

Cần hỗ trợ, bạn vui lòng liên hệ hotline: ${CROSS_HOTLINE_TODO}.

BTC chúc nhóm có một buổi trao đổi hiệu quả.

Trân trọng,

**BAN TỔ CHỨC UEH MENTORING {{mua_in_hoa}}**`
  },
  mentor: {
    subject: "THÔNG TIN NHÓM CROSS MENTORING {{ma_nhom}} - UEH MENTORING {{mua_in_hoa}}",
    body: `Kính gửi {{xung_ho}} {{ho_ten}},

Ban Tổ chức UEH Mentoring {{mua}} xin chân thành cảm ơn {{xung_ho}} đã đăng ký làm Cross Mentor và dành thời gian hỗ trợ các bạn Mentee.

BTC trân trọng gửi {{xung_ho}} các thông tin sau:

**1. THÔNG TIN NHÓM MENTEE ĐỒNG HÀNH**

**Mã nhóm: {{ma_nhom}}**
**Lĩnh vực: {{linh_vuc}}**

{{ho_so_mentee}}

**2. NHU CẦU CỦA NHÓM**

{{van_de_tung_thanh_vien}}

Mong muốn đạt được:
{{mong_muon}}

Hình thức ưu tiên: {{hinh_thuc}}.

**3. BƯỚC TIẾP THEO**

{{xung_ho}} có thể chủ động liên hệ với Mentee để buổi Cross Mentoring sớm diễn ra.

Cần hỗ trợ, {{xung_ho}} vui lòng liên hệ hotline: ${CROSS_HOTLINE_TODO}.

Đường dẫn hồ sơ có thông tin liên hệ của Mentee, {{xung_ho}} vui lòng không chuyển tiếp thư này.

Kính chúc {{xung_ho}} và nhóm có những trao đổi nhiều giá trị.

Trân trọng,

**BAN TỔ CHỨC UEH MENTORING {{mua_in_hoa}}**`
  }
};

// ── Ô điền ──────────────────────────────────────────────────────────────────

const COMMON_SLOTS = {
  ho_ten: "Họ tên người nhận",
  ma_nhom: "Mã nhóm",
  linh_vuc: "Lĩnh vực của nhóm",
  mua: "Tên mùa, ví dụ Mùa 12",
  mua_in_hoa: "Tên mùa viết hoa"
};
export const CROSS_MAIL_SLOTS: Record<CrossMailRole, Record<string, string>> = {
  mentee: {
    ...COMMON_SLOTS,
    ten_mentor: "Họ tên Cross Mentor",
    ho_so_mentor: "Cross Mentor và link Xem hồ sơ (chưa có hồ sơ thì hiện thông tin từ form)",
    danh_sach_thanh_vien: "Họ tên, email, số điện thoại các thành viên"
  },
  mentor: {
    ...COMMON_SLOTS,
    xung_ho: "Anh hoặc Chị theo câu Giới tính, thiếu thì Anh/Chị",
    ho_so_mentee: "Từng mentee: link Xem hồ sơ, email, số điện thoại",
    van_de_tung_thanh_vien: "Vấn đề của từng mentee",
    mong_muon: "Kết quả mong muốn của từng mentee",
    hinh_thuc: "Hình thức mentee ưu tiên"
  }
};

const SLOT = /\{\{\s*([a-z0-9_]{1,40})\s*\}\}/g;

/** Kiểm một bản tiêu đề + nội dung, cả khi lưu mẫu lẫn khi sửa riêng cho một lần gửi. */
export function validateCrossMailText(role: CrossMailRole, input: { subject?: unknown; body?: unknown } | null | undefined): { ok: true; text: CrossMailText } | { ok: false; message: string } {
  const label = `Mail ${CROSS_MAIL_ROLE_LABELS[role]}`;
  const subject = String(input?.subject ?? "").replace(/\s+/g, " ").trim();
  const body = String(input?.body ?? "").replace(/\r\n/g, "\n").trim();
  if (!subject || !body) return { ok: false, message: `${label}: tiêu đề và nội dung không được để trống.` };
  if (subject.length > MAX_SUBJECT_LENGTH) return { ok: false, message: `${label}: tiêu đề tối đa ${MAX_SUBJECT_LENGTH} ký tự.` };
  if (body.length > MAX_BODY_LENGTH) return { ok: false, message: `${label}: nội dung tối đa ${MAX_BODY_LENGTH} ký tự.` };
  const all = `${subject}\n${body}`;
  const unknown = Array.from(all.matchAll(SLOT)).map((m) => m[1]).filter((key) => !Object.hasOwn(CROSS_MAIL_SLOTS[role], key));
  if (unknown.length) return { ok: false, message: `${label}: không có ô ${Array.from(new Set(unknown)).map((key) => `{{${key}}}`).join(", ")}.` };
  // Ô gõ hỏng ({{ho ten}}, thiếu một ngoặc) không khớp mẫu nào nên sẽ tới tay người nhận nguyên dạng.
  if (/\{\{|\}\}/.test(all.replace(SLOT, ""))) return { ok: false, message: `${label}: có ô điền viết sai dấu ngoặc {{ }}.` };
  return { ok: true, text: { subject, body } };
}

/** Lý do chưa gửi được dù mẫu hợp lệ. */
export function crossMailTodo(text: CrossMailText): string | null {
  return `${text.subject}\n${text.body}`.includes("[BTC điền") ? "Nội dung mail còn chỗ “[BTC điền …]”. Vui lòng điền trước khi gửi." : null;
}

// ── Dữ liệu của một nhóm ────────────────────────────────────────────────────

export type CrossMailMentee = {
  id: string; name: string; email: string; phone: string; hasProfile: boolean;
  year: string; industry: string; position: string; topics: string[]; problem: string; goal: string; format: string;
};
export type CrossMailMentor = {
  id: string; name: string; email: string; phone: string; hasProfile: boolean;
  gender: "male" | "female" | null; company: string; jobTitle: string; years: string; expertise: string;
};
export type CrossMailRecipient = {
  role: CrossMailRole;
  registrationId: string;
  name: string;
  email: string;
  /** Lá thư chắc chắn đã gửi gần nhất cho người này. */
  lastSentId: string | null;
  lastSentAt: string | null;
  /** Lần gửi gần nhất bị lỗi. Rỗng khi chưa gửi hoặc lần gần nhất đã đi. */
  lastError: string;
  /** Sau lá thư chắc chắn đã gửi gần nhất còn có lần gửi không rõ kết quả: thư đó có thể đã tới người nhận. */
  uncertain: boolean;
  /** Lá thư đã đi HOẶC có thể đã đi gần nhất; database so với nó để chặn gửi trùng. */
  guardId: string | null;
  sending: boolean;
};
export type CrossMailGroup = {
  id: string;
  code: string;
  field: string;
  status: CrossGroupStatus;
  version: string;
  seasonLabel: string;
  mentor: CrossMailMentor;
  mentees: CrossMailMentee[];
  recipients: CrossMailRecipient[];
};

export function crossSalutation(gender: string | null | undefined): string {
  return gender === "male" ? "Anh" : gender === "female" ? "Chị" : "Anh/Chị";
}

// ── Dựng thư ────────────────────────────────────────────────────────────────

/** Một mẩu trong dòng: chữ, chữ đậm, hoặc link. `url` null = bản xem trước, link chưa có mã. */
type Piece = string | { bold: string } | { link: string; url: string | null };
type Value = string | Piece[][];

const contact = (person: { email: string; phone: string }) => [person.email && `Email: ${person.email}`, person.phone && `Số điện thoại: ${person.phone}`].filter(Boolean).join(". ");
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
/** Câu trả lời nhiều dòng giữ nguyên xuống dòng, nhưng không để dòng trống chen giữa thư. */
const answer = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const perMentee = (mentees: CrossMailMentee[], note: (m: CrossMailMentee) => string, of: (m: CrossMailMentee) => string): Piece[][] =>
  mentees.flatMap((m) => {
    const [first = "Không ghi", ...rest] = answer(of(m));
    return [["- ", { bold: oneLine(m.name) }, `${note(m)}: ${first}`], ...rest.map((line) => [line])] as Piece[][];
  });

/** `profileUrl`: link hồ sơ của một đăng ký, null khi chỉ xem trước. Chỉ được hỏi cho người CÓ hồ sơ. */
function slotValues(group: CrossMailGroup, recipient: Pick<CrossMailRecipient, "role" | "name">, profileUrl: (registrationId: string) => string | null): Record<string, Value> {
  const { mentor, mentees } = group;
  const common = { ho_ten: oneLine(recipient.name), ma_nhom: group.code, linh_vuc: group.field, mua: group.seasonLabel, mua_in_hoa: group.seasonLabel.toLocaleUpperCase("vi") };
  const view = (id: string): Piece => ({ link: "Xem hồ sơ", url: profileUrl(id) });
  if (recipient.role === "mentee") {
    const form: Array<[string, string]> = [
      ["Đơn vị công tác", mentor.company],
      ["Chức danh", mentor.jobTitle],
      ["Số năm kinh nghiệm", mentor.years],
      ["Lĩnh vực chuyên sâu", mentor.expertise]
    ];
    return {
      ...common,
      ten_mentor: oneLine(mentor.name),
      ho_so_mentor: mentor.hasProfile
        ? [["Hồ sơ Mentor: ", { bold: oneLine(mentor.name) }, " — ", view(mentor.id)]]
        : [["Mentor: ", { bold: oneLine(mentor.name) }], ...form.filter(([, v]) => v).map(([label, v]) => [`${label}: ${oneLine(v)}`]), [contact(mentor)]],
      danh_sach_thanh_vien: mentees.map((m) => ["- ", { bold: oneLine(m.name) }, `. ${contact(m)}`])
    };
  }
  return {
    ...common,
    xung_ho: crossSalutation(mentor.gender),
    ho_so_mentee: mentees.flatMap((m, i): Piece[][] => {
      const about = [m.year, m.industry && `quan tâm ${m.industry}`, m.position && `vị trí ${m.position}`].filter(Boolean).map((v) => oneLine(String(v))).join(", ");
      return [
        m.hasProfile ? [`Hồ sơ Mentee ${i + 1}: `, { bold: oneLine(m.name) }, " — ", view(m.id)] : [`Mentee ${i + 1}: `, { bold: oneLine(m.name) }],
        ...(m.hasProfile || !about ? [] : [[about]]),
        [contact(m)]
      ];
    }),
    van_de_tung_thanh_vien: perMentee(mentees, (m) => (m.topics.length ? ` (${oneLine(m.topics.join(", "))})` : ""), (m) => m.problem),
    mong_muon: perMentee(mentees, () => "", (m) => m.goal),
    hinh_thuc: Array.from(new Set(mentees.map((m) => oneLine(m.format)).filter(Boolean))).join(", ") || "Chưa ghi"
  };
}

const pieceText = (p: Piece) => (typeof p === "string" ? p : "bold" in p ? p.bold : `${p.link}${p.url ? `: ${p.url}` : ""}`);
const pieceHtml = (p: Piece) => {
  if (typeof p === "string") return escapeHtmlValue(p);
  if ("bold" in p) return `<strong>${escapeHtmlValue(p.bold)}</strong>`;
  return p.url ? `<a href="${escapeHtmlValue(p.url)}" style="color:#16834c">${escapeHtmlValue(p.link)}</a>` : `<u style="color:#16834c">${escapeHtmlValue(p.link)}</u>`;
};
const valueText = (v: Value) => (typeof v === "string" ? v : v.map((line) => line.map(pieceText).join("")).join("\n"));
const valueHtml = (v: Value) => (typeof v === "string" ? escapeHtmlValue(v) : v.map((line) => line.map(pieceHtml).join("")).join("<br />"));

const BOLD = /\*\*([^*\n]+)\*\*/g;
const URL_IN_TEXT = /https?:\/\/[^\s<{}]*[^\s<{}.,;:)\]]/g;

/**
 * Dựng một lá thư. Mẫu được thoát HTML và đổi định dạng TRƯỚC, giá trị điền vào SAU cùng trong một lượt: câu trả lời
 * của mentee có gõ thẻ HTML, `**` hay `{{…}}` thì vẫn chỉ là chữ.
 */
export function renderCrossMail(input: {
  text: CrossMailText;
  group: CrossMailGroup;
  recipient: Pick<CrossMailRecipient, "role" | "name">;
  profileUrl?: (registrationId: string) => string | null;
}): { subject: string; text: string; html: string } {
  const values = slotValues(input.group, input.recipient, input.profileUrl ?? (() => null));
  const fill = (template: string, as: (v: Value) => string) => template.replace(SLOT, (whole, key: string) => (Object.hasOwn(values, key) ? as(values[key]) : whole));
  const paragraphs = escapeHtmlValue(input.text.body)
    .replace(BOLD, "<strong>$1</strong>")
    .replace(URL_IN_TEXT, (url) => `<a href="${url}" style="color:#16834c">${url}</a>`)
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, "<br />")}</p>`)
    .join("");
  return {
    subject: oneLine(fill(input.text.subject, valueText)),
    text: fill(input.text.body.replace(BOLD, "$1"), valueText),
    html: `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#14352a">${fill(paragraphs, valueHtml)}</div>`
  };
}

// ── Chọn người nhận ─────────────────────────────────────────────────────────

export const crossMailKey = (groupId: string, r: Pick<CrossMailRecipient, "role" | "registrationId">) => `${groupId}:${r.role}:${r.registrationId}`;

/**
 * Tick sẵn: người chưa có thư nào đi, kể cả người lỗi; trừ người có thư không rõ kết quả, vì thư đó có thể đã tới.
 * `renotifyMentor`: vừa đổi thành viên nên báo lại cho Mentor, nội dung mới nên không phải gửi trùng.
 */
export function defaultCrossMailPicks(groups: readonly CrossMailGroup[], renotifyMentor: boolean): string[] {
  return groups.flatMap((g) => g.recipients.filter((r) => !r.sending && ((!r.lastSentId && !r.uncertain) || (renotifyMentor && r.role === "mentor"))).map((r) => crossMailKey(g.id, r)));
}
