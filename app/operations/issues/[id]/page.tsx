import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card, ErrorBox, PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canHandleMentoringIssues } from "@/lib/permissions";
import { chiTietIssue } from "@/lib/mentoring-issues";
import { TRANG_THAI_ISSUE_NHAN } from "@/lib/mentoring-issue-core";
import { mentoringIssueLabel } from "@/lib/mentoring-issue-options";
import { formatDateTime } from "@/lib/utils";
import { ISSUE_LIST_TEXT } from "../issue-list-page";
import { IssueUpdateForm } from "./update-form";

/** Chi tiết một báo cáo Mentoring issue. Link nghe bản thu được ký ngắn hạn, chỉ sau cổng quyền. */
export const dynamic = "force-dynamic";

function NoiDung({ chu, nghe, coBanThu }: { chu: string | null; nghe: string; coBanThu: boolean }) {
  if (!chu && !coBanThu) return <p className="text-slate-500">Không có.</p>;
  return (
    <div className="space-y-2">
      {chu ? <p className="whitespace-pre-wrap">{chu}</p> : null}
      {coBanThu ? (
        nghe ? (
          <audio controls preload="none" src={nghe} className="max-w-full" aria-label="Nghe bản thu" />
        ) : (
          <p className="text-xs text-red-700">Không mở được bản thu — tải lại trang để lấy link mới.</p>
        )
      ) : null}
    </div>
  );
}

export default async function IssueDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await getCurrentAdminUser();
  if (!admin?.id) redirect("/login");
  if (!canHandleMentoringIssues(admin.role)) redirect("/");
  const { id } = await params;
  const kq = await chiTietIssue(id);
  if (!kq.ok) {
    return (
      <>
        <PageHeader title="Mentoring issue" />
        <ErrorBox message={kq.error} />
      </>
    );
  }
  const issue = kq.value;
  if (!issue) notFound();
  const text = ISSUE_LIST_TEXT[issue.vai];
  const { doKhop } = issue;
  const link = (href: string, label: string) => (
    <Link href={href} className="ml-2 text-xs font-medium text-vam-green underline underline-offset-2">
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader title={`${text.title} — ${issue.tenNguoiBao}`} description={`Gửi lúc ${formatDateTime(issue.guiLuc)} (giờ Việt Nam)`} />
      <p className="mb-4 text-sm">
        <Link href={text.href} className="font-medium text-vam-green underline underline-offset-2">
          ← Về danh sách {text.title}
        </Link>
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase text-slate-500">Người gửi</dt>
                <dd className="font-medium">
                  {issue.tenNguoiBao} ({issue.vai === "mentor" ? "mentor" : "mentee"})
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Gửi lúc</dt>
                <dd>{formatDateTime(issue.guiLuc)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Mentor</dt>
                <dd>
                  {issue.tenMentor}
                  {doKhop.mentorPersonId ? link(`/people/${doKhop.mentorPersonId}`, "Hồ sơ") : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Mentee</dt>
                <dd>
                  {issue.tenMentee}
                  {doKhop.menteePersonId ? link(`/people/${doKhop.menteePersonId}`, "Hồ sơ") : null}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase text-slate-500">Cặp ghép mùa hiện tại</dt>
                <dd>
                  {doKhop.matchId ? (
                    link(`/matches/${doKhop.matchId}`, "Mở cặp ghép")
                  ) : (
                    <span className="text-slate-500">Chưa dò khớp được tên với một cặp ghép đang hoạt động (tên ghi đúng như người điền nhập).</span>
                  )}
                </dd>
              </div>
            </dl>
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Vấn đề đã chọn</h2>
            <ul className="ml-5 list-disc space-y-1 text-sm">
              {issue.vanDe.map((ma) => (
                <li key={ma}>{mentoringIssueLabel(ma, issue.vai)}</li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Nội dung khác</h2>
            <div className="text-sm">
              <NoiDung chu={issue.noiDungKhac} nghe={issue.noiDungKhacNghe} coBanThu={issue.coBanThuNoiDungKhac} />
            </div>
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Đề xuất của {issue.vai}</h2>
            <div className="text-sm">
              <NoiDung chu={issue.deXuat} nghe={issue.deXuatNghe} coBanThu={issue.coBanThuDeXuat} />
            </div>
          </Card>
        </div>
        <Card>
          <h2 className="mb-1 font-semibold">Xử lý</h2>
          <p className="mb-3 text-xs text-slate-500">
            Hiện tại: <b>{TRANG_THAI_ISSUE_NHAN[issue.trangThai]}</b>
            {issue.nguoiXuLyTen ? ` · ${issue.nguoiXuLyTen}` : ""}
            {issue.xuLyLuc ? ` · xử lý xong ${formatDateTime(issue.xuLyLuc)}` : ""}
          </p>
          <IssueUpdateForm id={issue.id} trangThai={issue.trangThai} ghiChu={issue.ghiChuNoiBo} />
        </Card>
      </div>
    </>
  );
}
