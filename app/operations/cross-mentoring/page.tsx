import { redirect } from "next/navigation";
import { ErrorBox, PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getCrossAccess, loadCrossBoard } from "@/lib/cross-mentoring";
import { canManageCrossMentoring } from "@/lib/permissions";
import { SeasonAccessDeniedError, resolveSeasonContext } from "@/lib/season-context";
import { seasonLabel } from "@/lib/season-labels";
import { CrossMentoringClient } from "./cross-client";

export const dynamic = "force-dynamic";
/** Gửi mail một nhóm là vài thư nối tiếp nhau trong một server action của trang này. */
export const maxDuration = 60;

const denied = (description: string) => <PageHeader title="Không có quyền truy cập" description={description} />;

export default async function CrossMentoringPage(props: { searchParams?: Promise<{ season?: string | string[] }> }) {
  const searchParams = await props.searchParams;
  const admin = await getCurrentAdminUser();
  if (!admin) redirect("/login");
  if (!canManageCrossMentoring(admin.role)) return denied("Chỉ Admin và Core Team dùng được mục Cross Mentoring.");
  const season = await resolveSeasonContext(searchParams?.season).catch((error: unknown) => {
    if (error instanceof SeasonAccessDeniedError) return null;
    throw error;
  });
  const access = season && (await getCrossAccess(season.selectedSeasonId));
  if (!season || !access) return denied("Bạn chưa được cấp phạm vi vận hành cho mùa đang chọn. Liên hệ quản trị viên để được cấp quyền.");

  const nowMs = Date.now();
  const board = await loadCrossBoard(season.selectedSeasonId, nowMs);
  return (
    <>
      <PageHeader title="Cross Mentoring" description={`Gom nhóm mentee và gán Cross Mentor, ${seasonLabel(season.selectedSeasonCode)}.`} />
      {board.ok ? (
        // key: đổi mùa thì bộ lọc và cửa sổ đang mở của mùa cũ không được mang sang.
        <CrossMentoringClient key={season.selectedSeasonId} seasonId={season.selectedSeasonId} board={board.data} access={access} nowMs={nowMs} />
      ) : (
        <ErrorBox message={board.message} />
      )}
    </>
  );
}
