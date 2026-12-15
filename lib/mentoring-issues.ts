import "server-only";

/**
 * Báo ban tổ chức — Mentoring issue: phần máy chủ.
 *
 * Bảng mentoring_issue_reports bật RLS, không cấp gì cho anon/authenticated; mọi đọc/ghi đi bằng
 * service role SAU KHI tự kiểm ở đây:
 *   - gửi (công khai, không đăng nhập): kiểm lại toàn bộ đầu vào (lib/mentoring-issue-core.ts), ô bẫy,
 *     giới hạn tần suất theo IP băm, loại tệp bản thu theo byte đầu — TRƯỚC lệnh ghi duy nhất;
 *   - đọc / nghe / sửa: canHandleMentoringIssues + tài khoản active. Fail-closed: thiếu tài khoản, vai
 *     trò không đủ, không có client, lỗi đọc — đều là "không".
 * Trang công khai không bao giờ nhận lại dữ liệu nào của hệ thống (không mã, không tên, không đếm).
 */
import { createHash } from "node:crypto";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canHandleMentoringIssues } from "@/lib/permissions";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { currentSeasonId } from "@/lib/match-profile";
import { readAllPages, readAllPagesIn } from "@/lib/paged-read";
import { newestFirst } from "@/lib/list-order";
import { capLinkTaiAmThanh, kiemLoaiAmThanh, linkNgheAmThanh, type LinkTaiAmThanh } from "@/lib/mentoring-issue-audio";
import {
  LOI_NHIEU_LUOT,
  TAN_SUAT,
  TRANG_THAI_CON_VIEC,
  kiemGhiChu,
  kiemIssueMoi,
  laTrangThaiIssue,
  laVaiIssue,
  tenTheoVai,
  type TrangThaiIssue
} from "@/lib/mentoring-issue-core";
import { doKhopTen, type CapGhep, type KetQuaDoKhop } from "@/lib/mentoring-issue-match";
import type { MentoringIssueRole } from "@/lib/mentoring-issue-options";

type ServiceClient = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;
type Row = Record<string, unknown>;

const BANG = "mentoring_issue_reports";
const MOT_GIO = 3600 * 1000;
const LOI_MAY_CHU = "Hệ thống đang bận — bạn thử lại sau ít phút nhé.";

export type KetQuaGuiIssue = { ok: true } | { ok: false; message: string; errors: Record<string, string> };

/** Băm IP (không lưu IP thô). IP không đọc được dùng chung một nhóm — vẫn bị giới hạn, không lọt. */
export function bamIp(ip: string | null | undefined): string {
  const value = String(ip ?? "").trim() || "khong-ro";
  return createHash("sha256").update(`vam-mentoring-issue:${value}`).digest("hex").slice(0, 16);
}

/**
 * Form công khai xin link tải một bản thu. Không trả gì khác ngoài link. Trần theo IP băm + trần chung
 * đếm trên sổ link (lib/mentoring-issue-audio.ts), không đếm tệp trong kho.
 */
export async function xinLinkTaiAmThanh(ip: string | null, nowMs = Date.now()): Promise<LinkTaiAmThanh | null> {
  return capLinkTaiAmThanh(bamIp(ip), nowMs);
}

/**
 * Gửi một báo cáo từ form công khai. `vai` cũng do trình duyệt gửi lên — chỉ kiểm hình dạng, không phải
 * ranh giới quyền (ai cũng mở được cả hai trang).
 * Ô bẫy có chữ → trả "thành công" mà không ghi gì (bot không biết mình bị chặn).
 */
