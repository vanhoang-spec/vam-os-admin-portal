import "server-only";

/**
 * Drop Case (VAM00066) — đọc / ghi. Mọi đường ghi tự kiểm quyền (canHandleDropCase + quyền vận hành đúng mùa
 * của cặp) và kiểm lại đầu vào. Không hàm nào chạm vào matches: case không đổi trạng thái cặp, Drop hay Rematch.
 */
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { sendDropCaseAssigned } from "@/lib/email";
import { canHandleDropCase } from "@/lib/permissions";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";
import { getPublicOrigin } from "@/lib/public-url";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import {
  BEN_DROP_NHAN,
  GHI_CHU_CASE_TOI_DA,
  TRANG_THAI_CASE_NHAN,
  kiemHan,
  kiemKetQua,
  ketQuaNhan,
  laBenDrop,
  laTrangThaiCaseMo,
  tomTatCase,
  type BenDrop,
  type DropCase,
  type GhiChuCase,
  type TomTatCase
} from "@/lib/drop-case-core";

type Row = Record<string, any>;
type Client = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;
export type KetQua = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOI = "Không lưu được. Vui lòng thử lại.";
const KHONG_QUYEN = "Bạn không có quyền xử lý Drop Case của cặp này.";
const COT = "id,match_id,season_id,ben_drop,trang_thai,phu_trach,han,viec,ket_qua,ket_qua_khac,tao_luc,dong_luc,cap_nhat_luc";
const KHUC = 100;
/** Vai trò nhận được case: đúng những vai trò xử lý được nó. */
const VAI_PHU_TRACH = ["super_admin", "admin", "core_team", "support_team"];

const loi = (message: string): KetQua => ({ ok: false, message });
const ghiLoi = (cho: string, error: unknown) => console.error(`[drop-case] ${cho}`, (error as { message?: string })?.message ?? error);

async function nguoiXuLy(): Promise<{ client: Client; id: string } | null> {
  const admin = await getCurrentAdminUser();
  if (!admin?.id || admin.status !== "active" || !canHandleDropCase(admin.role)) return null;
  const client = getSupabaseServiceRoleClient();
  return client ? { client, id: String(admin.id) } : null;
}

async function vanHanhDuocMua(seasonId: unknown): Promise<boolean> {
  return canOperateSeason(await getAdminScopeContext(), seasonId ? String(seasonId) : null);
}

function toCase(r: Row, ten: ReadonlyMap<string, string>): DropCase {
  return {
    id: String(r.id),
    matchId: String(r.match_id),
    seasonId: r.season_id ?? null,
    benDrop: r.ben_drop,
    trangThai: r.trang_thai,
    phuTrach: r.phu_trach ?? null,
    phuTrachTen: r.phu_trach ? ten.get(String(r.phu_trach)) ?? "Tài khoản không còn" : null,
    han: r.han ?? null,
    viec: r.viec,
    ketQua: r.ket_qua ?? null,
    ketQuaKhac: r.ket_qua_khac ?? null,
    taoLuc: String(r.tao_luc),
    dongLuc: r.dong_luc ?? null,
    capNhatLuc: String(r.cap_nhat_luc)
  };
}

async function docTheoId(client: Client, bang: string, cot: string, theo: string, ids: string[], them?: (q: any) => any): Promise<Row[]> {
  const rows: Row[] = [];
  const unique = Array.from(new Set(ids.filter(Boolean)));
  for (let i = 0; i < unique.length; i += KHUC) {
    const q = client.from(bang).select(cot).in(theo, unique.slice(i, i + KHUC));
    const { data, error } = await (them ? them(q) : q);
    if (error) throw error;
    rows.push(...((data ?? []) as Row[]));
  }
  return rows;
}

async function tenAdmin(client: Client, ids: string[]): Promise<Map<string, string>> {
  const rows = await docTheoId(client, "admin_users", "id,full_name", "id", ids);
  return new Map(rows.map((r) => [String(r.id), String(r.full_name ?? "").trim() || "Chưa có tên"]));
}

export type NguoiPhuTrach = { id: string; ten: string };

