/**
 * "Công việc của tôi" — NGUỒN THỨ HAI: báo cáo Mentoring issue còn nợ việc.
 *
 * Cùng tinh thần lib/my-work.ts: không bảng việc riêng, không bản sao. Nguồn là chính bảng gốc
 * mentoring_issue_reports; việc hiện khi trạng thái là Mới / Đang xử lý, và TỰ BIẾN MẤT khi ai đó đổi
 * sang Đã xử lý — không có đồng bộ nào để quên.
 *
 * Khác nguồn thứ nhất ở một điểm có chủ ý: issue KHÔNG giao riêng ai. Mọi người xử lý (Core team,
 * Support team, admin tier) cùng thấy cùng một danh sách. Quyền đọc kiểm ở lib/mentoring-issues.ts;
 * module này chỉ là phép ánh xạ thuần, không I/O, không đọc đồng hồ.
 */
import { newestFirst } from "@/lib/list-order";
import { TRANG_THAI_CON_VIEC, TRANG_THAI_ISSUE_NHAN, type TrangThaiIssue } from "@/lib/mentoring-issue-core";
import { mentoringIssueShortLabel, type MentoringIssueRole } from "@/lib/mentoring-issue-options";

export type MyWorkIssueSource = {
  id: string;
  vai: MentoringIssueRole;
  tenNguoiBao: string;
  tenDoiPhuong: string;
  vanDe: string[];
  guiLuc: string;
  trangThai: TrangThaiIssue;
};

export type MyWorkIssueItem = {
  id: string;
  /** "Mentee's issue" (mentor báo) | "Mentor's issue" (mentee báo) */
  kindLabel: string;
  /** "Mentor Nguyễn A báo về mentee Trần B" */
  title: string;
  summary: string;
  guiLuc: string;
  trangThai: TrangThaiIssue;
  statusLabel: string;
  href: string;
};

export function buildMyWorkIssueItems(rows: readonly MyWorkIssueSource[]): MyWorkIssueItem[] {
  const conViec = new Set<string>(TRANG_THAI_CON_VIEC);
  const items = rows
    .filter((r) => conViec.has(r.trangThai))
    .map((r) => ({
      id: r.id,
      kindLabel: r.vai === "mentor" ? "Mentee's issue" : "Mentor's issue",
      title: r.vai === "mentor" ? `Mentor ${r.tenNguoiBao} báo về mentee ${r.tenDoiPhuong}` : `Mentee ${r.tenNguoiBao} báo về mentor ${r.tenDoiPhuong}`,
      summary: r.vanDe.map(mentoringIssueShortLabel).join(" · "),
      guiLuc: r.guiLuc,
      trangThai: r.trangThai,
      statusLabel: TRANG_THAI_ISSUE_NHAN[r.trangThai],
      href: `/operations/issues/${r.id}`
    }));
  return newestFirst(items, (i) => i.guiLuc);
}
