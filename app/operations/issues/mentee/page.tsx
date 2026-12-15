import { IssueListPage } from "../issue-list-page";

/** Mentee's issue — mentor báo về mentee. */
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ trang_thai?: string | string[] }> }) {
  const params = await searchParams;
  const trangThai = Array.isArray(params.trang_thai) ? params.trang_thai[0] : params.trang_thai;
  return <IssueListPage vai="mentor" trangThai={trangThai} />;
}
