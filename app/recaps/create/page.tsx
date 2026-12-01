import { Card, ErrorBox, PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canEditRecaps } from "@/lib/auth-constants";
import { getMatches, getMenteeProfiles, getMentorProfiles, getPeople, getSeasons } from "@/lib/data";
import { canOperateAnyScope, getAdminScopeContext, getScopeFilter } from "@/lib/program-scope";
import { SEASON_CONFIG } from "@/lib/season-config";
import { RecapCreateForm } from "./create-form";
import { RecapUploadForm } from "./recap-upload";

export default async function CreateRecapPage() {
  const adminUser = await getCurrentAdminUser();
  if (!canEditRecaps(adminUser)) {
    return (
      <>
        <PageHeader title="Không có quyền truy cập" description="Chỉ admin hoặc super_admin được sử dụng chức năng này." />
        <ErrorBox message="Bạn không có quyền thêm mới mentoring recap." />
      </>
    );
  }
  const scopeContext = await getAdminScopeContext();
  if (!canOperateAnyScope(scopeContext)) {
    return (
      <>
        <PageHeader title="KhĂ´ng cĂ³ quyá»n truy cáº­p" description="Chá»‰ ngÆ°á»i cĂ³ operations/full_access trong scope má»›i Ä‘Æ°á»£c táº¡o recap." />
        <ErrorBox message="Báº¡n khĂ´ng cĂ³ quyá»n operations trong báº¥t ká»³ program/season nĂ o." />
      </>
    );
  }
  const scope = await getScopeFilter(scopeContext);

  const [people, matches, seasons, mentorProfiles, menteeProfiles] = await Promise.all([
    getPeople(scope),
    getMatches(scope),
    getSeasons(scope),
    getMentorProfiles(scope),
    getMenteeProfiles(scope)
  ]);

  const error = people.error || matches.error || seasons.error || mentorProfiles.error || menteeProfiles.error;

  return (
    <>
      <PageHeader title="Tạo mentoring recap" description="Ghi nhận thủ công các hoạt động mentoring (điều chỉnh dữ liệu nội bộ)." />
      {error ? <ErrorBox message={error} /> : null}

      <div className="grid gap-4 xl:grid-cols-[400px_1fr]">
        <Card>
          <h2 className="mb-3 text-base font-semibold text-vam-ink">Hướng dẫn</h2>
          <div className="space-y-3 text-sm text-slate-600">
            <p>
              Chức năng này dùng để tạo thủ công mentoring recap khi ứng viên/mentor quên nộp qua form chính thức.
            </p>
            <p>
              <strong>Bắt buộc:</strong> Chọn đúng Season và Ngày họp.
            </p>
            <p>
              <strong>Gán người tham gia:</strong> Chọn Mentor và Mentee. Bạn cũng có thể chọn thêm Match ID để liên kết dữ liệu chặt chẽ hơn.
            </p>
            <p>
              Việc tạo thủ công sẽ tự động đánh dấu `recap_source = admin_input` và ghi log vào hệ thống audit.
            </p>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-semibold text-vam-ink">Biểu mẫu tạo Recap</h2>
          <RecapCreateForm
            seasons={seasons.data || []}
            matches={matches.data || []}
            people={people.data || []}
            mentorProfiles={mentorProfiles.data || []}
            menteeProfiles={menteeProfiles.data || []}
          />
        </Card>
      </div>

      <div className="mt-4">
        <Card>
          <h2 className="mb-3 text-base font-semibold text-vam-ink">Tải lên nhiều recap bằng file Excel</h2>
          <RecapUploadForm seasons={seasons.data || []} defaultSeasonCode={SEASON_CONFIG.CURRENT_OPERATING_SEASON_CODE} />
        </Card>
      </div>
    </>
  );
}
