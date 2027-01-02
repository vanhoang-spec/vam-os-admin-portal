import { redirect } from "next/navigation";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getApplications, getMyApplicationReviews } from "@/lib/data";
import { canHandleMentoringIssues, canReview } from "@/lib/permissions";
import { getAdminScopeContext, getScopeFilter } from "@/lib/program-scope";
import { buildMyWorkItems, type MyWorkSourceApplication } from "@/lib/my-work";
import { getBookedInterviewTimes } from "@/lib/interview-schedule";
import { ErrorBox, PageHeader } from "@/components/ui";
import { MyWorkClient } from "./my-work-client";
import { CanDocBaoLoi } from "@/components/bao-loi/can-doc-bao-loi";
import { CanDocMaThanhVien } from "@/components/can-doc-ma-thanh-vien";
import { canBrowseParticipants } from "@/lib/read-access";
import { issueConViec } from "@/lib/mentoring-issues";
import { buildMyWorkIssueItems } from "@/lib/my-work-issues";
import { MyWorkIssuesCard } from "@/components/my-work-issues-card";
import { MyWorkDropCasesCard } from "@/components/my-work-drop-cases-card";
import { viecDropCaseCuaToi } from "@/lib/drop-cases";
import { vietnamDateKey } from "@/lib/utils";

/**
 * CÔNG VIỆC CỦA TÔI — the personal recruitment work inbox.
 *
 * ---------------------------------------------------------------------------
 * SCOPING: ASSIGNMENT, NOT ROLE
 * ---------------------------------------------------------------------------
 * The list comes from `getMyApplicationReviews(adminUser.id, scope)`, which
 * filters `application_reviews.reviewer_admin_user_id = <this account>` and
 * drops `cancelled` rows, inside the caller's canonical program/season scope.
 *
 * There is no role branch here, and that is deliberate. Everywhere else in the
 * app an admin tier sees more than a reviewer; My Work must NOT work that way.
 * A super admin opening this page sees the assignments made to their own
 * account and nothing else — "my work" would be a lie otherwise, and the
 * requirement says Team Work is not in v1. `canReview` gates ACCESS to the
 * screen; it never widens WHOSE work is listed.
 *
 * `buildMyWorkItems` re-applies the same assignee filter on the rows it is
 * handed, so the personal guarantee does not rest on one query staying correct.
 *
 * NGUỒN THỨ HAI (16/12/2026): báo cáo Mentoring issue còn Mới / Đang xử lý, đọc thẳng từ bảng gốc
 * (lib/my-work-issues.ts). Không giao riêng ai: mọi người xử lý cùng thấy. Support team vào được trang
 * này chỉ vì nguồn này — phần phân công tuyển chọn của họ vẫn là việc giao cho chính tài khoản đó.
 *
 * NGUỒN THỨ BA (VAM00066): Drop Case giao cho CHÍNH người xem, đọc thẳng từ bảng drop_cases.
 */
export const dynamic = "force-dynamic";

export default async function MyWorkPage() {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser?.id) redirect("/login");
  if (!canReview(adminUser.role) && !canHandleMentoringIssues(adminUser.role)) redirect("/");

  // issueConViec tự kiểm quyền: vai trò không xử lý issue (Reviewer) nhận danh sách rỗng.
  const issuesResult = await issueConViec();
  const issueCard = <MyWorkIssuesCard items={buildMyWorkIssueItems(issuesResult.ok ? issuesResult.value : [])} />;
  const dropCases = await viecDropCaseCuaToi();
  const dropCaseCard = <MyWorkDropCasesCard items={dropCases.rows} homNay={vietnamDateKey(new Date()) ?? ""} />;
  const issueError = (issuesResult.ok ? null : issuesResult.error) ?? dropCases.error;

  const scopeContext = await getAdminScopeContext();
  if (scopeContext.scopeError) {
    return (
      <>
        <PageHeader title="Công việc của tôi" description="Không thể xác minh phạm vi dữ liệu." />
        <ErrorBox message={scopeContext.scopeError} />
        <ErrorBox message={issueError} />
        {issueCard}
        {dropCaseCard}
      </>
    );
  }
  const scope = await getScopeFilter(scopeContext);

  const reviewsResult = await getMyApplicationReviews(adminUser.id, scope);
  const reviews = reviewsResult.data;

  // Applicant name and Mentor/Mentee role live on the application, not the
  // review row. Read the scoped application set once and index it, rather than
  // issuing one request per assignment as /reviews does — an inbox is opened
  // constantly and the row count here is bounded by one person's workload.
  const applicationsResult = reviews.length
    ? await getApplications(scope)
    : { data: [], error: null };

  const neededIds = new Set(reviews.map((review) => review.application_id));
  const applications = new Map<string, MyWorkSourceApplication>();
  for (const app of applicationsResult.data) {
    if (neededIds.has(app.id)) {
      applications.set(app.id, {
        id: app.id,
        full_name: app.full_name,
        role_applied: app.role_applied,
        status: app.status
      });
    }
  }

  // Lịch phỏng vấn mentor 1:1 của các phiếu Phỏng vấn — chỉ phiếu của chính người xem.
  const interviewTimes = await getBookedInterviewTimes(
    reviews.filter((review) => review.review_round === "interview" && review.reviewer_admin_user_id === adminUser.id).map((review) => review.id)
  );

  const items = buildMyWorkItems({
    reviews,
    applications,
    assigneeAdminUserId: adminUser.id,
    now: new Date(),
    interviewTimes
  });

  return (
    <>
      <PageHeader
        title="Công việc của tôi"
        description="Các phân công tuyển chọn đang thuộc về tài khoản của bạn."
      />
      {/* Reviewer vào được trang này nhưng không xem được danh sách Mentor mà thẻ dẫn tới (VAM00036). */}
      {canBrowseParticipants(adminUser.role) ? <CanDocMaThanhVien /> : null}
      <CanDocBaoLoi />
      <ErrorBox message={reviewsResult.error ?? applicationsResult.error ?? issueError} />
      {issueCard}
      {dropCaseCard}
      <MyWorkClient items={items} />
    </>
  );
}
