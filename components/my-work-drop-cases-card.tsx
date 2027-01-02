"use client";

/** Thẻ "Xử lý Drop Case" trên Công việc của tôi (VAM00066): case giao cho CHÍNH người xem. */
import Link from "next/link";
import { useFormState } from "react-dom";
import { doiViecDropCaseAction, type TrangThaiFormCase } from "@/app/actions/drop-case";
import { SubmitButton } from "@/components/submit-button";
import { TRANG_THAI_CASE_NHAN, VIEC_CASE_NHAN, viecQuaHan, xepViecCase, type DropCase } from "@/lib/drop-case-core";
import { formatDate } from "@/lib/utils";

type Viec = DropCase & { mentor: string; mentee: string };

function DoiViec({ item }: { item: Viec }) {
  const [state, action] = useFormState<TrangThaiFormCase, FormData>(doiViecDropCaseAction, null);
  const dangLam = item.viec === "dang_lam";
  return (
    <form action={action}>
      <input type="hidden" name="case_id" value={item.id} />
      <input type="hidden" name="viec" value={dangLam ? "can_lam" : "dang_lam"} />
      <SubmitButton variant="outline" pendingText="Đang lưu…" className="h-auto px-3 py-1 text-xs">{dangLam ? "Chuyển về Cần làm" : "Bắt đầu làm"}</SubmitButton>
      {state && !state.ok ? <p role="status" className="mt-1 text-xs text-red-700">{state.message}</p> : null}
    </form>
  );
}

export function MyWorkDropCasesCard({ items, homNay }: { items: Viec[]; homNay: string }) {
  if (!items.length) return null;
  const rows = xepViecCase(items, homNay);
  const dem = (f: (i: Viec) => boolean) => rows.filter(f).length;
  return (
    <section aria-labelledby="my-work-drop-cases" className="mb-4 rounded-lg border border-vam-line bg-white p-4 text-sm text-vam-ink">
      <h2 id="my-work-drop-cases" className="mb-1 font-bold">Xử lý Drop Case ({dem((i) => i.viec !== "hoan_tat")})</h2>
      <p className="mb-3 text-xs text-slate-600">
        Cần làm {dem((i) => i.viec === "can_lam")} · Đang làm {dem((i) => i.viec === "dang_lam")} · Quá hạn {dem((i) => viecQuaHan(i, homNay))} · Hoàn tất {dem((i) => i.viec === "hoan_tat")}
      </p>
      <ul className="divide-y divide-vam-line">
        {rows.map((item) => {
          const quaHan = viecQuaHan(item, homNay);
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="font-medium">Mentor {item.mentor} – Mentee {item.mentee}</div>
                <div className={`text-xs ${quaHan ? "font-semibold text-red-700" : "text-slate-600"}`}>
                  {VIEC_CASE_NHAN[item.viec]}{quaHan ? " · Quá hạn" : ""}{item.han ? ` · Hạn ${formatDate(item.han)}` : ""} · Case: {TRANG_THAI_CASE_NHAN[item.trangThai]}
                </div>
              </div>
              <div className="flex items-start gap-2">
                {item.viec !== "hoan_tat" ? <DoiViec item={item} /> : null}
                <Link href={`/matches/${item.matchId}`} className="rounded-md border border-vam-line bg-white px-3 py-1 text-xs font-semibold text-vam-green hover:bg-vam-mint">
                  {item.viec === "hoan_tat" ? "Xem lại" : "Mở"}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
