import Link from "next/link";
import { FilterableTable } from "@/components/filterable-table";
import { ErrorBox, PageHeader } from "@/components/ui";
import { getPeople, getPeopleSeasonMemberships, getSeasons } from "@/lib/data";
import { filterPeopleBySeason, seasonOptions, statusOptions, type MembershipRow } from "@/lib/people-season-filter-core";
import { getAdminScopeContext, getScopeFilter } from "@/lib/program-scope";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canBrowsePeople } from "@/lib/read-access";
import { redirect } from "next/navigation";

type Params = { [key: string]: string | string[] | undefined };
const first = (value: string | string[] | undefined) => String((Array.isArray(value) ? value[0] : value) ?? "").trim();

export default async function PeoplePage(props: { searchParams?: Promise<Params> }) {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser || !canBrowsePeople(adminUser.role)) redirect("/");
  const searchParams = (await props.searchParams) ?? {};
  const scope = await getScopeFilter(await getAdminScopeContext());
  const [people, memberships, seasons] = await Promise.all([getPeople(scope), getPeopleSeasonMemberships(scope), getSeasons(scope)]);

  // VAM00050: Mùa + trạng thái tham gia, lấy từ person_season_memberships.
  const rows = memberships.data as MembershipRow[];
  const seasonList = seasons.data.map((season) => ({ id: String(season.id), code: season.code, name: season.name }));
  const seasons_ = seasonOptions(rows, seasonList);
  const seasonCode = first(searchParams.mua);
  const season = seasonList.find((row) => row.code === seasonCode && seasons_.some((option) => option.value === seasonCode)) ?? null;
  const statuses = statusOptions(rows, season?.id ?? null);
  const statusParam = first(searchParams.trang_thai).toLowerCase();
  const status = statuses.some((option) => option.value === statusParam) ? statusParam : "";
  const seasonFilterError = memberships.error || seasons.error;
  // Không đọc được membership thì không lọc: một danh sách rỗng sẽ bị đọc thành "mùa này không có ai".
  const shown = seasonFilterError ? people.data : filterPeopleBySeason(people.data, rows, { seasonId: season?.id ?? null, status });

  return (
    <>
      <PageHeader title="Cộng đồng VAM" description="Danh sách hồ sơ người tham gia trong hệ thống." />
      <ErrorBox message={people.error} />
      {seasonFilterError ? <ErrorBox message={`${seasonFilterError}. Tạm thời chưa lọc được theo mùa.`} /> : null}
      <form method="get" action="/people" className="mb-3 flex flex-wrap items-end gap-3 rounded-lg border border-vam-line bg-white p-3 text-sm">
        <label className="block">
          <span className="mb-1 block font-medium text-vam-ink">Mùa</span>
          <select name="mua" defaultValue={season?.code ?? ""} disabled={Boolean(seasonFilterError)} className="rounded-md border border-vam-line px-2 py-1.5">
            <option value="">Tất cả mùa</option>
            {seasons_.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} ({option.count})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-medium text-vam-ink">Trạng thái tham gia</span>
          <select name="trang_thai" defaultValue={status} disabled={!season} className="rounded-md border border-vam-line px-2 py-1.5 disabled:bg-slate-100">
            <option value="">{season ? "Tất cả trạng thái" : "Chọn mùa trước"}</option>
            {statuses.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} ({option.count})
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-vam-green px-3 py-1.5 font-medium text-white">
          Lọc
        </button>
        {season ? (
          <Link href="/people" className="rounded-md border border-vam-line px-3 py-1.5">
            Bỏ lọc mùa
          </Link>
        ) : null}
        {season ? <span className="text-slate-600">Đổi mùa thì bấm Lọc để cập nhật danh sách trạng thái của mùa đó.</span> : null}
      </form>
      <FilterableTable
        rows={shown}
        searchPlaceholder="Tìm theo tên, email hoặc số điện thoại"
        searchKeys={["full_name", "email_primary", "phone_primary"]}
        filters={[{ key: "gender", label: "Giới tính", valueKey: "gender" }]}
        // Mặc định người mới vào hệ thống trước, như mọi danh sách (BTC 07/10/2026).
        // Trước đó bảng không có thứ tự: đọc phân trang trả về theo id ngẫu nhiên.
        sortOptions={[
          { label: "Mới thêm gần đây", key: "created_at", direction: "desc", type: "text", emptyLast: true, secondaryKey: "full_name" },
          { label: "Tên A-Z", key: "full_name", direction: "asc", type: "text", emptyLast: true }
        ]}
        getHref={{ prefix: "/people/", key: "id" }}
        columns={[
          { key: "full_name", label: "Họ và tên" },
          { key: "email_primary", label: "Email" },
          { key: "phone_primary", label: "Điện thoại" },
          { key: "gender", label: "Giới tính" },
          { key: "source_sheets", label: "Nguồn" }
        ]}
      />
    </>
  );
}
