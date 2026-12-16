import Link from "next/link";
import { Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";
import { removeBlacklistEntryAction, updateBlacklistReasonAction } from "@/app/actions/event-blacklist";
import { ABSENCE_RULE_LABEL, BLACKLIST_STATUS_LABEL } from "@/lib/event-blacklist-core";
import { blacklistEventLabel as eventLabel, getBlacklistPageData } from "@/lib/event-blacklist";
import { formatDate, formatDateTime } from "@/lib/utils";
import { AbsenceBulkPanel } from "./absence-bulk-panel";

export const dynamic = "force-dynamic";

const STATUS_CLASS = {
  active: "bg-rose-50 text-rose-700",
  expired: "bg-slate-100 text-slate-600",
  removed: "bg-amber-50 text-amber-700"
} as const;

export default async function EventBlacklistPage(props: { searchParams: Promise<{ ok?: string; err?: string; event?: string }> }) {
  const searchParams = await props.searchParams;
  const data = await getBlacklistPageData({
    eventId: searchParams.event ?? null
  });
  const selectedId = data.selectedEvent ? String(data.selectedEvent.id) : "";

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
                        <input type="hidden" name="event" value={selectedId} />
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
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[entry.status]}`}>{BLACKLIST_STATUS_LABEL[entry.status]}</span>
                      {entry.removedAt ? <div className="mt-1 text-xs text-slate-500">{formatDateTime(entry.removedAt)}</div> : null}
                    </td>
                    <td className="p-2">
                      {entry.status === "active" ? (
                        <form action={removeBlacklistEntryAction}>
                          <input type="hidden" name="id" value={entry.id} />
                          <input type="hidden" name="event" value={selectedId} />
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
        <h2 className="mb-1 text-base font-semibold">Vắng mặt theo Event</h2>
        <p className="mb-2 text-xs text-slate-500">
          Chọn một Event đã kết thúc (mọi thời điểm). Event tạo trước chức năng Confirm: đã đăng ký nhưng không check-in. Event tạo sau và có form Confirm: đã Confirm
          nhưng không check-in. Đăng ký đã huỷ không tính vắng. Event vắng thuộc chuỗi: chỉ chặn N buổi tiếp theo trong chính chuỗi đó. Event lẻ: chỉ chặn N event lẻ tiếp
          theo.
        </p>
        <form method="get" className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="loc-event" className="font-medium">
            Event
          </label>
          <select id="loc-event" name="event" defaultValue={selectedId} className="max-w-xl rounded border border-vam-line p-1.5 text-sm">
            {data.endedEvents.map((event) => (
              <option key={event.id} value={event.id}>
                {event.startsAt ? `${formatDate(event.startsAt)} · ` : ""}
                {event.label}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-md border border-vam-line px-3 py-1.5 text-xs hover:bg-slate-50">
            Lọc
          </button>
        </form>
        {!data.selectedEvent ? (
          <EmptyState message="Chưa có Event nào đã kết thúc trong phạm vi của bạn." />
        ) : (
          <>
            <p className="mb-2 text-xs text-slate-600">
              {eventLabel(data.selectedEvent)} · {formatDateTime(data.selectedEvent.starts_at)} · Quy tắc vắng: {ABSENCE_RULE_LABEL[data.absenceRule]} ·{" "}
              <strong>{data.absences.length}</strong> Mentee vắng
            </p>
            {data.absences.length === 0 ? (
              <EmptyState message="Không có lượt vắng nào ở Event này." />
            ) : (
              <AbsenceBulkPanel key={selectedId} eventId={selectedId} rows={data.absences} />
            )}
          </>
        )}
      </Card>
    </>
  );
}
