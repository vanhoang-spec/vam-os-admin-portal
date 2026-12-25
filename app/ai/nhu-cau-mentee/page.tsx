import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { isAiConfigured } from "@/lib/ai/deepseek";
import { SCAN_LIMITS, reviewRecaps, sourceStats, type SourceStats } from "@/lib/mentee-needs/core";
import { MissingTableError, loadScanHistory, loadSources, type ScanHistoryRow } from "@/lib/mentee-needs/db";
import { canRunAiMenteeNeeds } from "@/lib/permissions";
import { seasonLabel } from "@/lib/season-labels";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { MenteeNeedsScanForm } from "./scan-form";
import { ScanResultView, SourceStatsView } from "./scan-result";

export const dynamic = "force-dynamic";
// Một lần quét: các lời gọi đọc hồ sơ / recap chạy song song, rồi tới các lời gọi tổng hợp từng nhóm.
export const maxDuration = 300;

const MAX_REMOVED_ROWS = 50;

type RemovedRow = { id: string; exists: boolean; meetingDate: string | null; removedAt: string | null };

export default async function MenteeNeedsPage({ searchParams }: { searchParams: Promise<{ mua?: string }> }) {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser?.id) redirect("/login");
  if (!canRunAiMenteeNeeds(adminUser.role)) redirect("/ai");
  const { mua } = await searchParams;

  const db = getSupabaseServiceRoleClient();
  const configured = isAiConfigured();
  let seasons: { id: string; label: string }[] = [];
  let seasonId: string | null = null;
  let history: ScanHistoryRow[] | null = [];
  let stats: SourceStats | null = null;
  let removed: RemovedRow[] = [];
  let needsMigration = false;
  let loadError = !db;
  if (db) {
    try {
      const { data, error } = await db.from("seasons").select("id,code,name").order("code", { ascending: false });
      if (error) throw new Error(error.message);
      seasons = ((data ?? []) as { id: string; code: string; name: string | null }[]).map((s) => ({ id: s.id, label: seasonLabel(s.code, s.name) }));
      // Mùa trên đường dẫn là thứ người dùng tự gõ được: chỉ nhận mùa có thật.
      seasonId = seasons.find((s) => s.id === mua)?.id ?? null;
      history = await loadScanHistory(db, seasonId);
      const sources = await loadSources(db, seasonId);
      stats = sourceStats(sources.profiles, sources.profileLabels, sources.recaps, sources.recapLabels);
      const recapById = new Map(sources.recaps.map((r) => [r.id, r] as const));
      removed = reviewRecaps(sources.recaps, sources.recapLabels).removed.map((l) => ({
        id: l.source_id,
        exists: recapById.has(l.source_id),
        meetingDate: recapById.get(l.source_id)?.meeting_date ?? null,
        removedAt: l.removed_at
      }));
    } catch (error) {
      if (error instanceof MissingTableError) needsMigration = true;
      else {
        console.error("[AI nhu cầu] trang:", error);
        loadError = true;
      }
    }
  }
  if (history === null) needsMigration = true;

  const latest = history?.[0];

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title="Phân tích nhu cầu mentee (AI)"
        description="Tổng hợp điều mentee thật sự quan tâm từ hồ sơ và recap theo 11 nhóm chuyên ngành, kèm đề xuất chủ đề Content."
      />
      <Link href="/ai" className="-mt-4 inline-block text-sm font-medium text-vam-green hover:underline">
        ← Công cụ AI
      </Link>
      <p className="rounded-md border border-vam-line bg-vam-mint px-4 py-3 text-sm text-vam-ink">
        Gửi sang DeepSeek: ngành học, câu trả lời về mục tiêu / khó khăn / mối quan tâm trong đơn đăng ký, và nội dung recap. Hệ thống
        tự lọc họ tên, email, số điện thoại, MSSV, đường link trước khi gửi; tên viết tắt hoặc biệt danh trong bài có thể còn sót. Hồ sơ
        chỉ phân tích một lần. Mỗi lần quét tối đa {SCAN_LIMITS.maxProfilesPerScan} hồ sơ và {SCAN_LIMITS.maxRecapsPerScan} recap, có
        tính phí.
      </p>

      {!configured ? (
        <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Máy chủ chưa có khoá API DeepSeek nên chưa quét được. Quản trị viên cần khai khoá trên máy chủ.
        </p>
      ) : null}
      {loadError ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Không đọc được dữ liệu mùa / hồ sơ / recap / lịch sử quét.</p>
      ) : null}
      {needsMigration ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Cơ sở dữ liệu chưa được cập nhật cho công cụ này nên chưa quét được.
        </p>
      ) : null}

      <MenteeNeedsScanForm seasons={seasons} selected={seasonId ?? "all"} disabled={!configured || needsMigration || loadError} />

      {stats ? <SourceStatsView stats={stats} /> : null}
      {removed.length > 0 ? (
        <details className="rounded-md border border-vam-line px-3 py-2 text-sm">
          <summary className="cursor-pointer">Recap đã xóa / loại sau khi quét ({removed.length})</summary>
          <ul className="mt-2 space-y-1">
            {removed.slice(0, MAX_REMOVED_ROWS).map((r) => (
              <li key={r.id}>
                {r.exists ? (
                  <Link href={`/recaps/${r.id}/edit`} className="text-vam-green hover:underline">
                    Recap buổi gặp {r.meetingDate ? formatDate(r.meetingDate) : "không rõ ngày"}
                  </Link>
                ) : (
                  <>Recap {r.id.slice(0, 8)} (không còn trong cơ sở dữ liệu)</>
                )}
                {" · "}
                {r.removedAt ? `ghi nhận lúc quét ${formatDateTime(r.removedAt)}` : "sẽ được ghi nhận ở lần quét tới"}
              </li>
            ))}
          </ul>
          {removed.length > MAX_REMOVED_ROWS ? <p className="mt-1 text-slate-500">Chỉ hiện {MAX_REMOVED_ROWS} dòng đầu.</p> : null}
        </details>
      ) : null}

      {latest ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-vam-ink">
            Lần quét gần nhất: {formatDateTime(latest.created_at)} · {latest.season_label}
          </h2>
          <ScanResultView result={latest.result} />
        </section>
      ) : history && !loadError ? (
        <p className="text-sm text-slate-500">Chưa có lần quét nào trong phạm vi này.</p>
      ) : null}

      {history && history.length > 1 ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-vam-ink">Lịch sử quét</h2>
          {history.slice(1).map((scan) => (
            <details key={scan.id} className="rounded-md border border-vam-line px-3 py-2">
              <summary className="cursor-pointer text-sm">
                {formatDateTime(scan.created_at)} · {scan.season_label} · {scan.new_labeled} mục mới phân tích
              </summary>
              <div className="mt-2">
                <ScanResultView result={scan.result} />
              </div>
            </details>
          ))}
        </section>
      ) : null}
    </div>
  );
}
