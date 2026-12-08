"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { bulkDeleteRecapsAction } from "@/app/actions/recap-bulk-delete";
import { BULK_DELETE_MAX } from "@/lib/recap-bulk-delete-core";

/** Thông tin một recap đủ để hiện lại ở hộp thoại xác nhận, kể cả khi dòng đó nằm ở trang khác. */
export type SelectableRecap = { id: string; updatedAt: string | null; label: string };

/**
 * Lựa chọn giữ qua các trang (VAM00048 mục 2.1): lưu trong sessionStorage theo mùa, nên chuyển trang
 * hay lọc lại không mất, đóng tab là hết. Chỉ một store cho cả ô chọn ở từng dòng lẫn thanh thao tác.
 */
type Store = { key: string; items: Map<string, SelectableRecap> };
const store: Store = { key: "", items: new Map() };
const listeners = new Set<() => void>();
let version = 0;

function load(key: string) {
  if (store.key === key) return;
  store.key = key;
  store.items = new Map();
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(key) ?? "[]") as SelectableRecap[];
    for (const item of raw) if (item?.id) store.items.set(item.id, item);
  } catch {
    // Dữ liệu cũ hỏng thì bắt đầu lại từ rỗng — không chọn gì là trạng thái an toàn.
  }
}
function commit() {
  version += 1;
  try {
    window.sessionStorage.setItem(store.key, JSON.stringify(Array.from(store.items.values())));
  } catch {
    // Không lưu được thì vẫn giữ trong bộ nhớ của trang.
  }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function useSelection(storageKey: string) {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    load(storageKey);
    setReady(true);
    listeners.forEach((listener) => listener());
  }, [storageKey]);
  return ready && store.key === storageKey ? store.items : new Map<string, SelectableRecap>();
}

export function RecapSelectBox({ storageKey, recap }: { storageKey: string; recap: SelectableRecap }) {
  const selected = useSelection(storageKey);
  return (
    <input
      type="checkbox"
      aria-label={`Chọn recap ${recap.label}`}
      checked={selected.has(recap.id)}
      onChange={(event) => {
        load(storageKey);
        // Luôn lưu bản đang hiện trên trang: dấu thời gian là thứ server dùng để biết dòng có bị sửa không.
        if (event.target.checked) store.items.set(recap.id, recap);
        else store.items.delete(recap.id);
        commit();
      }}
    />
  );
}

type Step = "idle" | "list" | "final";

export function RecapBulkBar({ storageKey, pageRecaps }: { storageKey: string; pageRecaps: SelectableRecap[] }) {
  const router = useRouter();
  const selected = useSelection(storageKey);
  const [step, setStep] = useState<Step>("idle");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const items = Array.from(selected.values());
  const allOnPage = pageRecaps.length > 0 && pageRecaps.every((recap) => selected.has(recap.id));
  const tooMany = items.length > BULK_DELETE_MAX;

  const togglePage = () => {
    load(storageKey);
    for (const recap of pageRecaps) {
      if (allOnPage) store.items.delete(recap.id);
      else store.items.set(recap.id, recap);
    }
    commit();
  };
  const clearAll = () => {
    load(storageKey);
    store.items.clear();
    commit();
  };
  const confirmDelete = () => {
    // Chụp đúng danh sách đang hiện ở hộp thoại: thứ gửi đi phải là thứ admin vừa xác nhận.
    const confirmed = items.map(({ id, updatedAt }) => ({ id, updatedAt }));
    startTransition(async () => {
      const response = await bulkDeleteRecapsAction(confirmed);
      setResult({ ok: response.ok, message: response.message });
      setStep("idle");
      if (response.summary?.deleted || response.summary?.skipped) {
        // Bỏ chọn mọi dòng đã gửi đi; dòng chưa xoá được sẽ hiện lại trên danh sách mới để chọn lại.
        load(storageKey);
        store.items.clear();
        commit();
      }
      router.refresh();
    });
  };

  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-vam-line bg-white p-3 text-sm">
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={allOnPage} onChange={togglePage} disabled={!pageRecaps.length} />
          Chọn tất cả {pageRecaps.length} recap trên trang này
        </label>
        <span>
          Đã chọn: <strong>{items.length}</strong>
        </span>
        {items.length ? (
          <>
            <button type="button" onClick={clearAll} className="rounded-md border border-vam-line px-3 py-1.5">
              Bỏ chọn tất cả
            </button>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setStep("list");
              }}
              disabled={tooMany || pending}
              className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              Xoá đã chọn
            </button>
          </>
        ) : null}
        {tooMany ? <span className="text-red-700">Mỗi lượt xoá tối đa {BULK_DELETE_MAX} recap.</span> : null}
      </div>
      {result ? (
        <p role="status" className={`rounded-md border p-3 text-sm ${result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          {result.message}
        </p>
      ) : null}

      {step !== "idle" ? (
        <div role="dialog" aria-modal="true" aria-labelledby="xoa-recap-tieu-de" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 text-sm shadow-xl">
            {step === "list" ? (
              <>
                <h2 id="xoa-recap-tieu-de" className="mb-2 text-base font-semibold text-vam-ink">
                  Bước 1/2 · Kiểm tra danh sách xoá
                </h2>
                <p className="mb-2">
                  Bạn đã chọn <strong>{items.length}</strong> recap. Kiểm tra lại danh sách dưới đây:
                </p>
                <ol className="mb-4 max-h-64 list-decimal overflow-y-auto rounded border border-vam-line py-2 pl-8 pr-2">
                  {items.map((item) => (
                    <li key={item.id}>{item.label}</li>
                  ))}
                </ol>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setStep("idle")} className="rounded-md border border-vam-line px-3 py-1.5">
                    Huỷ
                  </button>
                  <button type="button" onClick={() => setStep("final")} className="rounded-md bg-vam-green px-3 py-1.5 font-semibold text-white">
                    Tiếp tục
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="xoa-recap-tieu-de" className="mb-2 text-base font-semibold text-red-700">
                  Bước 2/2 · Xác nhận xoá
                </h2>
                <p className="mb-2">
                  Sắp xoá <strong>{items.length}</strong> recap. Các recap này sẽ biến khỏi danh sách và không còn được tính vào thống kê.
                </p>
                <p className="mb-4 text-slate-600">
                  Hồ sơ mentee, mentor và dữ liệu khác không bị ảnh hưởng. Mỗi lần xoá được ghi vết; cần khôi phục thì báo kỹ thuật.
                </p>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setStep("list")} disabled={pending} className="rounded-md border border-vam-line px-3 py-1.5">
                    Quay lại
                  </button>
                  <button type="button" onClick={confirmDelete} disabled={pending} className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">
                    {pending ? "Đang xoá…" : "Xác nhận xoá"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
