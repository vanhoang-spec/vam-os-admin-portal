import { MentoringIssueForm } from "@/components/mentoring-issue/issue-form";
import { MENTORING_ISSUE_FORM_TEXT, type MentoringIssueRole } from "@/lib/mentoring-issue-options";

/**
 * Khung trang công khai của hai link Mentoring issue. Không đọc database, không đọc tài khoản: trang
 * này không có gì của hệ thống để lộ.
 */
export function MentoringIssuePublicPage({ vai }: { vai: MentoringIssueRole }) {
  const text = MENTORING_ISSUE_FORM_TEXT[vai];
  const doiPhuong = text.counterpartRole;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-2xl rounded-xl border border-vam-line bg-white p-5 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-vam-green">Vietnam Alumni Mentoring</p>
        <h1 className="mt-1 text-xl font-bold text-vam-ink">{text.title}</h1>
        <p className="mt-2 text-sm text-slate-600">
          Nếu bạn và {doiPhuong} của mình chưa có buổi gặp đầu tiên, hãy cho ban tổ chức biết vướng mắc ở đâu. Thông tin chỉ ban tổ chức đọc.
        </p>
        <div className="mt-6">
          <MentoringIssueForm vai={vai} />
        </div>
      </div>
    </main>
  );
}