/** Tài khoản đang active nhận được case. Không đủ quyền → rỗng. */
export async function dsNguoiPhuTrach(): Promise<NguoiPhuTrach[]> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return [];
  const { data, error } = await nguoi.client.from("admin_users").select("id,full_name").eq("status", "active").in("role", VAI_PHU_TRACH).order("full_name");
  if (error) {
    ghiLoi("dsNguoiPhuTrach", error);
    return [];
  }
  return ((data ?? []) as Row[]).map((r) => ({ id: String(r.id), ten: String(r.full_name ?? "").trim() || "Chưa có tên" }));
}

export type KetQuaDocCase = { cases: Map<string, TomTatCase>; notes: GhiChuCase[]; error: string | null };

/**
 * Case của các cặp (gọi với cặp người xem ĐÃ được đọc theo phạm vi mùa) kèm tóm tắt CRM. Ghi chú riêng tư của
 * từng người không bao giờ đi vào đây, kể cả của chính người xem: đây là bảng chung của cả nhóm.
 */
export async function docCaseTheoCap(matchIds: string[]): Promise<KetQuaDocCase> {
  const trong: KetQuaDocCase = { cases: new Map(), notes: [], error: null };
  const nguoi = await nguoiXuLy();
  if (!nguoi || !matchIds.length) return trong;
  try {
    const rows = await docTheoId(nguoi.client, "drop_cases", COT, "match_id", matchIds);
    const [ten, notes] = await Promise.all([
      tenAdmin(nguoi.client, rows.map((r) => String(r.phu_trach ?? ""))),
      docTheoId(
        nguoi.client,
        "crm_notes",
        "id,match_id,note_type,channel,content,next_action_text,next_action_due_date,created_at",
        "match_id",
        rows.map((r) => String(r.match_id)),
        (q) => q.in("visibility", ["team", "ops_only"]).order("created_at", { ascending: false })
      )
    ]);
    return {
      cases: new Map(rows.map((r) => [String(r.match_id), tomTatCase(toCase(r, ten), notes as GhiChuCase[])])),
      notes: notes as GhiChuCase[],
      error: null
    };
  } catch (error) {
    ghiLoi("docCaseTheoCap", error);
    return { ...trong, error: "Không đọc được Drop Case." };
  }
}

export type ViecDropCase = DropCase & { mentor: string; mentee: string };

/** Case giao cho CHÍNH người xem — nguồn thứ ba của "Công việc của tôi". */
export async function viecDropCaseCuaToi(): Promise<{ rows: ViecDropCase[]; error: string | null }> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return { rows: [], error: null };
  try {
    const { data, error } = await nguoi.client.from("drop_cases").select(COT).eq("phu_trach", nguoi.id).order("tao_luc", { ascending: false }).limit(500);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    const cap = await tenCap(nguoi.client, rows.map((r) => String(r.match_id)));
    return {
      rows: rows.map((r) => ({
        ...toCase(r, new Map()),
        phuTrachTen: null,
        mentor: cap.get(String(r.match_id))?.mentor ?? "Mentor chưa rõ",
        mentee: cap.get(String(r.match_id))?.mentee ?? "Mentee chưa rõ"
      })),
      error: null
    };
  } catch (error) {
    ghiLoi("viecDropCaseCuaToi", error);
    return { rows: [], error: "Không đọc được công việc Drop Case." };
  }
}

async function tenCap(client: Client, matchIds: string[]): Promise<Map<string, { mentor: string; mentee: string }>> {
  const matches = await docTheoId(client, "matches", "id,mentor_person_id,mentee_person_id", "id", matchIds);
  const people = await docTheoId(client, "people", "id,full_name", "id", matches.flatMap((m) => [String(m.mentor_person_id ?? ""), String(m.mentee_person_id ?? "")]));
  const ten = new Map(people.map((p) => [String(p.id), String(p.full_name ?? "").trim()]));
  return new Map(
    matches.map((m) => [
      String(m.id),
      { mentor: ten.get(String(m.mentor_person_id)) || "Mentor chưa rõ", mentee: ten.get(String(m.mentee_person_id)) || "Mentee chưa rõ" }
    ])
  );
}

