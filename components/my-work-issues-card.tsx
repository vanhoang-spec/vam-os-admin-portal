import Link from "next/link";
import { formatDateTime } from "@/lib/utils";
import type { MyWorkIssueItem } from "@/lib/my-work-issues";

/**
 * Thẻ "Mentoring issue cần xử lý" trên Công việc của tôi — chỉ đọc. Danh sách rỗng thì không hiện gì:
 * xử lý xong mọi báo cáo là thẻ tự biến mất.
 */
export function MyWorkIssuesCard({ items }: { items: MyWorkIssueItem[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="my-work-issues" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-vam-ink">
      <h2 id="my-work-issues" className="mb-1 font-bold">
        Mentoring issue cần xử lý ({items.length})
      </h2>
      <p className="mb-3 text-xs text-slate-600">Báo cáo từ mentor/mentee chưa xử lý xong. Cả Core team và Support team cùng thấy danh sách này.</p>
      <ul className="divide-y divide-amber-200">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <div className="font-medium">
                <span className="mr-2 rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-amber-800">{item.kindLabel}</span>
                {item.title}
              </div>
              <div className="text-xs text-slate-600">
                {formatDateTime(item.guiLuc)} · {item.summary} · <b>{item.statusLabel}</b>
              </div>
            </div>
            <Link href={item.href} className="rounded-md border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100">
              Mở
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
