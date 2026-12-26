import type { CrossMailGroup, CrossMailMentee, CrossMailMentor, CrossMailRecipient } from "@/lib/cross-mail-core";

export const mailMentee = (id: string, over: Partial<CrossMailMentee> = {}): CrossMailMentee => ({
  id, name: `Mentee ${id}`, email: `${id}@example.test`, phone: "0900000000", hasProfile: true, year: "Năm 3", industry: "Nhân sự", position: "HR Intern",
  topics: ["CV và phỏng vấn"], problem: `Vấn đề ${id}`, goal: `Mục tiêu ${id}`, format: "Online", ...over
});
export const mailMentor = (over: Partial<CrossMailMentor> = {}): CrossMailMentor => ({
  id: "r", name: "Mentor R", email: "r@example.test", phone: "0911111111", hasProfile: true, gender: "female", company: "Công ty X", jobTitle: "HRBP", years: "8", expertise: "Tuyển dụng", ...over
});
export const mailRecipient = (role: "mentee" | "mentor", id: string, over: Partial<CrossMailRecipient> = {}): CrossMailRecipient => ({
  uncertain: false, guardId: over.lastSentId ?? null,
  role, registrationId: id, name: role === "mentor" ? "Mentor R" : `Mentee ${id}`, email: `${id}@example.test`, lastSentId: null, lastSentAt: null, lastError: "", sending: false, ...over
});
export const mailGroup = (id: string, menteeIds: string[], over: Partial<CrossMailGroup> = {}): CrossMailGroup => ({
  id, code: `UEHCRM000${id}`, field: "Nhân sự", status: "finalized", version: "v1", seasonLabel: "Mùa 11", mentor: mailMentor(), mentees: menteeIds.map((m) => mailMentee(m)),
  recipients: [...menteeIds.map((m) => mailRecipient("mentee", m)), mailRecipient("mentor", "r")], ...over
});
