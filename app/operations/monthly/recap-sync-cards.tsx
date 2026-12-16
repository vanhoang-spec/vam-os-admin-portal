import { Card } from "@/components/ui";
import { pendingReasonLabel, recapSyncHealth, safeFacebookUrl, type RecapSyncPending, type RecapSyncRun } from "@/lib/recap-sync-core";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { GhepRecapForm } from "./ghep-recap-form";

const PAGE = 30;

/** Hai thẻ của việc nạp recap tự động: "Lần nạp gần nhất" và "Chờ ghép". Đọc bằng phiên người dùng, RLS quyết. */
export async function RecapSyncCards() {
  const client = await getSupabaseServerClient();
  if (!client) return null;
  const [runs, pending] = await Promise.all([
    client
      .from("recap_sync_runs")
      .select("ran_at,posts_read,inserted,needs_review,duplicate,pending,skipped_existing,skipped_deleted,error_code")
      .order("ran_at", { ascending: false })
      .limit(1),
    client
      .from("recap_sync_pending")
      .select("id,mentee_code,reason,suggestion,recap_url,meeting_date", { count: "exact" })
      .eq("state", "cho")
      .order("created_at", { ascending: false })
      .limit(PAGE)
  ]);

  const run = (runs.data?.[0] ?? null) as RecapSyncRun | null;
  const health = recapSyncHealth(run, new Date());
  const rows = (pending.data ?? []) as RecapSyncPending[];
  const total = pending.count ?? rows.length;
  const bad = runs.error || health.tone === "bad";

  return (
    <section className="mb-6 grid gap-4 xl:grid-cols-2">
      <Card className={bad ? "border-red-300 bg-red-50" : undefined}>
        <h2 className="mb-3 text-base font-semibold text-vam-ink">Lần nạp gần nhất</h2>
        {runs.error ? (
          <p className="text-sm text-red-700">Chưa đọc được nhật ký nạp recap.</p>
        ) : (
          <>
            <p className={`text-sm ${health.tone === "bad" ? "font-medium text-red-700" : "text-slate-600"}`}>{health.message}</p>
            {run ? (
              <p className="mt-1 text-xs text-slate-500">Chạy lúc {formatDateTime(run.ran_at)}</p>
            ) : null}
            {run && !run.error_code ? (
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                {([
                  ["Bài đọc", run.posts_read],
                  ["Thêm mới", run.inserted],
                  ["Cần xem xét", run.needs_review],
                  ["Chờ ghép", run.pending],
                  ["Trùng nhập tay", run.duplicate],
                  ["Đã có / đã xoá", run.skipped_existing + run.skipped_deleted]
                ] as const).map(([label, value]) => (
                  <div key={label} className="rounded-md border border-vam-line bg-slate-50 px-3 py-2">
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="text-lg font-semibold text-vam-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-vam-ink">Chờ ghép{pending.error ? "" : ` (${total})`}</h2>
        {pending.error ? (
          <p className="text-sm text-red-700">Chưa đọc được danh sách chờ ghép.</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Không có bài nào đang chờ.</p>
        ) : (
          <ul className="max-h-[28rem] divide-y divide-vam-line overflow-y-auto">
            {rows.map((row) => {
              const href = safeFacebookUrl(row.recap_url);
              return (
                <li key={row.id} className="py-3 first:pt-0">
                  <p className="text-sm text-vam-ink">
                    {pendingReasonLabel(row.reason)} · gặp {formatDate(row.meeting_date)}
                    {href ? (
                      <>
                        {" · "}
                        <a href={href} target="_blank" rel="noopener noreferrer" className="text-vam-green underline">Xem bài</a>
                      </>
                    ) : null}
                  </p>
                  {row.suggestion ? <p className="mt-1 text-xs text-slate-500">{row.suggestion}</p> : null}
                  <GhepRecapForm id={row.id} menteeCode={row.mentee_code} edited={row.reason === "da_sua"} />
                </li>
              );
            })}
          </ul>
        )}
        {total > rows.length ? <p className="mt-2 text-xs text-slate-500">Đang hiện {rows.length} bài mới nhất.</p> : null}
      </Card>
    </section>
  );
}