/** Người nhận case phải đang active và thuộc vai trò xử lý được. Rỗng = chưa giao. */
async function kiemPhuTrach(client: Client, v: unknown): Promise<{ id: string; email: string; ten: string } | null | undefined> {
  const id = String(v ?? "").trim();
  if (!id) return null;
  if (!UUID.test(id)) return undefined;
  const { data, error } = await client.from("admin_users").select("id,email,full_name,status,role").eq("id", id).maybeSingle();
  const r = data as Row | null;
  if (error || !r || r.status !== "active" || !canHandleDropCase(r.role)) return undefined;
  return { id, email: String(r.email ?? "").trim(), ten: String(r.full_name ?? "").trim() };
}

async function ghiSo(client: Client, actor: string, truoc: Row | null, sau: Row) {
  const { error } = await client.from("admin_audit_log").insert({
    actor_admin_user_id: actor,
    action_type: "drop_case_update",
    target_admin_user_id: null,
    before_data: truoc,
    after_data: sau
  });
  if (error) ghiLoi("không ghi được admin_audit_log", error);
}

/** Một dòng CRM cho mỗi người drop, để hồ sơ của người đó có lịch sử. Trả false khi ghi hỏng. */
async function ghiCrm(client: Client, match: Row, ben: BenDrop, actor: string, noteType: string, content: string): Promise<boolean> {
  const nguoi = [ben !== "mentee" ? match.mentor_person_id : null, ben !== "mentor" ? match.mentee_person_id : null].filter(Boolean);
  const { data: season } = match.season_id
    ? await client.from("seasons").select("program_id").eq("id", match.season_id).maybeSingle()
    : { data: null };
  const { error } = await client.from("crm_notes").insert(
    nguoi.map((person_id) => ({
      person_id,
      match_id: match.id,
      program_id: (season as Row | null)?.program_id ?? null,
      season_id: match.season_id ?? null,
      note_type: noteType,
      visibility: "team",
      priority: "normal",
      content,
      created_by: actor
    }))
  );
  if (error) ghiLoi("không ghi được crm_notes", error);
  return !error;
}

const CRM_HONG = " Ghi chú CRM chưa lưu được — thêm tay trong hồ sơ giúp nhé.";

/** Thư báo người phụ trách. Thư hỏng không làm hỏng việc đã lưu, nhưng phải nói ra. */
async function baoNguoiPhuTrach(client: Client, caseId: string, matchId: string, nhan: { email: string; ten: string }, han: string | null): Promise<string> {
  const hong = " Chưa gửi được thư báo cho người phụ trách.";
  if (!nhan.email) return hong;
  try {
    const cap = (await tenCap(client, [matchId])).get(matchId);
    const sent = await sendDropCaseAssigned({
      toEmail: nhan.email,
      recipientName: nhan.ten,
      caseId,
      matchId,
      mentorName: cap?.mentor ?? "",
      menteeName: cap?.mentee ?? "",
      han,
      requestOrigin: await getPublicOrigin()
    });
    return sent.ok ? " Đã gửi thư báo cho người phụ trách." : hong;
  } catch (error) {
    ghiLoi("gửi thư giao case", error);
    return hong;
  }
}

