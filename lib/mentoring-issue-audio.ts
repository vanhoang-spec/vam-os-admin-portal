import "server-only";

/**
 * Mentoring issue — chỗ DUY NHẤT trong mã chạm kho âm thanh riêng 'mentoring-issue-audio'.
 *
 * Vì sao trình duyệt tải THẲNG lên kho: Vercel cắt thân request ở 4,5 MB (serverActions.bodySizeLimit
 * 10mb trong next.config.mjs không cứu được), và một bản thu 3 phút trên iOS Safari có thể vượt 2–3 MB.
 * Máy chủ chỉ cấp link tải lên ký sẵn cho một đường dẫn do CHÍNH NÓ đặt (<băm IP>/<uuid>), rồi trước khi
 * ghi báo cáo thì đọc tối đa BYTE_DAU byte đầu để quyết loại tệp. Byte âm thanh không bao giờ được giải
 * mã, không đi qua bộ tối ưu ảnh, không được trả ra dưới content-type nào từ máy chủ VAM: nghe lại là
 * link ký ngắn hạn của chính kho (xếp loại trong __tests__/image-optimizer-attack-surface.test.ts mục 3g).
 */
import { randomUUID } from "node:crypto";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { KHO_AM_THANH, laDuongDanAmThanh, loaiAmThanhTuByteDau, type LoaiAmThanh } from "@/lib/mentoring-issue-core";

export type LinkTaiAmThanh = { path: string; signedUrl: string };

/** Số byte đầu đọc để nhận loại tệp — đủ cho mọi chữ ký trong loaiAmThanhTuByteDau. */
const BYTE_DAU = 64;
/** Link nghe lại: đủ để nghe hết một bản 3 phút, ngắn để link lọt ra ngoài cũng sớm hết hạn. */
const NGHE_LAI_GIAY = 15 * 60;

/** Số bản thu đã tải lên từ thư mục này (một IP băm) trong `trongMs` gần nhất. Lỗi đọc → null. */
export async function demTaiLenGanDay(thuMuc: string, trongMs: number, nowMs: number): Promise<number | null> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return null;
  const { data, error } = await client.storage.from(KHO_AM_THANH).list(thuMuc, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  if (error || !data) return null;
  const tu = nowMs - trongMs;
  return data.filter((item) => {
    const at = Date.parse(String(item.created_at ?? ""));
    return Number.isNaN(at) || at >= tu;
  }).length;
}

/** Một link tải lên (Supabase đặt hiệu lực 2 giờ) cho một đường dẫn mới trong thư mục của IP băm. */
export async function capLinkTaiAmThanh(thuMuc: string): Promise<LinkTaiAmThanh | null> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return null;
  const path = `${thuMuc}/${randomUUID()}`;
  if (!laDuongDanAmThanh(path)) return null;
  const { data, error } = await client.storage.from(KHO_AM_THANH).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) return null;
  return { path, signedUrl: data.signedUrl };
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
