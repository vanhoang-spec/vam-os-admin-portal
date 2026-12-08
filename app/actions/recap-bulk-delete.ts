"use server";

import { revalidatePath } from "next/cache";
import { bulkSoftDeleteRecaps, type BulkDeleteResult } from "@/lib/admin-corrections";

/** VAM00048: chỉ gọi sau bước xác nhận thứ hai. Quyền, mùa và danh sách đều kiểm lại ở server. */
export async function bulkDeleteRecapsAction(items: Array<{ id: string; updatedAt: string | null }>): Promise<BulkDeleteResult> {
  try {
    const result = await bulkSoftDeleteRecaps({ items });
    if (result.summary?.deleted) {
      revalidatePath("/operations/recaps");
      revalidatePath("/operations");
    }
    return result;
  } catch (error) {
    console.error("[bulkDeleteRecapsAction] unhandled error", error);
    return { ok: false, message: "Lỗi hệ thống, chưa rõ đã xoá được bao nhiêu recap. Tải lại trang để kiểm tra." };
  }
}
