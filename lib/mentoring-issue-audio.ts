import "server-only";

/**
 * Mentoring issue — chỗ DUY NHẤT trong mã chạm kho âm thanh riêng 'mentoring-issue-audio' và sổ link
 * tải lên 'mentoring_issue_audio_links'.
 *
 * Vì sao trình duyệt tải THẲNG lên kho: Vercel cắt thân request ở 4,5 MB (serverActions.bodySizeLimit
 * 10mb trong next.config.mjs không cứu được), và một bản thu 3 phút trên iOS Safari có thể vượt 2–3 MB.
 * Máy chủ chỉ cấp link tải lên ký sẵn cho một đường dẫn do CHÍNH NÓ đặt (<băm IP>/<uuid>), rồi trước khi
 * ghi báo cáo thì đọc tối đa BYTE_DAU byte đầu để quyết loại tệp. Byte âm thanh không bao giờ được giải
 * mã, không đi qua bộ tối ưu ảnh, không được trả ra dưới content-type nào từ máy chủ VAM: nghe lại là
 * link ký ngắn hạn của chính kho (xếp loại trong __tests__/image-optimizer-attack-surface.test.ts mục 3g).
 *
 * Giới hạn số link đếm trên SỔ LINK, không đếm tệp trong kho: cấp link không tạo tệp nào, nên đếm tệp thì
 * người lạ xin N link liền tay vẫn thấy 0 và nhận đủ N link (mỗi link sống 2 giờ, mỗi tệp tới 5 MB).
 */
import { randomUUID } from "node:crypto";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { KHO_AM_THANH, TAN_SUAT, laDuongDanAmThanh, loaiAmThanhTuByteDau, type LoaiAmThanh } from "@/lib/mentoring-issue-core";

export type LinkTaiAmThanh = { path: string; signedUrl: string };
type ServiceClient = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

export const BANG_LINK = "mentoring_issue_audio_links";
const MOT_GIO = 3600 * 1000;
/**
 * Bản thu chỉ được tải lên đúng lúc bấm Gửi, ngay trước lệnh ghi báo cáo; link tải lên sống 2 giờ. Tệp
 * cấp link quá 3 giờ mà không báo cáo nào trỏ tới là mồ côi thật (lần gửi đó hỏng hoặc bị bỏ dở).
 */
const MO_COI_SAU_MS = 3 * MOT_GIO;
/** Mỗi lần cấp link chỉ dọn tối đa ngần này dòng: việc phụ, không được làm chậm người đang gửi. */
const DON_MOI_LAN = 25;
const COT_AM_THANH = ["noi_dung_khac_am_thanh", "de_xuat_am_thanh"] as const;

/** Số byte đầu đọc để nhận loại tệp — đủ cho mọi chữ ký trong loaiAmThanhTuByteDau. */
const BYTE_DAU = 64;
/** Link nghe lại: đủ để nghe hết một bản 3 phút, ngắn để link lọt ra ngoài cũng sớm hết hạn. */
const NGHE_LAI_GIAY = 15 * 60;
const IP_BAM = /^[0-9a-f]{16}$/;

/** Số link đã cấp trong một giờ qua: cho IP băm này và cho mọi người. Lỗi đọc → null (fail-closed). */
async function demLinkGanDay(client: ServiceClient, ipBam: string, nowMs: number): Promise<{ rieng: number; chung: number } | null> {
  const tu = new Date(nowMs - MOT_GIO).toISOString();
  const rieng = await client.from(BANG_LINK).select("id", { count: "exact", head: true }).eq("ip_bam", ipBam).gte("cap_luc", tu);
  if (rieng.error || typeof rieng.count !== "number") return null;
  const chung = await client.from(BANG_LINK).select("id", { count: "exact", head: true }).gte("cap_luc", tu);
  if (chung.error || typeof chung.count !== "number") return null;
  return { rieng: rieng.count, chung: chung.count };
}

/**
 * Một link tải lên (Supabase đặt hiệu lực 2 giờ) cho một đường dẫn mới trong thư mục của IP băm.
 * Fail-closed: quá trần, không đếm được, hay không GHI được dòng vào sổ link → không cấp. Dòng sổ ghi
 * TRƯỚC khi ký link, nên không có link nào tồn tại mà sổ không đếm.
 */
