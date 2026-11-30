import { NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { privateExportHeaders } from "@/lib/application-export-access";
import { canEditRecap } from "@/lib/permissions";
import { RECAP_UPLOAD_HEADERS, RECAP_UPLOAD_SAMPLE_ROW } from "@/lib/recap-upload-core";
import { plainTableXlsx } from "@/lib/xlsx-grouped-table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * File mẫu upload recap hàng loạt (VAM00042): dòng tiêu đề đúng tên cột máy chủ đọc + một dòng ví dụ
 * dữ liệu giả. Cổng như nút tải lên — người không nhập được recap thì không cần mẫu.
 */
export async function GET() {
  const adminUser = await getCurrentAdminUser();
  if (!canEditRecap(adminUser)) return new NextResponse("Không có quyền.", { status: 403 });
  const bytes = plainTableXlsx([...RECAP_UPLOAD_HEADERS], [RECAP_UPLOAD_SAMPLE_ROW], {
    sheetName: "Recap",
    widths: [6, 20, 16, 20, 24, 24, 60, 50]
  });
  return new NextResponse(new Uint8Array(bytes), { status: 200, headers: privateExportHeaders(XLSX, "mau-upload-recap.xlsx") });
}
