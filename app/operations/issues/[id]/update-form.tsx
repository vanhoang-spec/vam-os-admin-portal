"use client";

/** Đổi trạng thái + ghi chú nội bộ của một báo cáo Mentoring issue. React 18: useFormState của react-dom. */
import { useFormState, useFormStatus } from "react-dom";
import { capNhatIssueAction, type TrangThaiFormCapNhat } from "@/app/actions/mentoring-issue";
import { GHI_CHU_TOI_DA, TRANG_THAI_ISSUE, TRANG_THAI_ISSUE_NHAN, type TrangThaiIssue } from "@/lib/mentoring-issue-core";

function NutLuu() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
      {pending ? "Đang lưu…" : "Lưu"}
    </button>
  );
}

export function IssueUpdateForm({ id, trangThai, ghiChu }: { id: string; trangThai: TrangThaiIssue; ghiChu: string | null }) {
  const [state, action] = useFormState<TrangThaiFormCapNhat, FormData>(capNhatIssueAction, null);
  return (
    <form action={action} className="space-y-3 text-sm" aria-label="Xử lý báo cáo">
      <input type="hidden" name="id" value={id} />
      <div>
        <label htmlFor="mi-trang-thai" className="font-semibold">
          Trạng thái
        </label>
        <select id="mi-trang-thai" name="trangThai" defaultValue={trangThai} className="mt-1 block rounded-md border border-vam-line bg-white px-3 py-2">
          {TRANG_THAI_ISSUE.map((t) => (
            <option key={t} value={t}>
              {TRANG_THAI_ISSUE_NHAN[t]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="mi-ghi-chu" className="font-semibold">
          Ghi chú nội bộ <span className="font-normal text-slate-500">(chỉ ban tổ chức thấy)</span>
        </label>
        <textarea id="mi-ghi-chu" name="ghiChu" rows={4} maxLength={GHI_CHU_TOI_DA} defaultValue={ghiChu ?? ""} className="mt-1 w-full rounded-md border border-vam-line bg-white px-3 py-2" />
      </div>
      <div className="flex items-center gap-3">
        <NutLuu />
        {state ? (
          <span role="status" className={state.ok ? "text-emerald-700" : "text-red-700"}>
            {state.message}
          </span>
        ) : null}
      </div>
    </form>
  );
}