export async function taoDropCase(input: { matchId: unknown; benDrop: unknown; lyDo: unknown; phuTrach: unknown; han: unknown }): Promise<KetQua> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return loi(KHONG_QUYEN);
  const matchId = String(input.matchId ?? "");
  if (!UUID.test(matchId)) return loi("Không tìm thấy cặp này.");
  if (!laBenDrop(input.benDrop)) return loi("Chọn người Drop.");
  const lyDo = String(input.lyDo ?? "").trim();
  if (!lyDo || lyDo.length > GHI_CHU_CASE_TOI_DA) return loi("Ghi lý do Drop (tối đa 4000 ký tự).");
  const han = kiemHan(input.han);
  if (han === undefined) return loi("Hạn xử lý không hợp lệ.");

  const { client, id } = nguoi;
  const { data, error } = await client.from("matches").select("id,season_id,status,mentor_person_id,mentee_person_id").eq("id", matchId).maybeSingle();
  if (error) return loi(LOI);
  const match = data as Row | null;
  if (!match) return loi("Không tìm thấy cặp này.");
  if (!(await vanHanhDuocMua(match.season_id))) return loi(KHONG_QUYEN);
  if (match.status !== "dropped") return loi("Chỉ tạo Drop Case cho cặp đã dừng.");
  const phuTrach = await kiemPhuTrach(client, input.phuTrach);
  if (phuTrach === undefined) return loi("Người phụ trách không hợp lệ.");

  const { data: moi, error: loiTao } = await client
    .from("drop_cases")
    .insert({ match_id: matchId, season_id: match.season_id ?? null, ben_drop: input.benDrop, phu_trach: phuTrach?.id ?? null, han, tao_boi: id })
    .select(COT)
    .single();
  if (loiTao || !moi) {
    if ((loiTao as { code?: string } | null)?.code === "23505") return loi("Cặp này đã có Drop Case. Tải lại trang để xem.");
    ghiLoi("taoDropCase", loiTao);
    return loi(LOI);
  }
  const row = moi as Row;
  const crm = await ghiCrm(client, match, input.benDrop, id, "observation", `[Drop Case] ${BEN_DROP_NHAN[input.benDrop]} drop. Lý do: ${lyDo}`);
  await ghiSo(client, id, null, row);
  const thu = phuTrach ? await baoNguoiPhuTrach(client, String(row.id), matchId, phuTrach, han) : "";
  return { ok: true, message: `Đã tạo Drop Case.${crm ? "" : CRM_HONG}${thu}` };
}

/** Đọc case để sửa, sau khi kiểm quyền mùa. */
async function caseDeSua(caseId: unknown): Promise<{ client: Client; actor: string; row: Row } | { error: string }> {
  const nguoi = await nguoiXuLy();
  if (!nguoi) return { error: KHONG_QUYEN };
  const id = String(caseId ?? "");
  if (!UUID.test(id)) return { error: "Không tìm thấy Drop Case." };
  const { data, error } = await nguoi.client.from("drop_cases").select(COT).eq("id", id).maybeSingle();
  if (error) return { error: LOI };
  if (!data) return { error: "Không tìm thấy Drop Case." };
  if (!(await vanHanhDuocMua((data as Row).season_id))) return { error: KHONG_QUYEN };
  return { client: nguoi.client, actor: nguoi.id, row: data as Row };
}

/** Ghi có điều kiện: trạng thái phải còn đúng như lúc đọc, để hai người bấm cùng lúc không đè nhau. */
async function ghiCase(client: Client, truoc: Row, patch: Row): Promise<Row | null | "doi"> {
  const { data, error } = await client
    .from("drop_cases")
    .update({ ...patch, cap_nhat_luc: new Date().toISOString() })
    .eq("id", truoc.id)
    .eq("cap_nhat_luc", truoc.cap_nhat_luc)
    .select(COT)
    .maybeSingle();
  if (error) {
    ghiLoi("ghiCase", error);
    return null;
  }
  return (data as Row | null) ?? "doi";
}
const DA_DOI = "Case vừa được người khác cập nhật. Tải lại trang rồi thử lại.";

