import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { SCAN_LIMITS } from "@/lib/mentee-needs/core";
import { loadScanHistory, type ScanHistoryRow } from "@/lib/mentee-needs/db";
import { canRunAiMenteeNeeds } from "@/lib/permissions";
import { seasonLabel } from "@/lib/season-labels";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { formatDateTime } from "@/lib/utils";
import { MenteeNeedsScanForm } from "./scan-form";

export const dynamic = "force-dynamic";
// Một lần quét: vài lời gọi nhãn chạy song song + một lời gọi tổng hợp.
export const maxDuration = 300;

function percent(rate: number) {
  return `${(rate * 100).toFixed(1).replace(".", ",")}%`;
}

function ScanResult({ scan }: { scan: ScanHistoryRow }) {
  return (
    <div className="vam-table-frame overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-slate-500">
          <tr>
            <th className="py-2 pr-3">Hạng</th>
            <th className="py-2 pr-3">Nhóm chuyên ngành</th>
            <th className="py-2 pr-3">Số mentee</th>
            <th className="py-2 pr-3">Tỷ lệ</th>
            <th className="py-2 pr-3">Nhu cầu cụ thể</th>
            <th className="py-2">Đề xuất chủ đề Content</th>
          </tr>
        </thead>
        <tbody>
          {scan.result.categories.map((c) => (
            <tr key={c.category} className="border-t border-vam-line align-top">
              <td className="py-2 pr-3">{c.rank ?? "—"}</td>
              <td className="py-2 pr-3 font-medium text-vam-ink">{c.label}</td>
              <td className="py-2 pr-3">{c.count}</td>
              <td className="py-2 pr-3">{percent(c.rate)}</td>
              <td className="py-2 pr-3">{c.needs.length ? c.needs.map((n) => `${n.text} (${n.count})`).join("; ") : "—"}</td>
              <td className="py-2">{c.topics.length ? c.topics.join("; ") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function MenteeNeedsPage() {
  const adminUser = await getCurrentAdminUser();
  if (!adminUser?.id) redirect("/login");
  if (!canRunAiMenteeNeeds(adminUser.role)) redirect("/ai");

  const db = getSupabaseServiceRoleClient();
  let seasons: { id: string; label: string }[] = [];
  let history: ScanHistoryRow[] | null = [];
  let loadError = false;
  if (db) {
    try {
      const { data } = await db.from("seasons").select("id,code,name").order("code", { ascending: false });
      seasons = ((data ?? []) as { id: string; code: string; name: string | null }[]).map((s) => ({ id: s.id, label: seasonLabel(s.code, s.name) }));
      history = await loadScanHistory(db);
    } catch (error) {
      console.error("[AI nhu cầu] trang:", error);
      loadError = true;
    }
  } else loadError = true;

  const latest = history?.[0];

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title="Phân tích nhu cầu mentee (AI)"
        description="Xếp hồ sơ mentee vào 10 nhóm chuyên ngành, đếm mức quan tâm và đề xuất chủ đề Content. Đợt này chỉ dùng hồ sơ mentee; recap sẽ thêm sau."
      />
      <Link href="/ai" className="-mt-4 inline-block text-sm font-medium text-vam-green hover:underline">
        ← Công cụ AI
      </Link>
      <p className="rounded-md border border-vam-line bg-vam-mint px-4 py-3 text-sm text-vam-ink">
        Chỉ gửi sang DeepSeek các trường trường học, ngành học, năm học, định hướng nghề, ngành mục tiêu — đã lọc email, số điện
        thoại, MSSV, đường link; không gửi họ tên hay mã mentee. Hồ sơ đã phân tích không quét lại. Mỗi lần quét tối đa{" "}
        {SCAN_LIMITS.maxProfilesPerScan} hồ sơ mới. Mỗi lần bấm Quét có tính phí.
      </p>

      {loadError ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Không đọc được dữ liệu mùa / lịch sử quét.</p>
      ) : null}
      {history === null ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Chưa áp migration bảng lưu kết quả nên chưa quét được.
        </p>
      ) : null}

      <MenteeNeedsScanForm seasons={seasons} />

      {latest ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-vam-ink">
            Lần quét gần nhất: {formatDateTime(latest.created_at)} · {latest.season_label} · {latest.total_mentees} mentee
          </h2>
          <ScanResult scan={latest} />
        </section>
      ) : history ? (
        <p className="text-sm text-slate-500">Chưa có lần quét nào.</p>
      ) : null}

      {history && history.length > 1 ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-vam-ink">Lịch sử quét</h2>
          {history.slice(1).map((scan) => (
            <details key={scan.id} className="rounded-md border border-vam-line px-3 py-2">
              <summary className="cursor-pointer text-sm">
                {formatDateTime(scan.created_at)} · {scan.season_label} · {scan.new_labeled} hồ sơ mới · {scan.total_mentees} mentee
              </summary>
              <ScanResult scan={scan} />
            </details>
          ))}
        </section>
      ) : null}
    </div>
  );
}
