import type { CrossBoard, CrossGroupRow, CrossMenteeRow, CrossMentorRow } from "@/lib/cross-mentoring-view-core";

export const mentee = (id: string, over: Partial<CrossMenteeRow> = {}): CrossMenteeRow => ({
  id, personId: null, code: "", name: `Mentee ${id}`, email: `${id}@example.test`, phone: "", year: "Năm 3", primaryMentorName: "", industry: "Nhân sự",
  position: "", topics: ["CV và phỏng vấn"], topicOther: "", problem: "", goal: "", level: "", talked: "", format: "Online",
  submittedAt: "2026-12-20T03:00:00Z", state: "waiting", profile: "linked", groupId: null, groupCode: null, groupCount: 0, primaryMentorIds: [], ...over
});
export const mentor = (id: string, over: Partial<CrossMentorRow> = {}): CrossMentorRow => ({
  id, personId: null, name: `Mentor ${id}`, email: `${id}@example.test`, phone: "", company: "", jobTitle: "", years: "", industries: ["Nhân sự"], industryOther: "",
  expertise: "", topics: "", format: "Online", used: 0, max: 1, submittedAt: "2026-12-20T03:00:00Z", profile: "linked", ...over
});
export const group = (id: string, over: Partial<CrossGroupRow> = {}): CrossGroupRow => ({
  id, code: `UEHCRM${id.padStart(4, "0")}`, field: "Nhân sự", status: "draft", mailStarted: false, mentorId: null, mentorName: "", createdById: "u1", createdByName: "Core",
  createdAt: "2026-12-20T03:00:00Z", finalizedAt: null, sentAt: null, cancelledAt: null, cancelReason: "", overLimitReason: "", memberIds: [], memberNames: [], ...over
});
export const board = (over: Partial<CrossBoard> = {}): CrossBoard => ({
  groups: [], mentees: [], mentors: [], forms: [], fields: ["Nhân sự", "Kế toán – Kiểm toán"],
  options: { mentee: { industry: [], topics: [], level: [], format: [], year: [], talked: [] }, mentor: { industries: ["Nhân sự", "Khác"], format: [] } }, ...over
});
