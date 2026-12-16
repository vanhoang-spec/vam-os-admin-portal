"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addBlacklistEntriesBulkAction, addBlacklistEntryAction } from "@/app/actions/event-blacklist";
import {
  BLACKLIST_MAX_COUNT,
  BULK_BLACKLIST_MAX,
  DEFAULT_BLACKLIST_REASON,
  effectiveSetting,
  parseBlockedCount,
  type BlacklistSetting
} from "@/lib/event-blacklist-core";

export type AbsencePanelRow = {
  registrationId: string;
  fullName: string;
  openEntry: boolean;
};

type Result = {
  ok: boolean;
  message: string;
  skipped: Array<{ name: string; message: string }>;
};

/**
 * Danh sách vắng mặt của MỘT Event (VAM00052): chọn từng người hoặc chọn tất cả, thiết lập chung số event bị
 * chặn + lý do, sửa riêng cho từng người, xem lại rồi mới xác nhận. Thao tác lẻ của VAM00045 giữ nguyên.
 */
export function AbsenceBulkPanel({ eventId, rows }: { eventId: string; rows: AbsencePanelRow[] }) {
  const router = useRouter();
  const selectable = rows.filter((row) => !row.openEntry);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [common, setCommon] = useState<BlacklistSetting>({
    blockedCount: "1",
    reason: DEFAULT_BLACKLIST_REASON
  });
  const [overrides, setOverrides] = useState<Record<string, Partial<BlacklistSetting>>>({});
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();

  const chosen = selectable.filter((row) => selected.has(row.registrationId));
  const allSelected = selectable.length > 0 && chosen.length === selectable.length;
  const plan = chosen.map((row) => {
    const setting = effectiveSetting(common, overrides[row.registrationId]);
    const override = overrides[row.registrationId] ?? {};
    return {
      row,
      setting,
      customCount: Boolean(String(override.blockedCount ?? "").trim()),
      customReason: Boolean(String(override.reason ?? "").trim()),
      countError: parseBlockedCount(setting.blockedCount).ok ? null : "Số event không hợp lệ"
    };
  });
  const hasError = plan.some((item) => item.countError);
  const tooMany = chosen.length > BULK_BLACKLIST_MAX;

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const setOverride = (id: string, key: keyof BlacklistSetting, value: string) => setOverrides((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));

  const submit = () => {
    // Gửi đúng danh sách vừa hiện ở hộp xác nhận.
    const items = plan.map(({ row, setting }) => ({
      registrationId: row.registrationId,
      blockedCount: setting.blockedCount,
      reason: setting.reason
    }));
    startTransition(async () => {
      const response = await addBlacklistEntriesBulkAction(items);
      setResult({
        ok: response.ok,
        message: response.message,
        skipped: response.skipped ?? []
      });
      setConfirming(false);
      if (response.added || response.skipped?.length) {
        setSelected(new Set());
        setOverrides({});
      }
      router.refresh();
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-vam-line bg-white p-3 text-sm">
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={allSelected}
            disabled={!selectable.length}
            onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((row) => row.registrationId)))}
          />
          Chọn tất cả {selectable.length} Mentee đang hiển thị
        </label>
        <span>
          Đã chọn: <strong>{chosen.length}</strong>
        </span>
        <label className="text-xs">
          Số event bị chặn (chung)
          <input
            type="number"
            min={1}
            max={BLACKLIST_MAX_COUNT}
            value={common.blockedCount}
            onChange={(event) =>
              setCommon((prev) => ({
                ...prev,
                blockedCount: event.target.value
              }))
            }
            className="ml-1 w-16 rounded border border-vam-line p-1 text-sm"
          />
        </label>
        <label className="text-xs">
          Lý do (chung)
          <input
            value={common.reason}
            maxLength={1000}
            onChange={(event) => setCommon((prev) => ({ ...prev, reason: event.target.value }))}
            className="ml-1 w-72 rounded border border-vam-line p-1 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={!chosen.length || tooMany || pending}
          onClick={() => {
            setResult(null);
            setConfirming(true);
          }}
          className="rounded-md bg-vam-ink px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          Đưa {chosen.length || ""} người đã chọn vào black list
        </button>
        {tooMany ? <span className="text-xs text-red-700">Mỗi lượt tối đa {BULK_BLACKLIST_MAX} Mentee.</span> : null}
      </div>

      {result ? (
        <div
          role="status"
          className={`rounded-md border p-3 text-sm ${result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
        >
          <p>{result.message}</p>
          {result.skipped.length ? (
            <ul className="mt-1 list-disc pl-5 text-xs">
              {result.skipped.map((item, index) => (
                <li key={index}>
                  {item.name}: {item.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="vam-table-frame overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="w-8 p-2"></th>
              <th className="p-2">Mentee</th>
              <th className="p-2">Thiết lập riêng (để trống = dùng chung)</th>
              <th className="p-2">Đưa riêng lẻ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isSelected = selected.has(row.registrationId);
              const override = overrides[row.registrationId] ?? {};
              return (
                <tr key={row.registrationId} className="border-t border-vam-line align-top">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${row.fullName}`}
                      checked={isSelected}
                      disabled={row.openEntry}
                      onChange={(event) => toggle(row.registrationId, event.target.checked)}
                    />
                  </td>
                  <td className="p-2 font-medium">{row.fullName}</td>
                  <td className="p-2">
                    {isSelected ? (
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="number"
                          min={1}
                          max={BLACKLIST_MAX_COUNT}
                          aria-label={`Số event bị chặn riêng cho ${row.fullName}`}
                          placeholder={common.blockedCount}
                          value={override.blockedCount ?? ""}
                          onChange={(event) => setOverride(row.registrationId, "blockedCount", event.target.value)}
                          className="w-16 rounded border border-vam-line p-1 text-sm"
                        />
                        <input
                          aria-label={`Lý do riêng cho ${row.fullName}`}
                          placeholder={common.reason}
                          maxLength={1000}
                          value={override.reason ?? ""}
                          onChange={(event) => setOverride(row.registrationId, "reason", event.target.value)}
                          className="w-64 rounded border border-vam-line p-1 text-sm"
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="p-2">
                    {row.openEntry ? (
                      <span className="text-xs text-slate-500">Đang trong black list</span>
                    ) : (
                      <form action={addBlacklistEntryAction} className="flex flex-wrap items-start gap-2">
                        <input type="hidden" name="registration_id" value={row.registrationId} />
                        <input type="hidden" name="event" value={eventId} />
                        <label className="text-xs">
                          Số event
                          <input
                            type="number"
                            name="blocked_count"
                            min={1}
                            max={BLACKLIST_MAX_COUNT}
                            defaultValue={1}
                            required
                            className="ml-1 w-14 rounded border border-vam-line p-1 text-sm"
                          />
                        </label>
                        <input name="reason" defaultValue={DEFAULT_BLACKLIST_REASON} maxLength={1000} className="w-56 rounded border border-vam-line p-1 text-sm" />
                        <button type="submit" className="rounded border border-vam-line px-2 py-1 text-xs hover:bg-slate-50">
                          Đưa vào
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {confirming ? (
        <div role="dialog" aria-modal="true" aria-labelledby="blacklist-xac-nhan" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-5 text-sm shadow-xl">
            <h2 id="blacklist-xac-nhan" className="mb-2 text-base font-semibold text-vam-ink">
              Xác nhận đưa vào black list
            </h2>
            <p className="mb-2">
              Sắp đưa <strong>{plan.length}</strong> Mentee vào black list. Thiết lập chung: chặn <strong>{common.blockedCount || "?"}</strong> event, lý do “
              {common.reason.trim() || DEFAULT_BLACKLIST_REASON}”. Dòng in đậm là thiết lập riêng.
            </p>
            <div className="vam-table-frame mb-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-1">#</th>
                    <th className="p-1">Mentee</th>
                    <th className="p-1">Số event bị chặn</th>
                    <th className="p-1">Lý do</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.map((item, index) => (
                    <tr key={item.row.registrationId} className="border-t border-vam-line align-top">
                      <td className="p-1">{index + 1}</td>
                      <td className="p-1">{item.row.fullName}</td>
                      <td className={`p-1 ${item.customCount ? "font-semibold" : ""}`}>
                        {item.setting.blockedCount}
                        {item.countError ? <span className="ml-1 text-xs text-red-700">{item.countError}</span> : null}
                      </td>
                      <td className={`p-1 ${item.customReason ? "font-semibold" : ""}`}>{item.setting.reason || DEFAULT_BLACKLIST_REASON}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hasError ? <p className="mb-2 text-red-700">Sửa số event không hợp lệ (1–{BLACKLIST_MAX_COUNT}) trước khi xác nhận.</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} disabled={pending} className="rounded-md border border-vam-line px-3 py-1.5">
                Quay lại
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={pending || hasError}
                className="rounded-md bg-vam-ink px-3 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                {pending ? "Đang ghi…" : `Xác nhận đưa ${plan.length} người vào black list`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