export async function guiMentoringIssue(
  vai: MentoringIssueRole,
  input: Record<string, unknown>,
  ip: string | null,
  nowMs = Date.now()
): Promise<KetQuaGuiIssue> {
  const fail = (message: string, errors: Record<string, string> = {}): KetQuaGuiIssue => ({ ok: false, message, errors });
  if (String(input?.website ?? "").trim()) return { ok: true };
  const kiem = kiemIssueMoi(vai, input ?? {});
  if (!kiem.ok) return fail("Một vài mục chưa đúng — xem chữ đỏ dưới từng mục.", kiem.errors);
  const client = getSupabaseServiceRoleClient();
  if (!client) return fail(LOI_MAY_CHU);
  const v = kiem.value;
  const ipBam = bamIp(ip);
  try {
    const tu = new Date(nowMs - MOT_GIO).toISOString();
    const rieng = await client.from(BANG).select("id", { count: "exact", head: true }).eq("ip_bam", ipBam).gte("gui_luc", tu);
    if (rieng.error) return fail(LOI_MAY_CHU);
    // Câu báo trung tính: IP dùng chung (Wi-Fi trường, mạng di động) nên người nhận có thể chưa gửi lần nào.
    if ((rieng.count ?? 0) >= TAN_SUAT.baoCaoMoiIp) return fail(LOI_NHIEU_LUOT);
    const chung = await client.from(BANG).select("id", { count: "exact", head: true }).gte("gui_luc", tu);
    if (chung.error) return fail(LOI_MAY_CHU);
    if ((chung.count ?? 0) >= TAN_SUAT.baoCaoToanBo) return fail(LOI_NHIEU_LUOT);

    for (const [path, field] of [
      [v.noiDungKhacAmThanh, "noiDungKhac"],
      [v.deXuatAmThanh, "deXuat"]
    ] as const) {
      if (path && !(await kiemLoaiAmThanh(path))) {
        return fail("Bản thu âm không đọc được — bạn xoá rồi thu lại nhé.", { [field]: "Bản thu âm không đọc được — bạn xoá rồi thu lại nhé." });
      }
    }

    const seasonId = await currentSeasonId(client);
    const { error } = await client.from(BANG).insert({
      season_id: seasonId,
      vai_nguoi_bao: v.vai,
      ten_nguoi_bao: v.tenNguoiBao,
      ten_doi_phuong: v.tenDoiPhuong,
      van_de: v.vanDe,
      noi_dung_khac: v.noiDungKhac,
      noi_dung_khac_am_thanh: v.noiDungKhacAmThanh,
      de_xuat: v.deXuat,
      de_xuat_am_thanh: v.deXuatAmThanh,
      ip_bam: ipBam,
      gui_luc: new Date(nowMs).toISOString()
    });
    if (error) return fail(LOI_MAY_CHU);
    return { ok: true };
  } catch {
    return fail(LOI_MAY_CHU);
  }
}

// ---------------------------------------------------------------------------
// Phía nội bộ
// ---------------------------------------------------------------------------

type NguoiXuLy = { client: ServiceClient; id: string };

async function nguoiXuLy(): Promise<NguoiXuLy | null> {
  const admin = await getCurrentAdminUser();
  if (!admin?.id || admin.status !== "active" || !canHandleMentoringIssues(admin.role)) return null;
  const client = getSupabaseServiceRoleClient();
  if (!client) return null;
  return { client, id: String(admin.id) };
}

export async function coQuyenXemIssue(): Promise<boolean> {
  return (await nguoiXuLy()) !== null;
}

export type IssueDong = {
  id: string;
  vai: MentoringIssueRole;
  tenNguoiBao: string;
  tenDoiPhuong: string;
  vanDe: string[];
  guiLuc: string;
  trangThai: TrangThaiIssue;
};

const COT_DONG = "id,vai_nguoi_bao,ten_nguoi_bao,ten_doi_phuong,van_de,gui_luc,trang_thai";
/** Trần đọc một danh sách — một mùa có vài trăm cặp; quá trần thì báo, không cắt lặng lẽ. */
export const DS_ISSUE_TRAN = 2000;

function toDong(r: Row): IssueDong {
  return {
    id: String(r.id),
    vai: r.vai_nguoi_bao === "mentee" ? "mentee" : "mentor",
    tenNguoiBao: String(r.ten_nguoi_bao ?? ""),
    tenDoiPhuong: String(r.ten_doi_phuong ?? ""),
    vanDe: Array.isArray(r.van_de) ? (r.van_de as unknown[]).map(String) : [],
    guiLuc: String(r.gui_luc ?? ""),
    trangThai: laTrangThaiIssue(r.trang_thai) ? r.trang_thai : "moi"
  };
}

export type KetQuaDoc<T> = { ok: true; value: T } | { ok: false; error: string };

/** Danh sách một chiều (vai người báo), mới nhất trước. Không đủ quyền → lỗi, không trả dòng nào. */
export async function dsIssue(vai: MentoringIssueRole): Promise<KetQuaDoc<{ rows: IssueDong[]; catBot: boolean }>> {
  const nguoi = await nguoiXuLy();
  if (!nguoi || !laVaiIssue(vai)) return { ok: false, error: "Bạn không có quyền xem trang này." };
  const { data, error } = await nguoi.client
    .from(BANG)
    .select(COT_DONG)
    .eq("vai_nguoi_bao", vai)
    .order("gui_luc", { ascending: false })
    .limit(DS_ISSUE_TRAN + 1);
  if (error) return { ok: false, error: "Không đọc được danh sách báo cáo." };
  const rows = ((data ?? []) as Row[]).map(toDong);
  return { ok: true, value: { rows: newestFirst(rows.slice(0, DS_ISSUE_TRAN), (r) => r.guiLuc), catBot: rows.length > DS_ISSUE_TRAN } };
}

