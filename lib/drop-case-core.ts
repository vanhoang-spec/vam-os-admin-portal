/**
 * Drop Case (VAM00066) — phần THUẦN: nhãn, danh sách kết quả, ghép case với ghi chú CRM, lọc, việc quá hạn.
 *
 * Case nằm ở bảng drop_cases (một cặp một case); lịch sử liên hệ nằm ở crm_notes theo match_id. Trạng thái
 * case và trạng thái công việc là hai cột riêng; chỗ duy nhất chúng chạm nhau là đóng case → việc hoàn tất.
 */
import { MENTORING_ISSUE_OPTIONS, NOI_DUNG_KHAC, isMentoringIssueCode } from "@/lib/mentoring-issue-options";

export type TrangThaiCase = "chua_lien_he" | "dang_xu_ly" | "da_dong";
export type ViecCase = "can_lam" | "dang_lam" | "hoan_tat";
export type BenDrop = "mentor" | "mentee" | "ca_hai";

export const TRANG_THAI_CASE_NHAN: Record<TrangThaiCase, string> = {
  chua_lien_he: "Chưa liên hệ",
  dang_xu_ly: "Đang xử lý",
  da_dong: "Đã đóng"
};
export const TRANG_THAI_CASE = Object.keys(TRANG_THAI_CASE_NHAN) as TrangThaiCase[];
/** Trạng thái đổi bằng nút "Lưu". Đóng case đi đường riêng vì bắt buộc có kết quả. */
export const TRANG_THAI_CASE_MO: readonly TrangThaiCase[] = ["chua_lien_he", "dang_xu_ly"];

export const VIEC_CASE_NHAN: Record<ViecCase, string> = {
  can_lam: "Cần làm",
  dang_lam: "Đang làm",
  hoan_tat: "Hoàn tất"
};

export const BEN_DROP_NHAN: Record<BenDrop, string> = { mentor: "Mentor", mentee: "Mentee", ca_hai: "Cả hai" };
export const BEN_DROP = Object.keys(BEN_DROP_NHAN) as BenDrop[];

/** Kết quả xử lý cuối = đúng nhóm lý do của form Báo ban tổ chức (chủ chốt 02/01/2027), "Lý do khác" đứng cuối. */
export const KET_QUA_KHAC = NOI_DUNG_KHAC;
export const KET_QUA_CASE: readonly { ma: string; nhan: string }[] = MENTORING_ISSUE_OPTIONS.map((o) => ({
  ma: o.ma,
  nhan: o.ma === KET_QUA_KHAC ? "Lý do khác" : o.tomTat
}));
export const KET_QUA_KHAC_TOI_DA = 1000;
export const GHI_CHU_CASE_TOI_DA = 4000;

export function laTrangThaiCaseMo(v: unknown): v is TrangThaiCase {
  return (TRANG_THAI_CASE_MO as readonly unknown[]).includes(v);
}
export function laBenDrop(v: unknown): v is BenDrop {
  return (BEN_DROP as readonly unknown[]).includes(v);
}

export function ketQuaNhan(ma: string | null, khac: string | null): string {
  if (!ma) return "";
  if (ma === KET_QUA_KHAC) return `Lý do khác: ${khac ?? ""}`.trim();
  return KET_QUA_CASE.find((k) => k.ma === ma)?.nhan ?? ma;
}

/** Kiểm kết quả đóng case. Chữ của "Lý do khác" chỉ giữ khi chọn đúng mục đó. */
export function kiemKetQua(ma: unknown, khac: unknown): { ok: true; ketQua: string; khac: string | null } | { ok: false; error: string } {
  if (!isMentoringIssueCode(ma)) return { ok: false, error: "Chọn kết quả xử lý cuối cùng trước khi đóng case." };
  if (ma !== KET_QUA_KHAC) return { ok: true, ketQua: String(ma), khac: null };
  const chu = String(khac ?? "").trim();
  if (!chu) return { ok: false, error: "Chọn “Lý do khác” thì cần ghi rõ lý do." };
  if (chu.length > KET_QUA_KHAC_TOI_DA) return { ok: false, error: `Lý do khác tối đa ${KET_QUA_KHAC_TOI_DA} ký tự.` };
  return { ok: true, ketQua: KET_QUA_KHAC, khac: chu };
}

