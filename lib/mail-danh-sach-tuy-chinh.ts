/**
 * lib/mail-danh-sach-tuy-chinh.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Một cửa dựng danh sách người nhận của "Danh sách tùy chỉnh" (VAM00026/27 + VAM00057 đợt 2) cho cả
 * ba bước: xem trước, kiểm tra trước khi gửi, và gửi. Ba bước gọi đúng hàm này với đúng các ô form, nên
 * ra đúng một danh sách — kể cả kết quả đối chiếu với Database và các ô lấy từ file Excel.
 *
 * Chỉ đọc.
 */
import "server-only";

import type { RecipientPartition } from "@/lib/bulk-mail-core";
import { readCustomListSpec } from "@/lib/bulk-mail-custom-core";
import {
  EXTERNAL_RECIPIENTS_FIELD,
  appendExternalRecipients,
  parseExternalRecipientText,
  type ExternalParse
} from "@/lib/bulk-mail-external-core";
import { anhXaTepDaBat, buildCustomRecipientUniverse, readPeopleForMatching } from "@/lib/bulk-mail";
import { doiChieuNguoiNgoai, type KetQuaDoiChieu } from "@/lib/mail-anh-xa-core";

type FormLike = { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] };

export type DanhSachTuyChinh = {
  label: string;
  partition: RecipientPartition;
  external: Extract<ExternalParse, { ok: true }>;
  overlap: number;
  added: number;
  /** Migration nới `merge_values` đã áp: ô từ file và dữ liệu hồ sơ khớp được dùng. */
  anhXa: boolean;
  /** Danh sách có dùng ô từ file / cần đối chiếu mà migration chưa áp. */
  anhXaBiTat: boolean;
};

export async function dungDanhSachTuyChinh(
  form: FormLike,
  seasonId: string
): Promise<{ ok: true; value: DanhSachTuyChinh } | { ok: false; message: string }> {
  const parsed = readCustomListSpec(form);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const external = parseExternalRecipientText(form.get(EXTERNAL_RECIPIENTS_FIELD));
  if (!external.ok) return { ok: false, message: external.message };

  const universe = await buildCustomRecipientUniverse({ seasonId, spec: parsed.spec });
  if (universe.error) return { ok: false, message: universe.error };

  let doiChieu: Map<string, KetQuaDoiChieu> | undefined;
  let anhXa = false;
  if (external.entries.length) {
    const people = await readPeopleForMatching();
    if (people.error) return { ok: false, message: people.error };
    doiChieu = doiChieuNguoiNgoai(external.entries, people.rows);
    anhXa = await anhXaTepDaBat();
  }
  const merged = appendExternalRecipients(universe.partition, external.entries, { doiChieu, anhXa });
  const dungDuLieuThem =
    external.entries.some((entry) => entry.fields && Object.keys(entry.fields).length) ||
    Array.from(doiChieu?.values() ?? []).some((row) => row.trangThai === "khop");
  return {
    ok: true,
    value: {
      label: universe.label,
      partition: merged.partition,
      external,
      overlap: merged.overlap,
      added: merged.added,
      anhXa,
      anhXaBiTat: !anhXa && dungDuLieuThem
    }
  };
}

export const ANH_XA_CHUA_BAT =
  "Chưa bật được ánh xạ cột Excel / dữ liệu hồ sơ (migration VAM00057 đợt 2 chưa áp): thư gửi người ngoài VAM như trước — chỉ email và họ tên trong file.";
