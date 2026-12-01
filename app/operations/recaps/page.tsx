import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState, ErrorBox, ExternalLinkButton, PageHeader, SimpleTable } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getOperationsData, keyById } from "@/lib/data";
import { displayMemberCode } from "@/lib/member-code-core";
import { canBrowseOperations, canSendBulkEmail } from "@/lib/permissions";
import { canReadSeason, getAdminScopeContext } from "@/lib/program-scope";
import {
  MEETING_GROUP_LABELS,
  MEETING_GROUPS,
  filterRecapList,
  paginate,
  parseRecapListParams,
  statusKey,
  type RecapListRow
} from "@/lib/recap-list-core";
import { resolveSeasonContext, SeasonAccessDeniedError } from "@/lib/season-context";
import type { MentoringRecap, Person } from "@/lib/types";
import { displayText, formatDate, formatMonthVN } from "@/lib/utils";

const PAGE_SIZE = 50;

type Params = { [key: string]: string | string[] | undefined };
type Row = MentoringRecap & RecapListRow & { mentee?: Person; mentor?: Person; memberCode: string | null };

const noAccess = (
  <PageHeader
    title="Không có quyền truy cập"
    description="Bạn chưa được cấp phạm vi truy cập cho mùa vận hành hiện tại. Liên hệ quản trị viên để được cấp quyền."
  />
);

