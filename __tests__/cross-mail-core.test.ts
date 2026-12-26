/** Mail ghép nhóm Cross Mentoring: dựng thư từ mẫu, chặn mẫu hỏng, và chữ người ngoài gõ không thành định dạng. */
import { describe, expect, it } from "vitest";
import { CROSS_MAIL_DEFAULTS, crossMailTodo, defaultCrossMailPicks, renderCrossMail, validateCrossMailText } from "@/lib/cross-mail-core";
import { mailGroup, mailMentee, mailMentor, mailRecipient } from "./support/cross-mail";

const url = (id: string) => `https://os.example.test/ho-so/${id}`;
const mentorMail = (group = mailGroup("1", ["a", "b"]), body = CROSS_MAIL_DEFAULTS.mentor.body) =>
  renderCrossMail({ text: { ...CROSS_MAIL_DEFAULTS.mentor, body }, group, recipient: { role: "mentor", name: group.mentor.name }, profileUrl: url });
const menteeMail = (group = mailGroup("1", ["a", "b"])) =>
  renderCrossMail({ text: CROSS_MAIL_DEFAULTS.mentee, group, recipient: { role: "mentee", name: "Mentee a" }, profileUrl: url });

describe("mẫu mặc định", () => {
  it("mail Mentee: mã, mùa của nhóm, một link hồ sơ Mentor, đủ thành viên, nhắc không chuyển tiếp", () => {
    const mail = menteeMail();
    expect(mail.subject).toBe("THÔNG BÁO KẾT QUẢ GHÉP NHÓM CROSS MENTORING UEHCRM0001 - UEH MENTORING MÙA 11");
    expect(mail.text).toContain("Thân gửi bạn Mentee a,");
    expect(mail.text).toContain("UEH Mentoring Mùa 11");
    expect(mail.text).toContain(`Hồ sơ Mentor: Mentor R — Xem hồ sơ: ${url("r")}`);
    expect(mail.html.match(/<a /g)).toHaveLength(1);
    expect(mail.text).toContain("- Mentee b. Email: b@example.test. Số điện thoại: 0900000000");
    expect(mail.text).toContain("không chuyển tiếp thư này");
    expect(mail.text + mail.html).not.toMatch(/\{\{|\*\*/);
  });

  it("mail Mentor: xưng hô, mỗi mentee một link đúng người, nhu cầu từng người", () => {
    const mail = mentorMail(mailGroup("1", ["a", "b", "c", "d", "e"]));
    expect(mail.text).toContain("Kính gửi Chị Mentor R,");
    for (const id of ["a", "b", "c", "d", "e"]) expect(mail.html).toContain(`<strong>Mentee ${id}</strong> — <a href="${url(id)}"`);
    expect(mail.html.match(/<a /g)).toHaveLength(5);
    expect(mail.text).toContain("- Mentee a (CV và phỏng vấn): Vấn đề a");
    expect(mail.text).toContain("- Mentee b: Mục tiêu b");
    expect(mail.text).toContain("Hình thức ưu tiên: Online.");
    expect(mail.text + mail.html).not.toMatch(/\{\{|\*\*/);
  });

  it.each([["male", "Anh"], ["female", "Chị"], [null, "Anh/Chị"]] as const)("giới tính %s → %s", (gender, word) => {
    expect(mentorMail(mailGroup("1", ["a"], { mentor: mailMentor({ gender }) })).text).toContain(`Kính gửi ${word} Mentor R,`);
  });

  it("chưa có hồ sơ: không có link, hiện thông tin từ form", () => {
    const mentee = menteeMail(mailGroup("1", ["a"], { mentor: mailMentor({ hasProfile: false }) }));
    expect(mentee.html).not.toContain("Xem hồ sơ");
    expect(mentee.text).toContain("Đơn vị công tác: Công ty X");
    expect(mentee.text).toContain("Email: r@example.test. Số điện thoại: 0911111111");
    const mentor = mentorMail(mailGroup("1", ["a", "b"], { mentees: [mailMentee("a", { hasProfile: false }), mailMentee("b")] }));
    expect(mentor.html.match(/Xem hồ sơ/g)).toHaveLength(1);
    expect(mentor.text).toContain("Mentee 1: Mentee a\nNăm 3, quan tâm Nhân sự, vị trí HR Intern\nEmail: a@example.test");
  });

  it("không chứa số điện thoại nào, và chưa điền hotline thì chưa gửi được", () => {
    for (const text of Object.values(CROSS_MAIL_DEFAULTS)) {
      expect(text.body).not.toMatch(/\d{8,}/);
      expect(crossMailTodo(text)).toContain("BTC điền");
      expect(crossMailTodo({ ...text, body: text.body.replace(/\[BTC[^\]]*\]/, "Lan (số máy)") })).toBeNull();
    }
  });
});

describe("chữ người điền form gõ", () => {
  it("thẻ HTML, dấu đậm và ô điền trong câu trả lời chỉ là chữ", () => {
    const evil = `<img src=x onerror=alert(1)> **đậm** {{ma_nhom}} $& "'`;
    const mail = mentorMail(mailGroup("1", ["a"], { mentees: [mailMentee("a", { problem: evil, name: "<b>A</b>" })] }));
    expect(mail.html).not.toMatch(/<img|<b>/);
    expect(mail.html).toContain("&lt;img src=x onerror=alert(1)&gt; **đậm** {{ma_nhom}} $&amp;");
    expect(mail.text).toContain(evil);
  });

  it("mẫu do BTC gõ cũng được thoát; link http bấm được, không nuốt dấu câu", () => {
    const { html } = mentorMail(undefined, "<script>x</script> xem https://a.test/b?c=1&d=2.");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('<a href="https://a.test/b?c=1&amp;d=2" style="color:#16834c">https://a.test/b?c=1&amp;d=2</a>.');
  });
});

describe("kiểm mẫu", () => {
  it.each([
    ["trống", { subject: " ", body: "x" }, "không được để trống"],
    ["ô lạ", { subject: "x", body: "{{ho_so_mentee}}" }, "{{ho_so_mentee}}"],
    ["ô thừa hưởng của Object", { subject: "x", body: "{{constructor}}" }, "{{constructor}}"],
    ["ô gõ hỏng", { subject: "x", body: "{{ho ten}}" }, "sai dấu ngoặc"],
    ["quá dài", { subject: "x".repeat(201), body: "x" }, "tối đa 200"]
  ])("%s", (_name, text, message) => {
    const result = validateCrossMailText("mentee", text);
    expect(result.ok ? "" : result.message).toContain(message);
  });
  it("mẫu mặc định hợp lệ", () => {
    for (const role of ["mentee", "mentor"] as const) expect(validateCrossMailText(role, CROSS_MAIL_DEFAULTS[role]).ok).toBe(true);
  });
});

it("tick sẵn người chưa nhận / bị lỗi; đổi thành viên thì thêm Mentor", () => {
  const g = mailGroup("1", ["a", "b"], {
    recipients: [mailRecipient("mentee", "a", { lastSentId: "m1" }), mailRecipient("mentee", "b", { lastError: "x" }), mailRecipient("mentee", "c", { sending: true }), mailRecipient("mentor", "r", { lastSentId: "m2" })]
  });
  expect(defaultCrossMailPicks([g], false)).toEqual(["1:mentee:b"]);
  expect(defaultCrossMailPicks([g], true)).toEqual(["1:mentee:b", "1:mentor:r"]);
});

it("lần gửi trước không rõ kết quả: không tick sẵn, trừ Mentor cần báo lại sau khi đổi thành viên", () => {
  const maybe = { lastError: "x", uncertain: true, guardId: "m1" };
  const g = mailGroup("1", ["a", "b"], { recipients: [mailRecipient("mentee", "a", maybe), mailRecipient("mentee", "b"), mailRecipient("mentor", "r", maybe)] });
  expect(defaultCrossMailPicks([g], false)).toEqual(["1:mentee:b"]);
  expect(defaultCrossMailPicks([g], true)).toEqual(["1:mentee:b", "1:mentor:r"]);
});
