"use client";

/** Khung Drop Case trên trang chi tiết cặp (VAM00066). React 18: useFormState của react-dom. */
import Link from "next/link";
import { useState } from "react";
import { useFormState } from "react-dom";
import {
  capNhatDropCaseAction,
  dongDropCaseAction,
  ghiLienHeDropCaseAction,
  taoDropCaseAction,
  type TrangThaiFormCase
} from "@/app/actions/drop-case";
import { SubmitButton } from "@/components/submit-button";
import {
  BEN_DROP,
  BEN_DROP_NHAN,
  GHI_CHU_CASE_TOI_DA,
  KET_QUA_CASE,
  KET_QUA_KHAC,
  KET_QUA_KHAC_TOI_DA,
  TRANG_THAI_CASE_MO,
  TRANG_THAI_CASE_NHAN,
  VIEC_CASE_NHAN,
  ketQuaNhan,
  type GhiChuCase,
  type TomTatCase
} from "@/lib/drop-case-core";
import { formatDate, formatDateTime } from "@/lib/utils";

const o = "mt-1 block w-full rounded-md border border-vam-line bg-white px-3 py-2 text-sm text-vam-ink";
const nhan = "text-xs font-medium text-slate-600";

export type NguoiChon = { id: string; ten: string };

function KetQuaForm({ state }: { state: TrangThaiFormCase }) {
  return state ? (
    <p role="status" className={`text-sm ${state.ok ? "text-emerald-700" : "text-red-700"}`}>
      {state.message}
    </p>
  ) : null;
}

function OChung({ nguoi, benDrop, phuTrach, phuTrachTen, han }: { nguoi: NguoiChon[]; benDrop?: string; phuTrach?: string | null; phuTrachTen?: string | null; han?: string | null }) {
  // Người đang phụ trách mà tài khoản đã khoá vẫn phải có trong ô chọn, không thì bấm Lưu là lặng lẽ gỡ họ.
  const thieu = phuTrach && !nguoi.some((n) => n.id === phuTrach);
  return (
    <>
      <label className={nhan}>
        Người Drop
        <select name="ben_drop" required defaultValue={benDrop ?? ""} className={o}>
          <option value="" disabled>Chọn…</option>
          {BEN_DROP.map((b) => (
            <option key={b} value={b}>{BEN_DROP_NHAN[b]}</option>
          ))}
        </select>
      </label>
      <label className={nhan}>
        Người phụ trách
        <select name="phu_trach" defaultValue={phuTrach ?? ""} className={o}>
          <option value="">Chưa giao</option>
          {thieu ? <option value={phuTrach}>{phuTrachTen}</option> : null}
          {nguoi.map((n) => (
            <option key={n.id} value={n.id}>{n.ten}</option>
          ))}
        </select>
      </label>
      <label className={nhan}>
        Hạn xử lý (không bắt buộc)
        <input type="date" name="han" defaultValue={han ?? ""} className={o} />
      </label>
    </>
  );
}

type Gui = (f: FormData) => void;

function TaoCase({ matchId, nguoi, action }: { matchId: string; nguoi: NguoiChon[]; action: Gui }) {
  return (
    <form action={action} className="grid gap-3" aria-label="Tạo Drop Case">
      <input type="hidden" name="match_id" value={matchId} />
      <p className="text-sm text-slate-600">Cặp này đã dừng và chưa có Drop Case. Mỗi cặp chỉ có một case.</p>
      <div className="grid gap-3 md:grid-cols-3">
        <OChung nguoi={nguoi} />
      </div>
      <label className={nhan}>
        Lý do Drop (lưu vào CRM)
        <textarea name="ly_do" required rows={3} maxLength={GHI_CHU_CASE_TOI_DA} className={o} />
      </label>
      <SubmitButton pendingText="Đang tạo…" className="w-fit">Tạo Drop Case</SubmitButton>
    </form>
  );
}

