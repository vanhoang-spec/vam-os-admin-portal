import { categoryLabel, type LegacyScanResult, type ScanResult, type ScanResultV2, type SourceStats } from "@/lib/mentee-needs/core";

const NOTE = {
  insufficient: "Chưa đủ cơ sở để đưa ra Insight.",
  error: "Lượt quét này AI chưa tổng hợp được nhóm này. Bấm Quét lại."
} as const;

function InsightResult({ result }: { result: ScanResultV2 }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {result.groups.map((g) => (
        <section key={g.category} className="rounded-md border border-vam-line bg-white px-4 py-3">
          <h3 className="text-sm font-semibold text-vam-ink">{g.label}</h3>
          {g.status !== "ok" ? (
            <p className="mt-1 text-sm text-slate-500">{NOTE[g.status]}</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {g.insights.map((insight, i) => (
                <li key={i} className="text-sm">
                  <p className="text-vam-ink">{insight.text}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Căn cứ: {insight.people} mentee (hồ sơ {insight.fromProfiles}, recap {insight.fromRecaps})
                    {insight.related.length > 0 ? ` · Liên quan: ${insight.related.map(categoryLabel).join(", ")}` : ""}
                  </p>
                  {insight.topics.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {insight.topics.map((t, j) => (
                        <li key={j}>
                          <span className="font-medium">{t.title}</span>
                          {t.format ? ` (${t.format})` : ""}
                          {t.reason ? <span className="text-slate-600"> — {t.reason}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/** Lần quét bản cũ: chỉ xem lại để đối chiếu. */
function LegacyResult({ result }: { result: LegacyScanResult }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="text-slate-500">Kết quả bản cũ (chỉ phân loại theo ngành học, chưa có Insight).</p>
      <ul className="list-disc pl-5">
        {result.categories.map((c) => (
          <li key={c.category}>
            {c.label}: {c.count} mentee
            {c.needs.length ? ` · ${c.needs.map((n) => n.text).join("; ")}` : ""}
            {c.topics.length ? ` · Chủ đề: ${c.topics.join("; ")}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScanResultView({ result }: { result: ScanResult }) {
  return result.version === 2 ? <InsightResult result={result} /> : <LegacyResult result={result} />;
}

export function SourceStatsView({ stats }: { stats: SourceStats }) {
  const recapRows: [string, number][] = [
    ["Đã tích hợp vào phân tích", stats.recapsCurrent],
    ["Mới, chưa xử lý", stats.recapsNew],
    ["Đã chỉnh sửa, chờ quét lại", stats.recapsEditedPending],
    ["Từng chỉnh sửa và đã quét lại", stats.recapsEditedDone],
    ["Đã xóa / loại sau khi quét", stats.recapsRemoved],
    ["Không có nội dung để phân tích", stats.recapsWithoutContent]
  ];
  return (
    <section className="grid gap-3 sm:grid-cols-2" aria-label="Thống kê dữ liệu đã xử lý">
      <div className="rounded-md border border-vam-line bg-white px-4 py-3 text-sm">
        <p className="text-slate-500">Tổng hồ sơ Mentee đã xử lý</p>
        <p className="text-2xl font-semibold text-vam-ink">{stats.profilesProcessed}</p>
        <p className="mt-1 text-slate-600">
          Trên {stats.profilesTotal} hồ sơ trong phạm vi · {stats.profilesPending} hồ sơ chờ phân tích
        </p>
      </div>
      <div className="rounded-md border border-vam-line bg-white px-4 py-3 text-sm">
        <p className="text-slate-500">Tổng Recap đã xử lý (tính cả recap đã sửa, đã xóa)</p>
        <p className="text-2xl font-semibold text-vam-ink">{stats.recapsProcessed}</p>
        <dl className="mt-1 text-slate-600">
          {recapRows.map(([label, n]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt>{label}</dt>
              <dd className="font-medium">{n}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
