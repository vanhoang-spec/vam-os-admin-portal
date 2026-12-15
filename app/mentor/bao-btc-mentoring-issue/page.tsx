import type { Metadata } from "next";
import { MentoringIssuePublicPage } from "@/components/mentoring-issue/public-page";

/** Link công khai cho MENTOR báo ban tổ chức về mentee (không đăng nhập; mở ở middleware.ts). */
export const metadata: Metadata = { title: "Báo ban tổ chức — Mentoring issue", robots: { index: false, follow: false } };

export default function MentorBaoBtcMentoringIssuePage() {
  return <MentoringIssuePublicPage vai="mentor" />;
}
