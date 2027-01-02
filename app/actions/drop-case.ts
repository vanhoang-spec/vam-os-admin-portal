"use server";

/** Drop Case (VAM00066). Chỉ chuyển tiếp: lib/drop-cases.ts tự kiểm quyền và kiểm lại mọi đầu vào. */
import { revalidatePath } from "next/cache";
import { capNhatDropCase, dongDropCase, doiViecDropCase, taoDropCase, type KetQua } from "@/lib/drop-cases";
import { createCrmNoteAction } from "@/lib/lifecycle-crm";

export type TrangThaiFormCase = { ok: boolean; message: string } | null;

function lamMoi(kq: KetQua): TrangThaiFormCase {
  if (kq.ok) {
    revalidatePath("/matches", "layout");
    revalidatePath("/people/[id]", "page");
    revalidatePath("/my-work");
  }
  return kq;
}

export async function taoDropCaseAction(_prev: TrangThaiFormCase, f: FormData): Promise<TrangThaiFormCase> {
  return lamMoi(
    await taoDropCase({ matchId: f.get("match_id"), benDrop: f.get("ben_drop"), lyDo: f.get("ly_do"), phuTrach: f.get("phu_trach"), han: f.get("han") })
  );
}

export async function capNhatDropCaseAction(_prev: TrangThaiFormCase, f: FormData): Promise<TrangThaiFormCase> {
  return lamMoi(
    await capNhatDropCase({ caseId: f.get("case_id"), trangThai: f.get("trang_thai"), benDrop: f.get("ben_drop"), phuTrach: f.get("phu_trach"), han: f.get("han") })
  );
}

export async function dongDropCaseAction(_prev: TrangThaiFormCase, f: FormData): Promise<TrangThaiFormCase> {
  return lamMoi(await dongDropCase({ caseId: f.get("case_id"), ketQua: f.get("ket_qua"), ketQuaKhac: f.get("ket_qua_khac") }));
}

export async function doiViecDropCaseAction(_prev: TrangThaiFormCase, f: FormData): Promise<TrangThaiFormCase> {
  return lamMoi(await doiViecDropCase({ caseId: f.get("case_id"), viec: f.get("viec") }));
}

/** Ghi một lần liên hệ: đi đúng đường ghi chú CRM có sẵn (cùng phép kiểm quyền), không tạo thêm case hay việc. */
export async function ghiLienHeDropCaseAction(_prev: TrangThaiFormCase, f: FormData): Promise<TrangThaiFormCase> {
  const kq = await createCrmNoteAction({ ok: false, message: null }, f);
  return lamMoi(kq.ok ? { ok: true, message: "Đã ghi vào CRM." } : { ok: false, message: kq.message ?? "Không lưu được." });
}