/** Ô ngày: rỗng → null; không phải một ngày có thật → undefined. */
export function kiemHan(v: unknown): string | null | undefined {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (s.length !== 10) return undefined;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : undefined;
}

export type DropCase = {
  id: string;
  matchId: string;
  seasonId: string | null;
  benDrop: BenDrop;
  trangThai: TrangThaiCase;
  phuTrach: string | null;
  phuTrachTen: string | null;
  han: string | null;
  viec: ViecCase;
  ketQua: string | null;
  ketQuaKhac: string | null;
  taoLuc: string;
  dongLuc: string | null;
  capNhatLuc: string;
};

export type GhiChuCase = {
  id: string;
  match_id: string | null;
  note_type: string;
  channel: string | null;
  content: string;
  next_action_text: string | null;
  next_action_due_date: string | null;
  created_at: string;
};

const LOAI_LIEN_HE = new Set(["contact_outbound", "contact_inbound", "re_engagement"]);

export type TomTatCase = DropCase & {
  lienHeGanNhat: { noiDung: string; luc: string } | null;
  nextAction: { noiDung: string; han: string | null } | null;
  /** Mới nhất giữa lần sửa case và ghi chú CRM mới nhất của cặp. */
  capNhat: string;
};

/** Ghép case với ghi chú CRM của đúng cặp đó. Không đòi ghi chú đã xếp sẵn. */
export function tomTatCase(c: DropCase, notes: readonly GhiChuCase[]): TomTatCase {
  const cua = notes
    .filter((n) => n.match_id === c.matchId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const lienHe = cua.find((n) => LOAI_LIEN_HE.has(n.note_type));
  const next = cua.find((n) => n.next_action_text || n.next_action_due_date);
  return {
    ...c,
    lienHeGanNhat: lienHe ? { noiDung: lienHe.content, luc: lienHe.created_at } : null,
    nextAction: next ? { noiDung: next.next_action_text ?? "", han: next.next_action_due_date } : null,
    capNhat: cua[0] && Date.parse(cua[0].created_at) > Date.parse(c.capNhatLuc) ? cua[0].created_at : c.capNhatLuc
  };
}

/** Bộ lọc ở danh sách cặp đã dừng. "chua_tao" = cặp chưa có case. Giá trị lạ trên URL thì bỏ qua. */
export const LOC_CHUA_TAO = "chua_tao";
export const LOC_CHUA_GIAO = "chua_giao";

export function locTheoCase<T extends { id: string }>(
  rows: readonly T[],
  cases: ReadonlyMap<string, DropCase>,
  loc: { trangThai: string; phuTrach: string }
): T[] {
  return rows.filter((row) => {
    const c = cases.get(row.id);
    if (loc.trangThai === LOC_CHUA_TAO && c) return false;
    if ((TRANG_THAI_CASE as string[]).includes(loc.trangThai) && c?.trangThai !== loc.trangThai) return false;
    if (loc.phuTrach === LOC_CHUA_GIAO) return Boolean(c) && !c?.phuTrach;
    return !loc.phuTrach || c?.phuTrach === loc.phuTrach;
  });
}

/** Quá hạn khi ngày hạn (giờ Việt Nam) đã qua và việc chưa hoàn tất. `homNay` dạng YYYY-MM-DD. */
export function viecQuaHan(c: Pick<DropCase, "han" | "viec">, homNay: string): boolean {
  return Boolean(c.han) && c.viec !== "hoan_tat" && String(c.han) < homNay;
}

/** Việc còn nợ trước (quá hạn, rồi hạn gần nhất, không hạn cuối); việc hoàn tất sau, mới đóng trước. */
export function xepViecCase<T extends DropCase>(rows: readonly T[], homNay: string): T[] {
  return [...rows].sort((a, b) => {
    const aXong = a.viec === "hoan_tat";
    if (aXong !== (b.viec === "hoan_tat")) return aXong ? 1 : -1;
    if (aXong) return String(b.dongLuc ?? "").localeCompare(String(a.dongLuc ?? ""));
    const qa = viecQuaHan(a, homNay);
    if (qa !== viecQuaHan(b, homNay)) return qa ? -1 : 1;
    return (a.han ?? "9999").localeCompare(b.han ?? "9999") || a.taoLuc.localeCompare(b.taoLuc);
  });
}