/**
 * Nguồn thứ hai của "Công việc của tôi": báo cáo còn nợ việc (Mới / Đang xử lý), cho MỌI người xử lý —
 * không giao riêng ai. Chỉ đọc. Không đủ quyền → rỗng (trang My Work không hiện thẻ).
 */
export async function issueConViec(): Promise<KetQuaDoc<IssueDong[]>> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return { ok: true, value: [] };
  const { data, error } = await nguoi.client
    .from(BANG)
    .select(COT_DONG)
    .in("trang_thai", [...TRANG_THAI_CON_VIEC])
    .order("gui_luc", { ascending: false })
    .limit(DS_ISSUE_TRAN);
  if (error) return { ok: false, error: "Không đọc được báo cáo Mentoring issue." };
  return { ok: true, value: ((data ?? []) as Row[]).map(toDong) };
}

export type IssueChiTiet = IssueDong & {
  tenMentor: string;
  tenMentee: string;
  noiDungKhac: string | null;
  noiDungKhacNghe: string;
  coBanThuNoiDungKhac: boolean;
  deXuat: string | null;
  deXuatNghe: string;
  coBanThuDeXuat: boolean;
  ghiChuNoiBo: string | null;
  nguoiXuLyTen: string | null;
  xuLyLuc: string | null;
  doKhop: KetQuaDoKhop;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function doKhopMuaHienTai(client: ServiceClient, seasonId: string | null, tenMentor: string, tenMentee: string): Promise<KetQuaDoKhop> {
  const rong: KetQuaDoKhop = { mentorPersonId: null, menteePersonId: null, matchId: null };
  try {
    const season = seasonId ?? (await currentSeasonId(client));
    if (!season) return rong;
    const matches = await readAllPages<Row>("matches", "id,mentor_person_id,mentee_person_id", (columns) =>
      client.from("matches").select(columns).eq("season_id", season).eq("status", "active")
    );
    if (matches.error) return rong;
    const capGhep: CapGhep[] = matches.data
      .filter((m) => m.mentor_person_id && m.mentee_person_id)
      .map((m) => ({ id: String(m.id), mentorPersonId: String(m.mentor_person_id), menteePersonId: String(m.mentee_person_id) }));
    const ids = capGhep.flatMap((c) => [c.mentorPersonId, c.menteePersonId]);
    const people = await readAllPagesIn<Row>(client, "people", "id", ids, "id,full_name");
    if (people.error) return rong;
    const tenNguoi = new Map(people.data.map((p) => [String(p.id), String(p.full_name ?? "")]));
    return doKhopTen({ tenMentor, tenMentee, capGhep, tenNguoi });
  } catch {
    return rong;
  }
}

/** Chi tiết + link nghe bản thu (ký ngắn hạn, chỉ cấp sau cổng quyền) + dò khớp hồ sơ / cặp ghép. */
export async function chiTietIssue(id: string): Promise<KetQuaDoc<IssueChiTiet | null>> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return { ok: false, error: "Bạn không có quyền xem trang này." };
  if (!UUID.test(String(id ?? ""))) return { ok: true, value: null };
  const { data, error } = await nguoi.client
    .from(BANG)
    .select(`${COT_DONG},season_id,noi_dung_khac,noi_dung_khac_am_thanh,de_xuat,de_xuat_am_thanh,ghi_chu_noi_bo,nguoi_xu_ly,xu_ly_luc`)
    .eq("id", id)
    .maybeSingle();
  if (error) return { ok: false, error: "Không đọc được báo cáo." };
  if (!data) return { ok: true, value: null };
  const r = data as Row;
  const dong = toDong(r);
  const ten = tenTheoVai({ vai_nguoi_bao: dong.vai, ten_nguoi_bao: dong.tenNguoiBao, ten_doi_phuong: dong.tenDoiPhuong });
  const amKhac = (r.noi_dung_khac_am_thanh as string | null) ?? null;
  const amDeXuat = (r.de_xuat_am_thanh as string | null) ?? null;
  const [ngheKhac, ngheDeXuat] = await linkNgheAmThanh([amKhac, amDeXuat]);
  let nguoiXuLyTen: string | null = null;
  if (r.nguoi_xu_ly) {
    const { data: a } = await nguoi.client.from("admin_users").select("full_name,email").eq("id", String(r.nguoi_xu_ly)).maybeSingle();
    const admin = (a ?? null) as Row | null;
    nguoiXuLyTen = admin ? String(admin.full_name ?? "").trim() || String(admin.email ?? "") : null;
  }
  return {
    ok: true,
    value: {
      ...dong,
      tenMentor: ten.mentor,
      tenMentee: ten.mentee,
      noiDungKhac: (r.noi_dung_khac as string | null) ?? null,
      noiDungKhacNghe: ngheKhac,
      coBanThuNoiDungKhac: Boolean(amKhac),
      deXuat: (r.de_xuat as string | null) ?? null,
      deXuatNghe: ngheDeXuat,
      coBanThuDeXuat: Boolean(amDeXuat),
      ghiChuNoiBo: (r.ghi_chu_noi_bo as string | null) ?? null,
      nguoiXuLyTen,
      xuLyLuc: (r.xu_ly_luc as string | null) ?? null,
      doKhop: await doKhopMuaHienTai(nguoi.client, (r.season_id as string | null) ?? null, ten.mentor, ten.mentee)
    }
  };
}

