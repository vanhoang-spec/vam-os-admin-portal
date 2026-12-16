import Link from "next/link";
import { redirect } from "next/navigation";
import { ErrorBox, PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { listEmailBatches } from "@/lib/bulk-mail";
import { RECAP_NOTICE_AUDIENCE } from "@/lib/bulk-mail-recap-notice-core";
import { evaluateEmailGate } from "@/lib/email-core";
import { getMailSeason, listEmailTemplates } from "@/lib/email-templates";
import { canSendBulkEmail } from "@/lib/permissions";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";
import { resolveSeasonContext, SeasonAccessDeniedError } from "@/lib/season-context";
import { formatDateTime } from "@/lib/utils";
import { RecapNoticePanel } from "./recap-notice-panel";

export const dynamic = "force-dynamic";

/** Server action của trang chạy trong cùng trần này; gửi thư tuần tự nên cần như trang Mail. */
export const maxDuration = 60;

export const metadata = { title: "Gửi email thông báo recap — VAM OS" };

const TITLE = "Gửi email thông báo recap";
const noAccess = (text: string) => <PageHeader title="Không có quyền truy cập" description={text} />;

/** VAM00044: admin chủ động gửi mail thông báo recap. Quyền như nút gửi của trang Mail, fail-closed. */
export default async function RecapNoticePage(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = (await props.searchParams) ?? {};
  const adminUser = await getCurrentAdminUser();
  if (!adminUser) redirect("/login");
  if (!canSendBulkEmail(adminUser.role)) return noAccess("Chỉ quản trị viên gửi được thư hàng loạt.");

  const failed = (message: string) => (
    <>
      <PageHeader title={TITLE} description="Chưa mở được trang gửi thư." />
      <ErrorBox message={message} />
    </>
  );
  const scopeContext = await getAdminScopeContext();
  if (scopeContext.scopeError) return failed(scopeContext.scopeError);

  const seasonParam = Array.isArray(searchParams.season) ? searchParams.season[0] : searchParams.season;
  const seasonContext = await resolveSeasonContext(seasonParam).catch((error: unknown) => {
    if (error instanceof SeasonAccessDeniedError) return null;
    throw error;
  });
  if (!seasonContext || !(await canOperateSeason(scopeContext, seasonContext.selectedSeasonId))) {
    return noAccess("Bạn không có phạm vi vận hành trên mùa này.");
  }
  const mailSeason = await getMailSeason();
  if (!mailSeason.ok) return failed(mailSeason.error);
  if (mailSeason.id !== seasonContext.selectedSeasonId) {
    return failed(
      `Mẫu thư và lô gửi chỉ chạy cho mùa đang vận hành (${mailSeason.code}). Đổi mùa đang xem sang ${mailSeason.code} rồi mở lại trang này.`
    );
  }

  const [templates, batches] = await Promise.all([listEmailTemplates(mailSeason.id), listEmailBatches(mailSeason.id, 50)]);
  if (templates.error) return failed(templates.error);
  if (batches.error) return failed(batches.error);
  const gate = evaluateEmailGate(process.env);

  return (
    <>
      <PageHeader
        title={TITLE}
        description={`Gửi cho mentee đang tham gia mùa ${mailSeason.code} (mỗi thư mang số recap riêng), cho mentor (thư tổng hợp recap của các mentee mình hướng dẫn), hoặc cả hai; lọc được theo tình trạng recap.`}
      />
      <p className="mb-4 text-sm">
        <Link
          href={`/operations/recaps${seasonParam ? `?season=${encodeURIComponent(seasonParam)}` : ""}`}
          className="text-vam-green hover:underline"
        >
          ← Về trang Tất cả recap
        </Link>
      </p>
      {!gate.canSend ? <ErrorBox message={`Hệ thống đang không gửi thư được. ${gate.reason ?? ""}`} /> : null}
      <RecapNoticePanel
        seasonId={mailSeason.id}
        templates={templates.rows
          .filter((row) => row.status !== "archived")
          .map((row) => ({ id: row.id, name: row.name, subject: row.subject, approved: row.status === "approved" }))}
        runningBatches={batches.rows
          .filter((row) => row.audience === RECAP_NOTICE_AUDIENCE && row.status === "running")
          .map((row) => ({
            id: row.id,
            note: row.note,
            requestedCount: row.requestedCount,
            sentCount: row.sentCount,
            createdAt: formatDateTime(row.createdAt)
          }))}
      />
    </>
  );
}
