import Link from "next/link";
import { redirect } from "next/navigation";
import { ErrorBox, PageHeader, SimpleTable } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canHandleMentoringIssues } from "@/lib/permissions";
import { dsIssue, type IssueDong } from "@/lib/mentoring-issues";
import { TRANG_THAI_ISSUE, TRANG_THAI_ISSUE_NHAN, laTrangThaiIssue } from "@/lib/mentoring-issue-core";
import { mentoringIssueShortLabel, type MentoringIssueRole } from "@/lib/mentoring-issue-options";
import { formatDateTime } from "@/lib/utils";

/**
 * Danh sách Mentoring issue của MỘT chiều. vai = vai người báo:
 *   "mentor" → Mentee's issue (mentor báo về mentee)   /operations/issues/mentee
 *   "mentee" → Mentor's issue (mentee báo về mentor)   /operations/issues/mentor
 * Cổng quyền kiểm ở trang VÀ ở lib/mentoring-issues.ts (fail-closed).
 */
export const ISSUE_LIST_TEXT: Record<MentoringIssueRole, { title: string; description: string; href: string; nguoiGui: string; doiPhuong: string }> = {
  mentor: {
    title: "Mentee's issue",
    description: "Mentor báo ban tổ chức về mentee của mình, qua link công khai /mentor/bao-btc-mentoring-issue.",
    href: "/operations/issues/mentee",
    nguoiGui: "Mentor (người gửi)",
    doiPhuong: "Mentee"
  },
  mentee: {
    title: "Mentor's issue",
    description: "Mentee báo ban tổ chức về mentor của mình, qua link công khai /mentee/bao-btc-mentoring-issue.",
    href: "/operations/issues/mentor",
    nguoiGui: "Mentee (người gửi)",
    doiPhuong: "Mentor"
  }
};

type Dong = IssueDong & { guiLucChu: string; vanDeChu: string; trangThaiChu: string };

export async function IssueListPage({ vai, trangThai }: { vai: MentoringIssueRole; trangThai?: string }) {
  const admin = await getCurrentAdminUser();
  if (!admin?.id) redirect("/login");
  if (!canHandleMentoringIssues(admin.role)) redirect("/");
  const text = ISSUE_LIST_TEXT[vai];
  const loc = laTrangThaiIssue(trangThai) ? trangThai : null;

  const kq = await dsIssue(vai);
  const tatCa = kq.ok ? kq.value.rows : [];
  const rows: Dong[] = tatCa
    .filter((r) => !loc || r.trangThai === loc)
    .map((r) => ({
      ...r,
      guiLucChu: formatDateTime(r.guiLuc),
      vanDeChu: r.vanDe.map(mentoringIssueShortLabel).join(" · "),
      trangThaiChu: TRANG_THAI_ISSUE_NHAN[r.trangThai]
    }));
  const dem = (t: string | null) => (t ? tatCa.filter((r) => r.trangThai === t).length : tatCa.length);

  const tab = (t: string | null, label: string) => {
    const active = loc === t;
    return (
      <Link
        key={label}
        href={t ? `${text.href}?trang_thai=${t}` : text.href}
        className={`rounded-md border px-3 py-1.5 text-sm font-medium ${active ? "border-vam-green bg-vam-green text-white" : "border-vam-line bg-white text-vam-ink hover:bg-slate-50"}`}
        aria-current={active ? "page" : undefined}
      >
        {label} ({dem(t)})
      </Link>
    );
  };

  return (
    <>
      <PageHeader title={text.title} description={text.description} />
      <ErrorBox message={kq.ok ? null : kq.error} />
      {kq.ok && kq.value.catBot ? <ErrorBox message="Danh sách quá dài, chỉ hiện các báo cáo mới nhất." /> : null}
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Lọc theo trạng thái">
        {tab(null, "Tất cả")}
        {TRANG_THAI_ISSUE.map((t) => tab(t, TRANG_THAI_ISSUE_NHAN[t]))}
      </nav>
      <SimpleTable<Dong>
        rows={rows}
        getHref={(r) => `/operations/issues/${r.id}`}
        columns={[
          { key: "guiLucChu", label: "Gửi lúc (giờ VN)", nowrap: true },
          { key: "tenNguoiBao", label: text.nguoiGui, truncate: false },
          { key: "tenDoiPhuong", label: text.doiPhuong, truncate: false },
          { key: "vanDeChu", label: "Vấn đề", truncate: false },
          { key: "trangThaiChu", label: "Trạng thái", badge: true }
        ]}
        footer={{ guiLucChu: <span className="font-semibold">Tổng: {rows.length} báo cáo</span> }}
      />
    </>
  );
}