export async function capLinkTaiAmThanh(ipBam: string, nowMs = Date.now()): Promise<LinkTaiAmThanh | null> {
  if (!IP_BAM.test(ipBam)) return null;
  const client = getSupabaseServiceRoleClient();
  if (!client) return null;
  try {
    const dem = await demLinkGanDay(client, ipBam, nowMs);
    if (!dem || dem.rieng >= TAN_SUAT.linkThuAmMoiIp || dem.chung >= TAN_SUAT.linkThuAmToanBo) return null;
    const path = `${ipBam}/${randomUUID()}`;
    if (!laDuongDanAmThanh(path)) return null;
    const ghi = await client.from(BANG_LINK).insert({ ip_bam: ipBam, path, cap_luc: new Date(nowMs).toISOString() });
    if (ghi.error) return null;
    const { data, error } = await client.storage.from(KHO_AM_THANH).createSignedUploadUrl(path);
    if (error || !data?.signedUrl) return null;
    await donBanThuMoCoi(client, nowMs);
    return { path, signedUrl: data.signedUrl };
  } catch {
    return null;
  }
}

/**
 * Dọn bản thu mồ côi, nhân lúc cấp link (không cần lịch chạy riêng). Best-effort: mọi lỗi bị nuốt ở đây
 * và KHÔNG BAO GIỜ làm hỏng việc cấp link. Không chắc một tệp có báo cáo trỏ tới hay không (đọc lỗi) thì
 * không xoá gì và không đánh dấu — lần sau xét lại. Dòng sổ chỉ được đánh dấu da_don_luc, không xoá.
 */
async function donBanThuMoCoi(client: ServiceClient, nowMs: number): Promise<void> {
  try {
    const { data, error } = await client
      .from(BANG_LINK)
      .select("id,path")
      .lt("cap_luc", new Date(nowMs - MO_COI_SAU_MS).toISOString())
      .is("da_don_luc", null)
      .order("cap_luc", { ascending: true })
      .limit(DON_MOI_LAN);
    if (error || !data?.length) return;
    const rows = data as { id: string; path: string }[];
    const paths = rows.map((r) => r.path).filter((p) => laDuongDanAmThanh(p));
    const coBaoCao = new Set<string>();
    if (paths.length) {
      for (const cot of COT_AM_THANH) {
        const doc = await client.from("mentoring_issue_reports").select(cot).in(cot, paths);
        if (doc.error) return;
        for (const r of (doc.data ?? []) as Record<string, unknown>[]) coBaoCao.add(String(r[cot] ?? ""));
      }
      const xoa = paths.filter((p) => !coBaoCao.has(p));
      if (xoa.length) {
        const { error: loiXoa } = await client.storage.from(KHO_AM_THANH).remove(xoa);
        if (loiXoa) return;
      }
    }
    await client.from(BANG_LINK).update({ da_don_luc: new Date(nowMs).toISOString() }).in("id", rows.map((r) => r.id));
  } catch {
    /* dọn hỏng thì để lần cấp link sau thử lại; link vừa cấp vẫn trả về bình thường */
  }
}

/**
 * Đọc byte đầu của một bản thu đã tải lên và quyết loại. Tệp không có / không đọc được / sai loại →
 * null. Tệp sai loại bị xoá khỏi kho luôn (không để rác nằm lại).
 */
export async function kiemLoaiAmThanh(path: string): Promise<LoaiAmThanh | null> {
  if (!laDuongDanAmThanh(path)) return null;
  const client = getSupabaseServiceRoleClient();
  if (!client) return null;
  const { data, error } = await client.storage.from(KHO_AM_THANH).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return null;
  let bytes: Uint8Array;
  try {
    const res = await fetch(data.signedUrl, { headers: { range: `bytes=0-${BYTE_DAU - 1}` }, cache: "no-store" });
    if (!res.ok) return null;
    bytes = new Uint8Array(await res.arrayBuffer()).subarray(0, BYTE_DAU);
  } catch {
    return null;
  }
  const loai = loaiAmThanhTuByteDau(bytes);
  if (!loai) await client.storage.from(KHO_AM_THANH).remove([path]);
  return loai;
}

/** Link nghe lại ngắn hạn. Gọi SAU cổng quyền. Đường dẫn sai dạng → chuỗi rỗng ở vị trí đó. */
export async function linkNgheAmThanh(paths: readonly (string | null)[]): Promise<string[]> {
  const hopLe = paths.filter((p): p is string => laDuongDanAmThanh(p));
  if (!hopLe.length) return paths.map(() => "");
  const client = getSupabaseServiceRoleClient();
  if (!client) return paths.map(() => "");
  const { data, error } = await client.storage.from(KHO_AM_THANH).createSignedUrls(hopLe, NGHE_LAI_GIAY);
  if (error || !data) return paths.map(() => "");
  const map = new Map(data.map((d) => [d.path ?? "", d.signedUrl ?? ""]));
  return paths.map((p) => (p ? map.get(p) ?? "" : ""));
}
