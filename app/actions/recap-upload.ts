"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { commitRecapUpload, previewRecapUpload } from "@/lib/admin-corrections";
import { readRecapListXlsx } from "@/lib/ai/uploads";
import { canEditRecap } from "@/lib/permissions";
import { RECAP_FILE_FIELD, keepDecisionValue, parseKeepDecisions, type PreviewRow, type RecapUploadPreview } from "@/lib/recap-upload-core";

/** Dòng xem trước gửi về trình duyệt: không kèm nội dung bài (dài, và trình duyệt không cần). */
export type RecapPreviewRowView = Omit<PreviewRow, "record"> & { valid: boolean; keepValue: string };

export type RecapUploadState = {
  ok: boolean;
  message: string | null;
  /** "preview" = đang chờ xác nhận; "done" = đã ghi. */
  stage: "idle" | "preview" | "done";
  fileName?: string;
  seasonCode?: string;
  fingerprint?: string;
  previewToken?: string;
  summary?: Omit<RecapUploadPreview, "rows">;
  rows?: RecapPreviewRowView[];
};

function toView(preview: RecapUploadPreview) {
  const { rows, ...summary } = preview;
  return {
    summary,
    rows: rows.map(({ record, ...rest }) => ({ ...rest, valid: Boolean(record), keepValue: keepDecisionValue({ ...rest, record }) }))
  };
}

/**
 * Một action cho cả hai bước (ô `intent`): "preview" chỉ đọc; "confirm" đọc LẠI byte file và tính lại
 * toàn bộ trên máy chủ trước khi ghi. Byte file chỉ đi qua lib/ai/uploads.ts › readRecapListXlsx.
 */
export async function recapUploadAction(_previous: RecapUploadState, formData: FormData): Promise<RecapUploadState> {
  const fail = (message: string): RecapUploadState => ({ ok: false, message, stage: "idle" });
  try {
    const adminUser = await getCurrentAdminUser();
    if (!canEditRecap(adminUser)) return fail("Bạn không có quyền thêm mentoring recap.");

    const upload = await readRecapListXlsx(formData, RECAP_FILE_FIELD);
    if (!upload.ok) return fail(upload.message);
    const seasonCode = String(formData.get("season_code") ?? "");
    const intent = String(formData.get("intent") ?? "preview");

    if (intent !== "confirm") {
      const result = await previewRecapUpload(seasonCode, upload.table);
      if (!result.ok) return fail(result.message);
      return {
        ok: true,
        message: `Đã đọc ${result.preview.total} dòng từ ${upload.name}. Chưa ghi gì — kiểm tra rồi bấm xác nhận.`,
        stage: "preview",
        fileName: upload.name,
        seasonCode: result.seasonCode,
        fingerprint: result.fingerprint, previewToken: randomUUID(),
        ...toView(result.preview)
      };
    }

    const result = await commitRecapUpload({
      seasonCode,
      table: upload.table,
      fingerprint: formData.get("fingerprint"),
      previewToken: formData.get("preview_token"),
      keep: parseKeepDecisions(formData.getAll("keep")),
      fileName: upload.name
    });
    if (!result.ok) {
      if (result.preview) {
        return { ok: false, message: result.message, stage: "preview", fileName: upload.name, seasonCode, fingerprint: result.fingerprint, previewToken: randomUUID(), ...toView(result.preview) };
      }
      return fail(result.message);
    }
    revalidatePath("/operations");
    revalidatePath("/data-issues");
    revalidatePath("/recaps");
    return { ok: true, message: result.message, stage: "done", fileName: upload.name };
  } catch (error) {
    console.error("[recapUploadAction]", error);
    return fail("Lỗi hệ thống. Vui lòng thử lại.");
  }
}