/** VAM00043 phần 2: toàn bộ recap của mùa đang chọn. Quyền và phạm vi y hệt /operations, fail-closed. */
export default async function AllRecapsPage(props: { searchParams?: Promise<Params> }) {
  const searchParams = (await props.searchParams) ?? {};

  const adminUser = await getCurrentAdminUser();
  if (!adminUser) redirect("/login");
  if (!canBrowseOperations(adminUser.role)) {
    return <PageHeader title="Không có quyền truy cập" description="Bạn không có quyền truy cập trang vận hành này." />;
  }

  const scopeContext = await getAdminScopeContext();
  if (scopeContext.scopeError) {
    return (
      <>
        <PageHeader title="Tất cả recap" description="Không tải được danh sách recap." />
        <ErrorBox message={scopeContext.scopeError} />
      </>
    );
  }

  const seasonParam = Array.isArray(searchParams.season) ? searchParams.season[0] : searchParams.season;
  const seasonContext = await resolveSeasonContext(seasonParam).catch((error: unknown) => {
    if (error instanceof SeasonAccessDeniedError) return null;
    throw error;
  });
  if (!seasonContext) return noAccess;
  if (!(await canReadSeason(scopeContext, seasonContext.selectedSeasonId))) return noAccess;

  const SEASON_CODE = seasonContext.selectedSeasonCode;
  const data = await getOperationsData(seasonContext.effectiveScope, SEASON_CODE);

  // Lỗi đọc nguồn bắt buộc: không hiện danh sách rỗng để tránh hiểu nhầm là "0 recap".
  const sourceError = data.seasons.error || data.recaps.error || data.people.error;
  if (sourceError) {
    return (
      <>
        <PageHeader title="Tất cả recap" description="Không tải được danh sách recap." />
        <ErrorBox message="Một nguồn dữ liệu bắt buộc không tải được nên danh sách recap không được hiển thị." />
        <ErrorBox message={sourceError} />
      </>
    );
  }

  const peopleById = keyById(data.people.data);
  const legacyCodeByPerson = new Map(data.mentees.data.filter((p) => p.person_id).map((p) => [p.person_id, p.mentee_code]));
  const season = data.seasons.data.find((row) => row.code === SEASON_CODE);
  const allRows: Row[] = data.recaps.data
    .filter((recap) => (season?.id ? recap.season_id === season.id : true))
    .map((recap) => {
      const mentee = recap.mentee_person_id ? peopleById.get(recap.mentee_person_id) : undefined;
      const mentor = recap.mentor_person_id ? peopleById.get(recap.mentor_person_id) : undefined;
      const memberCode = displayMemberCode(mentee?.member_code, recap.mentee_person_id ? legacyCodeByPerson.get(recap.mentee_person_id) : null);
      const searchText = [
        recap.meeting_date,
        memberCode,
        mentee?.full_name,
        mentee?.email_primary,
        mentor?.full_name,
        mentor?.email_primary,
        recap.meeting_type,
        recap.captured_by ?? recap.recap_source,
        recap.status
      ]
        .filter(Boolean)
        .join(" ");
      return { ...recap, id: String(recap.id), mentee, mentor, memberCode, searchText } as Row;
    })
    .sort((a, b) => String(b.meeting_date ?? "").localeCompare(String(a.meeting_date ?? "")));

  const params = parseRecapListParams(searchParams);
  const { rows, groupCounts } = filterRecapList(allRows, params);
  const { items, page, pageCount } = paginate(rows, params.page, PAGE_SIZE);

  const monthOptions = Array.from(new Set(allRows.map((r) => r.meeting_month).filter((m): m is string => Boolean(m)))).sort((a, b) => b.localeCompare(a));
  const statusOptions = Array.from(new Set(allRows.map((r) => statusKey(r.status)))).sort();

  const hrefFor = (nextPage: number) => {
    const qs = new URLSearchParams();
    if (seasonParam) qs.set("season", seasonParam);
    if (params.q) qs.set("q", params.q);
    params.months.forEach((m) => qs.append("month", m));
    params.statuses.forEach((s) => qs.append("status", s));
    params.groups.forEach((g) => qs.append("group", g));
    if (nextPage > 1) qs.set("page", String(nextPage));
    const query = qs.toString();
    return `/operations/recaps${query ? `?${query}` : ""}`;
  };
  const backHref = `/operations${seasonParam ? `?season=${encodeURIComponent(seasonParam)}` : ""}`;

  return (
    <>
      <PageHeader title="Tất cả recap" description={`Toàn bộ recap đã ghi nhận của mùa ${SEASON_CODE}.`} />
      <p className="mb-4 text-sm">
        <Link href={backHref} className="text-vam-green hover:underline">
          ← Về trang Vận hành
        </Link>
      </p>
      {canSendBulkEmail(adminUser.role) ? (
        <p className="mb-4">
          <Link
            href={`/operations/recaps/gui-email${seasonParam ? `?season=${encodeURIComponent(seasonParam)}` : ""}`}
            className="inline-block rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white hover:bg-vam-green/90"
          >
            Gửi Email
          </Link>
        </p>
      ) : null}

      <form method="get" action="/operations/recaps" className="mb-4 space-y-3 rounded-lg border border-vam-line bg-white p-4 text-sm">
        {seasonParam ? <input type="hidden" name="season" value={seasonParam} /> : null}
        <label className="block">
          <span className="mb-1 block font-medium text-vam-ink">Tìm kiếm</span>
          <input
            type="search"
            name="q"
            defaultValue={params.q}
            placeholder="Tên, mã thành viên, mentor... (gõ không dấu được)"
            className="w-full rounded-md border border-vam-line px-3 py-2"
          />
        </label>
        <fieldset>
          <legend className="mb-1 font-medium text-vam-ink">Hình thức</legend>
          <div className="flex flex-wrap gap-3">
            {MEETING_GROUPS.map((group) => (
              <label key={group} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="group" value={group} defaultChecked={params.groups.includes(group)} />
                {MEETING_GROUP_LABELS[group]} <span className="text-slate-500">({groupCounts[group]})</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 font-medium text-vam-ink">Tháng</legend>
          <div className="flex flex-wrap gap-3">
            {monthOptions.map((month) => (
              <label key={month} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="month" value={month} defaultChecked={params.months.includes(month)} />
                {formatMonthVN(month)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 font-medium text-vam-ink">Trạng thái</legend>
          <div className="flex flex-wrap gap-3">
            {statusOptions.map((status) => (
              <label key={status || "empty"} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="status" value={status} defaultChecked={params.statuses.includes(status)} />
                {displayText(status)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex gap-2">
          <button type="submit" className="rounded-md bg-vam-green px-3 py-1.5 font-medium text-white">
            Lọc
          </button>
          <Link href={`/operations/recaps${seasonParam ? `?season=${encodeURIComponent(seasonParam)}` : ""}`} className="rounded-md border border-vam-line px-3 py-1.5">
            Bỏ lọc
          </Link>
        </div>
      </form>

      <p className="mb-2 text-sm text-slate-600">
        Tổng kết quả: <strong>{rows.length}</strong> recap (trên {allRows.length} recap của mùa).
      </p>

      {items.length ? (
        <SimpleTable
          rows={items}
          columns={[
            { key: "meeting_date", label: "Ngày gặp", render: (row) => formatDate(row.meeting_date) },
            { key: "memberCode", label: "Mã thành viên", render: (row) => row.memberCode ?? "-" },
            { key: "mentee", label: "Mentee", render: (row) => displayText(row.mentee?.full_name ?? row.mentee?.email_primary) },
            { key: "mentor", label: "Mentor", render: (row) => displayText(row.mentor?.full_name ?? row.mentor?.email_primary) },
            { key: "recap_url", label: "Link recap", render: (row) => <ExternalLinkButton href={row.recap_url} label="Mở recap" /> },
            { key: "meeting_type", label: "Loại meeting", render: (row) => displayText(row.meeting_type) },
            { key: "captured_by", label: "Nguồn", render: (row) => displayText(row.captured_by ?? row.recap_source) },
            { key: "status", label: "Trạng thái", render: (row) => displayText(row.status) }
          ]}
        />
      ) : (
        <EmptyState message="Không có recap nào khớp điều kiện lọc." />
      )}

      {pageCount > 1 ? (
        <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Phân trang">
          {page > 1 ? <Link href={hrefFor(page - 1)} className="text-vam-green hover:underline">← Trang trước</Link> : null}
          <span>
            Trang {page}/{pageCount}
          </span>
          {page < pageCount ? <Link href={hrefFor(page + 1)} className="text-vam-green hover:underline">Trang sau →</Link> : null}
        </nav>
      ) : null}
    </>
  );
}
