/**
 * Mentoring issue — dò tên người điền gõ với mentor/mentee/cặp ghép của mùa hiện tại, để gắn link hồ sơ.
 * Thuần, không I/O. Tách khỏi lib/mentoring-issue-core.ts để form công khai không kéo theo bulk-mail-core.
 */
import { foldPersonName } from "@/lib/bulk-mail-core";

export type CapGhep = { id: string; mentorPersonId: string; menteePersonId: string };
export type KetQuaDoKhop = { mentorPersonId: string | null; menteePersonId: string | null; matchId: string | null };

/**
 * Dò tên với các cặp ghép đang hoạt động của mùa hiện tại. So sau khi bỏ dấu, chữ hoa, khoảng trắng.
 * Chỉ gắn link khi khớp DUY NHẤT — hai người trùng tên thì để trống, đừng đoán sai người.
 * Không khớp không chặn gì: đây chỉ là tiện ích cho ban tổ chức.
 */
export function doKhopTen(input: {
  tenMentor: string;
  tenMentee: string;
  capGhep: readonly CapGhep[];
  tenNguoi: ReadonlyMap<string, string>;
}): KetQuaDoKhop {
  const keyMentor = foldPersonName(input.tenMentor);
  const keyMentee = foldPersonName(input.tenMentee);
  const khop = (personId: string, key: string) => Boolean(key) && foldPersonName(input.tenNguoi.get(personId)) === key;
  const mentors = new Set(input.capGhep.map((c) => c.mentorPersonId).filter((id) => khop(id, keyMentor)));
  const mentees = new Set(input.capGhep.map((c) => c.menteePersonId).filter((id) => khop(id, keyMentee)));
  const cap = input.capGhep.filter((c) => mentors.has(c.mentorPersonId) && mentees.has(c.menteePersonId));
  if (cap.length === 1) {
    return { mentorPersonId: cap[0].mentorPersonId, menteePersonId: cap[0].menteePersonId, matchId: cap[0].id };
  }
  return {
    mentorPersonId: mentors.size === 1 ? Array.from(mentors)[0] : null,
    menteePersonId: mentees.size === 1 ? Array.from(mentees)[0] : null,
    matchId: null
  };
}
