import { NextResponse } from "next/server";
import { privateExportHeaders } from "@/lib/application-export-access";
import { loadCrossBoard } from "@/lib/cross-mentoring";
import { CROSS_EXPORT_HEADERS, CROSS_EXPORT_WIDTHS, crossExportRow } from "@/lib/cross-mentoring-view-core";
import { isUuid } from "@/lib/participant-invite-core";
import { plainTableXlsx } from "@/lib/xlsx-grouped-table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const refuse = (message: string, status: number) => new NextResponse(message, { status, headers: privateExportHeaders() });

/**
 * Xuất Excel bảng nhóm Cross Mentoring: đúng các dòng đang hiện, đúng thứ tự. Trình duyệt chỉ gửi mã các dòng, nội dung
 * đọc lại ở đây qua cùng cổng quyền với màn hình (loadCrossBoard). POST vì hàng trăm mã không vừa đường dẫn.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { seasonId?: unknown; ids?: unknown } | null;
  const ids = body?.ids;
  if (!isUuid(body?.seasonId) || !Array.isArray(ids) || !ids.every(isUuid)) return refuse("Yêu cầu không hợp lệ.", 400);
  const board = await loadCrossBoard(body.seasonId);
  if (!board.ok) return refuse(board.message, board.message.startsWith("Bạn không có quyền") ? 403 : 500);
  const byId = new Map(board.data.groups.map((g) => [g.id, g]));
  const rows = ids.flatMap((id) => {
    const group = byId.get(id);
    return group ? [crossExportRow(group)] : [];
  });
  const bytes = plainTableXlsx(CROSS_EXPORT_HEADERS, rows, { sheetName: "Cross Mentoring", widths: CROSS_EXPORT_WIDTHS });
  return new NextResponse(new Uint8Array(bytes), { status: 200, headers: privateExportHeaders(XLSX, "nhom-cross-mentoring.xlsx") });
}
