"use server";

/**
 * Báo ban tổ chức — Mentoring issue: server action. Mỗi hàm chỉ chuyển tiếp sang lib/mentoring-issues.ts,
 * nơi tự kiểm quyền và kiểm lại đầu vào; không hàm nào ở đây tin dữ liệu trình duyệt gửi lên.
 *
 * Hai hàm đầu gọi từ trang CÔNG KHAI (không đăng nhập). Vai (mentor/mentee) không phải ranh giới quyền —
 * ai cũng mở được cả hai trang — nên nhận như một tham số và chỉ kiểm hình dạng.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { capNhatIssue, guiMentoringIssue, xinLinkTaiAmThanh, type KetQuaCapNhat, type KetQuaGuiIssue } from "@/lib/mentoring-issues";
import { laVaiIssue } from "@/lib/mentoring-issue-core";

/** IP người gửi, chỉ để băm giới hạn tần suất. Trên Vercel phần tử đầu của x-forwarded-for do Vercel đặt. */
async function ipNguoiGui(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip")?.trim() || null;
}

export async function xinLinkTaiAmThanhAction(): Promise<{ path: string; signedUrl: string } | null> {
  return xinLinkTaiAmThanh(await ipNguoiGui());
}

export async function guiMentoringIssueAction(vai: string, input: Record<string, unknown>): Promise<KetQuaGuiIssue> {
  if (!laVaiIssue(vai)) return { ok: false, message: "Không xác định được form.", errors: {} };
  const safe = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  return guiMentoringIssue(vai, safe, await ipNguoiGui());
}

export type TrangThaiFormCapNhat = { ok: boolean; message: string } | null;

/** Trang chi tiết nội bộ: đổi trạng thái + ghi chú. Dùng với useFormState của react-dom (React 18). */
export async function capNhatIssueAction(_prev: TrangThaiFormCapNhat, formData: FormData): Promise<TrangThaiFormCapNhat> {
  const id = String(formData.get("id") ?? "");
  const kq: KetQuaCapNhat = await capNhatIssue({ id, trangThai: formData.get("trangThai"), ghiChu: formData.get("ghiChu") ?? "" });
  if (!kq.ok) return { ok: false, message: kq.error };
  revalidatePath("/operations/issues", "layout");
  revalidatePath("/my-work");
  return { ok: true, message: "Đã lưu." };
}
