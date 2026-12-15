import { IssueListPage } from "../issue-list-page";

/** Mentor's issue — mentee báo về mentor. */
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ trang_thai?: string | string[] }> }) {
  const params = await searchParams;
  const trangThai = Array.isArray(params.trang_thai) ? params.trang_thai[0] : params.trang_thai;
  return <IssueListPage vai="mentee" trangThai={trangThai} />;
}
