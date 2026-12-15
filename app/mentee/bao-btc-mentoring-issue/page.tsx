import type { Metadata } from "next";
import { MentoringIssuePublicPage } from "@/components/mentoring-issue/public-page";

/** Link công khai cho MENTEE báo ban tổ chức về mentor (không đăng nhập; mở ở middleware.ts). */
export const metadata: Metadata = { title: "Báo ban tổ chức — Mentoring issue", robots: { index: false, follow: false } };

export default function MenteeBaoBtcMentoringIssuePage() {
  return <MentoringIssuePublicPage vai="mentee" />;
}
