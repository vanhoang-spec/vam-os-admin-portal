import Link from "next/link";
import { Card, DetailGrid, EmptyState, ErrorBox, ExternalLinkButton, PageHeader } from "@/components/ui";
import { getMatch, getSeasons, keyById } from "@/lib/data";
import { getMatchRelatedDisplayData } from "@/lib/matches";
import { matchingRoundLabel } from "@/lib/matching-round";
import { canBrowseOperations, canHandleDropCase } from "@/lib/permissions";
import { canOperateSeason, getAdminScopeContext, getScopeFilter } from "@/lib/program-scope";
import { displayMemberCode } from "@/lib/member-code-core";
import { displayCode, displayText } from "@/lib/utils";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { redirect } from "next/navigation";
import { DropCasePanel } from "@/components/drop-case-panel";
import { docCaseTheoCap, dsNguoiPhuTrach } from "@/lib/drop-cases";

export default async function MatchDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;

  // H2 fix: previously excluded only "viewer" by name (a denylist), so any
  // other non-admin-tier role — including reviewer — fell through to full
  // access. Replaced with the shared canBrowseOperations allowlist, before
  // any protected data load.
  const adminUser = await getCurrentAdminUser();
  if (!adminUser) redirect("/login");
  if (!canBrowseOperations(adminUser.role)) redirect("/matches");

  const scopeContext = await getAdminScopeContext();
  const scope = await getScopeFilter(scopeContext);
  const [match, seasons] = await Promise.all([
    getMatch(params.id, scope),
    getSeasons(scope)
  ]);
  const related = await getMatchRelatedDisplayData(match.data);
  const seasonsById = keyById(seasons.data);
  const mentor = related.mentor ?? undefined;
  const mentee = related.mentee ?? undefined;
  const mentorProfile = related.mentorProfile ?? undefined;
  const menteeProfile = related.menteeProfile ?? undefined;
  const season = match.data?.season_id ? seasonsById.get(match.data.season_id) : undefined;
  const error = match.error || seasons.error;

  if (!match.data) {
    return (
      <>
        <PageHeader title="Không tìm thấy match" />
        <ErrorBox message={error} />
        <EmptyState message="Không tìm thấy match_id này trong bảng matches." />
      </>
    );
  }

  // Drop Case (VAM00066): chỉ đọc case của đúng cặp đã qua phép kiểm phạm vi mùa ở getMatch.
  const daDung = match.data.status === "dropped";
  const duocSuaCase = canHandleDropCase(adminUser.role) && (await canOperateSeason(scopeContext, match.data.season_id));
  const [caseRes, nguoiPhuTrach] = await Promise.all([
    docCaseTheoCap([match.data.id]),
    duocSuaCase ? dsNguoiPhuTrach() : Promise.resolve([])
  ]);
  const dropCase = caseRes.cases.get(match.data.id) ?? null;

  return (
    <>
      <PageHeader title="Chi tiết match" description={`${mentor?.full_name ?? "Mentor chưa rõ"} - ${mentee?.full_name ?? "Mentee chưa rõ"}`} />
      <ErrorBox message={error} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-semibold text-vam-ink">Thông tin match</h2>
          <DetailGrid
            rows={[
              ["Mùa", season?.code ?? season?.name],
              ["Trạng thái", match.data.status],
              ["Vòng ghép cặp", matchingRoundLabel(match.data.matching_round) ?? "Chưa gắn vòng"],
              ["Loại ghép", match.data.match_type],
              ["Nguồn", match.data.match_source_raw],
              ["Độ tin cậy", match.data.match_confidence],
              ["Ghi chú", match.data.notes]
            ]}
          />
        </Card>
        <Card>
          <h2 className="mb-3 text-base font-semibold text-vam-ink">Thông tin Mentor</h2>
          <div className="grid gap-3">
            <DetailGrid
              rows={[
                ["Họ tên", mentor?.full_name],
                ["Email", mentor?.email_primary],
                ["SĐT", mentor?.phone_primary],
                ["Mã thành viên", displayMemberCode(mentor?.member_code, mentorProfile?.mentor_code) ?? "-"],
                ["Công ty", displayText(mentorProfile?.company_current)],
                ["Chức vụ", displayText(mentorProfile?.title_current)]
              ]}
            />
            <div className="rounded-md border border-vam-line bg-slate-50 px-3 py-2">
              <div className="text-xs font-medium uppercase text-slate-500">Hồ sơ Mentor</div>
              <div className="mt-1">
                <ExternalLinkButton href={mentorProfile?.bio_url} label="Xem hồ sơ Mentor" />
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <h2 className="mb-3 text-base font-semibold text-vam-ink">Thông tin Mentee</h2>
          <DetailGrid
            rows={[
              ["Họ tên", mentee?.full_name],
              ["Email", mentee?.email_primary],
              ["SĐT", mentee?.phone_primary],
              ["Mã thành viên", displayMemberCode(mentee?.member_code, menteeProfile?.mentee_code) ?? "-"],
              ["Trường", displayCode(menteeProfile?.school_code)],
              ["Ngành", displayText(menteeProfile?.major)],
              ["MSSV", displayText(menteeProfile?.mssv)]
            ]}
          />
        </Card>
      </div>
      {daDung || dropCase ? (
        <div id="drop-case" className="mt-4">
          <Card>
            <h2 className="mb-3 text-base font-semibold text-vam-ink">Drop Case</h2>
            {caseRes.error ? (
              <ErrorBox message={caseRes.error} />
            ) : (
              <DropCasePanel
                matchId={match.data.id}
                seasonId={match.data.season_id ?? null}
                daDung={daDung}
                dropCase={dropCase}
                notes={caseRes.notes}
                nguoi={nguoiPhuTrach}
                nguoiLienHe={[
                  ...(match.data.mentor_person_id ? [{ id: match.data.mentor_person_id, ten: `Mentor ${mentor?.full_name ?? "chưa rõ"}` }] : []),
                  ...(match.data.mentee_person_id ? [{ id: match.data.mentee_person_id, ten: `Mentee ${mentee?.full_name ?? "chưa rõ"}` }] : [])
                ]}
                adminId={String(adminUser.id ?? "")}
                duocSua={duocSuaCase}
              />
            )}
          </Card>
        </div>
      ) : null}
      <div className="mt-4">
        <Link href="/matches" className="text-sm font-medium text-vam-green">Quay lại Matches</Link>
      </div>
    </>
  );
}