function SuaCase({ c, nguoi }: { c: TomTatCase; nguoi: NguoiChon[] }) {
  const [state, action] = useFormState<TrangThaiFormCase, FormData>(capNhatDropCaseAction, null);
  const daDong = c.trangThai === "da_dong";
  return (
    <form action={action} className="grid gap-3" aria-label="Cập nhật Drop Case" key={c.capNhatLuc}>
      <input type="hidden" name="case_id" value={c.id} />
      <div className="grid gap-3 md:grid-cols-4">
        <label className={nhan}>
          Trạng thái xử lý
          <select name="trang_thai" defaultValue={daDong ? "dang_xu_ly" : c.trangThai} className={o}>
            {TRANG_THAI_CASE_MO.map((t) => (
              <option key={t} value={t}>{TRANG_THAI_CASE_NHAN[t]}</option>
            ))}
          </select>
        </label>
        <OChung nguoi={nguoi} benDrop={c.benDrop} phuTrach={c.phuTrach} phuTrachTen={c.phuTrachTen} han={c.han} />
      </div>
      <SubmitButton variant={daDong ? "outline" : "primary"} pendingText="Đang lưu…" className="w-fit">{daDong ? "Mở lại case" : "Lưu"}</SubmitButton>
      <KetQuaForm state={state} />
    </form>
  );
}

function DongCase({ caseId, action }: { caseId: string; action: Gui }) {
  const [ketQua, setKetQua] = useState("");
  return (
    <form action={action} className="grid gap-3 border-t border-vam-line pt-4" aria-label="Đóng Drop Case">
      <input type="hidden" name="case_id" value={caseId} />
      <h3 className="text-sm font-semibold text-vam-ink">Đóng case</h3>
      <label className={nhan}>
        Kết quả xử lý cuối cùng
        <select name="ket_qua" required value={ketQua} onChange={(e) => setKetQua(e.target.value)} className={o}>
          <option value="" disabled>Chọn lý do…</option>
          {KET_QUA_CASE.map((k) => (
            <option key={k.ma} value={k.ma}>{k.nhan}</option>
          ))}
        </select>
      </label>
      {ketQua === KET_QUA_KHAC ? (
        <label className={nhan}>
          Ghi rõ lý do khác
          <textarea name="ket_qua_khac" required rows={2} maxLength={KET_QUA_KHAC_TOI_DA} className={o} />
        </label>
      ) : null}
      <p className="text-xs text-slate-500">Đóng case thì công việc của người phụ trách chuyển sang Hoàn tất.</p>
      <SubmitButton variant="secondary" pendingText="Đang đóng…" className="w-fit">Đóng case</SubmitButton>
    </form>
  );
}

function GhiLienHe({ matchId, seasonId, nguoiLienHe, adminId }: { matchId: string; seasonId: string | null; nguoiLienHe: NguoiChon[]; adminId: string }) {
  const [state, action] = useFormState<TrangThaiFormCase, FormData>(ghiLienHeDropCaseAction, null);
  return (
    <form action={action} className="grid gap-3 border-t border-vam-line pt-4" aria-label="Ghi lần liên hệ">
      <input type="hidden" name="match_id" value={matchId} />
      <input type="hidden" name="season_id" value={seasonId ?? ""} />
      <input type="hidden" name="owner_admin_user_id" value={adminId} />
      <input type="hidden" name="visibility" value="team" />
      <h3 className="text-sm font-semibold text-vam-ink">Ghi lần liên hệ (lưu vào CRM)</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <label className={nhan}>
          Liên hệ với
          <select name="person_id" className={o}>
            {nguoiLienHe.map((n) => (
              <option key={n.id} value={n.id}>{n.ten}</option>
            ))}
          </select>
        </label>
        <label className={nhan}>
          Loại
          <select name="note_type" defaultValue="contact_outbound" className={o}>
            <option value="contact_outbound">Liên hệ đi</option>
            <option value="contact_inbound">Liên hệ đến</option>
          </select>
        </label>
        <label className={nhan}>
          Kênh
          <select name="channel" defaultValue="zalo" className={o}>
            <option value="zalo">Zalo</option>
            <option value="phone">Điện thoại</option>
            <option value="email">Email</option>
            <option value="in_person">Gặp trực tiếp</option>
            <option value="video_call">Video call</option>
            <option value="other">Khác</option>
          </select>
        </label>
      </div>
      <label className={nhan}>
        Kết quả liên hệ
        <textarea name="content" required rows={2} maxLength={GHI_CHU_CASE_TOI_DA} className={o} />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={nhan}>
          Next action
          <input name="next_action_text" maxLength={500} className={o} />
        </label>
        <label className={nhan}>
          Hạn next action
          <input type="date" name="next_action_due_date" className={o} />
        </label>
      </div>
      <SubmitButton variant="outline" pendingText="Đang lưu…" className="w-fit">Ghi vào CRM</SubmitButton>
      <KetQuaForm state={state} />
    </form>
  );
}