export type KetQuaCapNhat = { ok: true } | { ok: false; error: string };

/**
 * Đường ghi HẸP: chỉ trạng thái + ghi chú nội bộ (+ người xử lý, lúc xử lý tự suy ra). Không chạm tên,
 * vấn đề, nội dung người điền gửi. Ghi sổ thao tác quản trị; sổ ghi hỏng không làm hỏng lần cập nhật.
 */
export async function capNhatIssue(input: { id: unknown; trangThai: unknown; ghiChu: unknown }, nowMs = Date.now()): Promise<KetQuaCapNhat> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return { ok: false, error: "Bạn không có quyền làm việc này." };
  const id = String(input.id ?? "");
  if (!UUID.test(id)) return { ok: false, error: "Không tìm thấy báo cáo này." };
  if (!laTrangThaiIssue(input.trangThai)) return { ok: false, error: "Trạng thái không hợp lệ." };
  const ghiChu = kiemGhiChu(input.ghiChu);
  if (ghiChu === undefined) return { ok: false, error: "Ghi chú nội bộ quá dài." };
  const { data, error } = await nguoi.client.from(BANG).select("id,trang_thai,ghi_chu_noi_bo,nguoi_xu_ly,xu_ly_luc").eq("id", id).maybeSingle();
  if (error) return { ok: false, error: LOI_MAY_CHU };
  if (!data) return { ok: false, error: "Không tìm thấy báo cáo này." };
  const truoc = data as Row;
  const now = new Date(nowMs).toISOString();
  const trangThai = input.trangThai;
  const patch: Row = { trang_thai: trangThai, ghi_chu_noi_bo: ghiChu, cap_nhat_luc: now };
  if (trangThai === "moi") {
    patch.nguoi_xu_ly = null;
    patch.xu_ly_luc = null;
  } else {
    if (truoc.trang_thai !== trangThai || !truoc.nguoi_xu_ly) patch.nguoi_xu_ly = nguoi.id;
    patch.xu_ly_luc = trangThai === "da_xu_ly" ? (truoc.trang_thai === "da_xu_ly" ? truoc.xu_ly_luc ?? now : now) : null;
  }
  const { error: e2 } = await nguoi.client.from(BANG).update(patch).eq("id", id);
  if (e2) return { ok: false, error: LOI_MAY_CHU };
  // supabase-js không ném lỗi mà trả `error`: phải đọc nó, không thì sổ hỏng (VD ràng buộc loại thao tác
  // chưa có mentoring_issue_update) là im lặng mãi. Sổ hỏng vẫn không làm hỏng lần cập nhật đã thành công.
  const { error: loiSo } = await nguoi.client.from("admin_audit_log").insert({
    actor_admin_user_id: nguoi.id,
    action_type: "mentoring_issue_update",
    target_admin_user_id: null,
    before_data: { id, trang_thai: truoc.trang_thai, ghi_chu_noi_bo: truoc.ghi_chu_noi_bo ?? null },
    after_data: { id, trang_thai: trangThai, ghi_chu_noi_bo: ghiChu }
  });
  if (loiSo) console.error("[mentoring-issue] không ghi được admin_audit_log", { id, error: loiSo.message ?? String(loiSo) });
  return { ok: true };
}