/** Trạng thái (mở), người phụ trách, hạn, người drop. Lưu một case đã đóng = mở lại nó. */
export async function capNhatDropCase(input: { caseId: unknown; trangThai: unknown; benDrop: unknown; phuTrach: unknown; han: unknown }): Promise<KetQua> {
  const d = await caseDeSua(input.caseId);
  if ("error" in d) return loi(d.error);
  if (!laTrangThaiCaseMo(input.trangThai)) return loi("Trạng thái không hợp lệ.");
  if (!laBenDrop(input.benDrop)) return loi("Chọn người Drop.");
  const han = kiemHan(input.han);
  if (han === undefined) return loi("Hạn xử lý không hợp lệ.");
  const { client, actor, row } = d;
  const giaoMoi = String(input.phuTrach ?? "").trim() !== String(row.phu_trach ?? "");
  // Giữ nguyên người cũ thì không kiểm lại: tài khoản họ vừa bị khoá không được chặn việc đổi trạng thái.
  const phuTrach = giaoMoi ? await kiemPhuTrach(client, input.phuTrach) : null;
  if (phuTrach === undefined) return loi("Người phụ trách không hợp lệ.");
  const moLai = row.trang_thai === "da_dong";
  const sau = await ghiCase(client, row, {
    trang_thai: input.trangThai,
    ben_drop: input.benDrop,
    han,
    ...(giaoMoi ? { phu_trach: phuTrach?.id ?? null } : {}),
    // Người mới, hoặc case mở lại: việc bắt đầu lại từ Cần làm. Ngoài ra đổi trạng thái case không đụng tới việc.
    ...(giaoMoi || moLai ? { viec: "can_lam" } : {}),
    ...(moLai ? { ket_qua: null, ket_qua_khac: null, dong_luc: null, dong_boi: null } : {})
  });
  if (sau === "doi") return loi(DA_DOI);
  if (!sau) return loi(LOI);
  await ghiSo(client, actor, row, sau);
  const thu = phuTrach ? await baoNguoiPhuTrach(client, String(row.id), String(row.match_id), phuTrach, han) : "";
  return { ok: true, message: `${moLai ? "Đã mở lại case" : "Đã lưu"}: ${TRANG_THAI_CASE_NHAN[input.trangThai]}.${thu}` };
}

/** Đóng case: bắt buộc có kết quả; công việc của người phụ trách chuyển Hoàn tất trong cùng lệnh ghi. */
export async function dongDropCase(input: { caseId: unknown; ketQua: unknown; ketQuaKhac: unknown }): Promise<KetQua> {
  const kiem = kiemKetQua(input.ketQua, input.ketQuaKhac);
  const d = await caseDeSua(input.caseId);
  if ("error" in d) return loi(d.error);
  if (!kiem.ok) return loi(kiem.error);
  const { client, actor, row } = d;
  if (row.trang_thai === "da_dong") return loi("Case này đã đóng.");
  const sau = await ghiCase(client, row, {
    trang_thai: "da_dong",
    viec: "hoan_tat",
    ket_qua: kiem.ketQua,
    ket_qua_khac: kiem.khac,
    dong_luc: new Date().toISOString(),
    dong_boi: actor
  });
  if (sau === "doi") return loi(DA_DOI);
  if (!sau) return loi(LOI);
  const { data: match } = await client.from("matches").select("id,season_id,mentor_person_id,mentee_person_id").eq("id", row.match_id).maybeSingle();
  const crm = match
    ? await ghiCrm(client, match as Row, row.ben_drop as BenDrop, actor, "resolution", `[Drop Case] Đã đóng. Kết quả: ${ketQuaNhan(kiem.ketQua, kiem.khac)}`)
    : false;
  await ghiSo(client, actor, row, sau);
  return { ok: true, message: `Đã đóng case.${crm ? "" : CRM_HONG}` };
}

/** Người phụ trách tự chuyển việc của mình Cần làm ↔ Đang làm. Hoàn tất chỉ đến từ đóng case. */
export async function doiViecDropCase(input: { caseId: unknown; viec: unknown }): Promise<KetQua> {
  if (input.viec !== "can_lam" && input.viec !== "dang_lam") return loi("Trạng thái công việc không hợp lệ.");
  const d = await caseDeSua(input.caseId);
  if ("error" in d) return loi(d.error);
  if (d.row.phu_trach !== d.actor) return loi("Chỉ người phụ trách đổi được trạng thái công việc của mình.");
  if (d.row.trang_thai === "da_dong") return loi("Case này đã đóng.");
  const sau = await ghiCase(d.client, d.row, { viec: input.viec });
  if (sau === "doi") return loi(DA_DOI);
  if (!sau) return loi(LOI);
  await ghiSo(d.client, d.actor, d.row, sau);
  return { ok: true, message: "Đã lưu." };
}