export function DropCasePanel(props: {
  matchId: string;
  seasonId: string | null;
  daDung: boolean;
  dropCase: TomTatCase | null;
  notes: GhiChuCase[];
  nguoi: NguoiChon[];
  nguoiLienHe: NguoiChon[];
  adminId: string;
  duocSua: boolean;
}) {
  // Hai lệnh này làm chính form của chúng biến mất (tạo xong, đóng xong). Giữ kết quả ở đây thì câu "chưa gửi
  // được thư" hay "chưa lưu được CRM" không mất theo form.
  const [taoState, taoAction] = useFormState<TrangThaiFormCase, FormData>(taoDropCaseAction, null);
  const [dongState, dongAction] = useFormState<TrangThaiFormCase, FormData>(dongDropCaseAction, null);
  const c = props.dropCase;
  if (!c) {
    if (!props.daDung) return null;
    return props.duocSua ? (
      <div className="grid gap-3">
        <TaoCase matchId={props.matchId} nguoi={props.nguoi} action={taoAction} />
        <KetQuaForm state={taoState} />
      </div>
    ) : <p className="text-sm text-slate-500">Cặp này chưa có Drop Case.</p>;
  }
  return (
    <div className="grid gap-4">
      <KetQuaForm state={dongState ?? taoState} />
      <p className="text-sm text-vam-ink">
        <b>{TRANG_THAI_CASE_NHAN[c.trangThai]}</b> · {BEN_DROP_NHAN[c.benDrop]} drop · Phụ trách: {c.phuTrachTen ?? "chưa giao"}
        {c.phuTrach ? ` (công việc: ${VIEC_CASE_NHAN[c.viec]})` : ""}
        {c.han ? ` · Hạn: ${formatDate(c.han)}` : ""}
        {c.ketQua ? (
          <span className="mt-1 block">
            Kết quả: <b>{ketQuaNhan(c.ketQua, c.ketQuaKhac)}</b> · đóng {formatDateTime(c.dongLuc)}
          </span>
        ) : null}
      </p>
      {props.duocSua ? <SuaCase c={c} nguoi={props.nguoi} /> : null}
      {props.duocSua && c.trangThai !== "da_dong" ? <DongCase caseId={c.id} action={dongAction} /> : null}
      {props.duocSua && props.nguoiLienHe.length ? (
        <GhiLienHe matchId={props.matchId} seasonId={props.seasonId} nguoiLienHe={props.nguoiLienHe} adminId={props.adminId} />
      ) : null}
      <div className="border-t border-vam-line pt-4">
        <h3 className="mb-2 text-sm font-semibold text-vam-ink">Lịch sử CRM của cặp ({props.notes.length})</h3>
        <ul className="divide-y divide-vam-line text-sm">
          {props.notes.map((n) => (
            <li key={n.id} className="py-2">
              <div className="text-xs text-slate-500">{formatDateTime(n.created_at)}{n.channel ? ` · ${n.channel}` : ""}</div>
              <div className="whitespace-pre-wrap break-words">{n.content}</div>
              {n.next_action_text || n.next_action_due_date ? (
                <div className="text-xs text-amber-800">
                  Next action: {n.next_action_text ?? "—"}{n.next_action_due_date ? ` (hạn ${formatDate(n.next_action_due_date)})` : ""}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">
          Hồ sơ CRM:{" "}
          {props.nguoiLienHe.map((n, i) => (
            <span key={n.id}>
              {i ? " · " : ""}
              <Link href={`/people/${n.id}`} className="font-medium text-vam-green">{n.ten}</Link>
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
