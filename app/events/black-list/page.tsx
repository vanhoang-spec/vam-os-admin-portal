import Link from "next/link";
import { Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";
import { addBlacklistEntryAction, removeBlacklistEntryAction, updateBlacklistReasonAction } from "@/app/actions/event-blacklist";
import { BLACKLIST_MAX_COUNT, BLACKLIST_STATUS_LABEL, DEFAULT_BLACKLIST_REASON } from "@/lib/event-blacklist-core";
import { ABSENCE_WINDOW_DAYS, getBlacklistPageData } from "@/lib/event-blacklist";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

function eventLabel(event: Record<string, any> | null) {
  if (!event) return "(sự kiện đã xoá)";
  const name = String(event.event_name ?? "Sự kiện");
  const session = event.series_id && event.series_index ? ` · buổi ${event.series_index}/${event.series_total ?? "?"}` : "";
  return `${name}${session}`;
}

const STATUS_CLASS = {
  active: "bg-rose-50 text-rose-700",
  expired: "bg-slate-100 text-slate-600",
  removed: "bg-amber-50 text-amber-700"
} as const;

export default async function EventBlacklistPage(props: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const data = await getBlacklistPageData();

  return (
    <>
      <PageHeader
        title="Black list sự kiện"
        description="Đối chiếu đăng ký với check-in của các sự kiện đã kết thúc. Hệ thống không tự đưa ai vào black list: admin chọn từng lượt vắng và đặt số event tiếp theo bị chặn đăng ký."
      />
      <Link href="/events" className="w-fit text-sm text-slate-600 hover:underline">
        ← Danh sách sự kiện
      </Link>
      {searchParams.ok ? <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{searchParams.ok}</p> : null}
      {searchParams.err ? <ErrorBox message={searchParams.err} /> : null}
      {data.error ? <ErrorBox message={data.error} /> : null}

      <Card>
        <h2 className="mb-2 text-base font-semibold">Black list</h2>
        {data.entries.length === 0 ? (
          <EmptyState message="Chưa có ai trong black list." />
        ) : (
          <div className="vam-table-frame overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-2">Mentee</th>
                  <th className="p-2">Event vắng</th>
                  <th className="p-2">Lý do</th>
                  <th className="p-2">Còn bị chặn</th>
                  <th className="p-2">Trạng thái</th>
                  <th className="p-2"></th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr key={entry.id} className="border-t border-vam-line align-top">
                    <td className="p-2">
                      <div className="font-medium">{entry.fullName}</div>
                      <div className="text-xs text-slate-500">Đưa vào {formatDateTime(entry.createdAt)}</div>
                    </td>
                    <td className="p-2">
                      <div>{eventLabel(entry.event)}</div>
                      <div className="text-xs text-slate-500">{entry.event ? formatDateTime(entry.event.starts_at) : ""}</div>
                    </td>
                    <td className="p-2">
                      <form action={updateBlacklistReasonAction} className="flex flex-col gap-1">
                        <input type="hidden" name="id" value={entry.id} />
                        <textarea name="reason" defaultValue={entry.reason} rows={2} maxLength={1000} className="w-64 rounded border border-vam-line p-1 text-sm" />
                        <button type="submit" className="w-fit text-xs text-vam-green hover:underline">
                          Lưu lý do
                        </button>
                      </form>
                    </td>
                    <td className="p-2">
                      {entry.status === "active" ? `${entry.remaining} / ${entry.blockedCount} event` : "—"}
                      {entry.status === "active" && entry.scope.length ? (
                        <ul className="mt-1 text-xs text-slate-500">
                          {entry.scope
                            .filter((event) => Date.parse(String(event.starts_at)) > Date.now())
                            .map((event) => (
                              <li key={event.id}>
                                {eventLabel(event)} · {formatDateTime(event.starts_at)}
                              </li>
                            ))}
                        </ul>
                      ) : null}
                    </td>
                    <td className="p-2">
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[entry.status]}`}>
                        {BLACKLIST_STATUS_LABEL[entry.status]}
                      </span>
                      {entry.removedAt ? <div className="mt-1 text-xs text-slate-500">{formatDateTime(entry.removedAt)}</div> : null}
                    </td>
                    <td className="p-2">
                      {entry.status === "active" ? (
                        <form action={removeBlacklistEntryAction}>
                          <input type="hidden" name="id" value={entry.id} />
                          <button type="submit" className="rounded border border-vam-line px-2 py-1 text-xs hover:bg-slate-50">
                            Gỡ sớm
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 text-base font-semibold">Vắng mặt ({ABSENCE_WINDOW_DAYS} ngày gần nhất)</h2>
        <p className="mb-2 text-xs text-slate-500">
          Đăng ký còn hiệu lực mà không check-in ở sự kiện đã kết thúc. Đăng ký đã huỷ không tính vắng. Event vắng thuộc chuỗi: chỉ chặn N buổi tiếp
          theo trong chính chuỗi đó. Event lẻ: chỉ chặn N event lẻ tiếp theo.
        </p>
        {data.absences.length === 0 ? (
          <EmptyState message="Không có lượt vắng nào." />
        ) : (
          <div className="vam-table-frame overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-2">Mentee</th>
                  <th className="p-2">Event vắng</th>
                  <th className="p-2">Đưa vào black list</th>
                </tr>
              </thead>
              <tbody>
                {data.absences.map((row) => (
                  <tr key={row.registrationId} className="border-t border-vam-line align-top">
                    <td className="p-2 font-medium">{row.fullName}</td>
                    <td className="p-2">
                      <div>{eventLabel(row.event)}</div>
                      <div className="text-xs text-slate-500">{formatDateTime(row.event.starts_at)}</div>
                    </td>
                    <td className="p-2">
                      {row.openEntry ? (
                        <span className="text-xs text-slate-500">Đang trong black list</span>
                      ) : (
                        <form action={addBlacklistEntryAction} className="flex flex-wrap items-start gap-2">
                          <input type="hidden" name="registration_id" value={row.registrationId} />
                          <label className="text-xs">
                            Số event bị chặn
                            <input type="number" name="blocked_count" min={1} max={BLACKLIST_MAX_COUNT} defaultValue={1} required className="ml-1 w-16 rounded border border-vam-line p-1 text-sm" />
                          </label>
                          <input name="reason" defaultValue={DEFAULT_BLACKLIST_REASON} maxLength={1000} className="w-72 rounded border border-vam-line p-1 text-sm" />
                          <button type="submit" className="rounded bg-vam-ink px-2 py-1 text-xs font-medium text-white hover:bg-vam-ink/90">
                            Đưa vào black list
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
