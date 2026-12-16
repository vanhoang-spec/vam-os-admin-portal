"use client";

/**
 * Form công khai "Báo ban tổ chức — Mentoring issue". MỘT thành phần cho cả hai chiều; `vai` là vai của
 * người điền (mentor báo về mentee, hoặc mentee báo về mentor). Chữ của từng vai và danh sách vấn đề
 * nằm ở lib/mentoring-issue-options.ts.
 *
 * Trang công khai: không hiện bất kỳ dữ liệu nào của hệ thống (không gợi ý tên, không đếm, không mã).
 * Mọi kiểm tra ở đây chỉ để báo sớm — máy chủ kiểm lại tất cả (lib/mentoring-issue-core.ts).
 */
import { useRef, useState } from "react";
import { guiMentoringIssueAction } from "@/app/actions/mentoring-issue";
import { AudioRecorder, taiAmThanhLen } from "@/components/mentoring-issue/audio-recorder";
import { CHU_TOI_DA, TEN_TOI_DA } from "@/lib/mentoring-issue-core";
import { MENTORING_ISSUE_FORM_TEXT, MENTORING_ISSUE_OPTIONS, NOI_DUNG_KHAC, type MentoringIssueRole } from "@/lib/mentoring-issue-options";

type Loi = Record<string, string>;

/**
 * Chữ trong ô nhập PHẢI là 16 px trở lên trên điện thoại: iPhone Safari tự phóng to cả trang mỗi khi chạm
 * vào một ô nhập có chữ dưới 16 px, và người điền (mentor/mentee bấm link từ tin nhắn) phải tự thu nhỏ lại
 * mới thấy đủ form. Từ màn hình sm trở lên giữ 14 px cho gọn.
 */
const O_NHAP = "mt-1 w-full rounded-md border border-vam-line bg-white px-3 py-2 text-base sm:text-sm focus:border-vam-green focus:outline-none";

export function MentoringIssueForm({ vai }: { vai: MentoringIssueRole }) {
  const text = MENTORING_ISSUE_FORM_TEXT[vai];
  const [tenNguoiBao, setTenNguoiBao] = useState("");
  const [tenDoiPhuong, setTenDoiPhuong] = useState("");
  const [vanDe, setVanDe] = useState<string[]>([]);
  const [noiDungKhac, setNoiDungKhac] = useState("");
  const [amKhac, setAmKhac] = useState<Blob | null>(null);
  const [deXuat, setDeXuat] = useState("");
  const [amDeXuat, setAmDeXuat] = useState<Blob | null>(null);
  const [website, setWebsite] = useState("");
  const [loi, setLoi] = useState<Loi>({});
  const [thongBao, setThongBao] = useState("");
  const [dangGui, setDangGui] = useState(false);
  const [daGui, setDaGui] = useState(false);
  // Đường dẫn trong kho của bản thu ĐÃ tải lên thành công, gắn với chính đối tượng Blob đó. Gửi lại sau
  // một lần máy chủ từ chối thì dùng lại đường dẫn, không xin link + tải lên lần nữa (mỗi lần tải là một
  // link bị đếm vào trần và một tệp mồ côi). Thu lại tạo Blob mới, xoá bản thu bỏ Blob — đường dẫn cũ
  // tự không còn được dùng.
  const daTaiRef = useRef(new WeakMap<Blob, string>());

  const coKhac = vanDe.includes(NOI_DUNG_KHAC);

  async function duongDanBanThu(blob: Blob): Promise<string> {
    const cu = daTaiRef.current.get(blob);
    if (cu) return cu;
    const path = await taiAmThanhLen(blob);
    daTaiRef.current.set(blob, path);
    return path;
  }

  function doiVanDe(ma: string, chon: boolean) {
    setVanDe((cu) => (chon ? [...cu.filter((m) => m !== ma), ma] : cu.filter((m) => m !== ma)));
  }

  function kiemSom(): Loi {
    const out: Loi = {};
    if (tenNguoiBao.trim().length < 2) out.tenNguoiBao = "Vui lòng nhập họ tên của bạn.";
    if (tenDoiPhuong.trim().length < 2) out.tenDoiPhuong = vai === "mentor" ? "Vui lòng nhập họ tên mentee." : "Vui lòng nhập họ tên mentor.";
    if (vanDe.length === 0) out.vanDe = "Vui lòng chọn ít nhất một vấn đề.";
    if (coKhac && !noiDungKhac.trim() && !amKhac) out.noiDungKhac = "Bạn đã chọn “Nội dung khác”: vui lòng gõ nội dung hoặc thu âm.";
    return out;
  }

  async function gui(event: React.FormEvent) {
    event.preventDefault();
    if (dangGui) return;
    const som = kiemSom();
    setLoi(som);
    if (Object.keys(som).length) {
      setThongBao("Một vài mục chưa đúng — xem chữ đỏ dưới từng mục.");
      return;
    }
    setDangGui(true);
    setThongBao("");
    try {
      const noiDungKhacAmThanh = coKhac && amKhac ? await duongDanBanThu(amKhac) : null;
      const deXuatAmThanh = amDeXuat ? await duongDanBanThu(amDeXuat) : null;
      const kq = await guiMentoringIssueAction(vai, {
        tenNguoiBao,
        tenDoiPhuong,
        vanDe,
        noiDungKhac: coKhac ? noiDungKhac : "",
        noiDungKhacAmThanh,
        deXuat,
        deXuatAmThanh,
        website
      });
      if (kq.ok) {
        setDaGui(true);
        return;
      }
      // Máy chủ báo lỗi ở ô có bản thu (tệp không đọc được — máy chủ đã xoá nó): bỏ đường dẫn đã nhớ.
      if (kq.errors.noiDungKhac && amKhac) daTaiRef.current.delete(amKhac);
      if (kq.errors.deXuat && amDeXuat) daTaiRef.current.delete(amDeXuat);
      setLoi(kq.errors);
      setThongBao(kq.message);
    } catch (error) {
      setThongBao(error instanceof Error && error.message ? error.message : "Chưa gửi được — bạn thử lại nhé.");
    } finally {
      setDangGui(false);
    }
  }

  if (daGui) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-vam-ink" role="status">
        <h2 className="text-base font-bold">Cảm ơn bạn đã báo cho ban tổ chức.</h2>
        <p className="mt-2">Ban tổ chức đã nhận thông tin và sẽ liên hệ khi cần. Bạn có thể đóng trang này.</p>
      </div>
    );
  }

  const loiO = (key: string) =>
    loi[key] ? (
      <p className="mt-1 text-xs font-medium text-red-700" id={`mi-${key}-loi`}>
        {loi[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={gui} noValidate className="space-y-5 text-sm text-vam-ink" aria-label={text.title}>
      <div>
        <label htmlFor="mi-ten-nguoi-bao" className="font-semibold">
          {text.reporterLabel} <span className="text-red-600">*</span>
        </label>
        <input id="mi-ten-nguoi-bao" name="tenNguoiBao" autoComplete="name" maxLength={TEN_TOI_DA} value={tenNguoiBao} onChange={(e) => setTenNguoiBao(e.target.value)} className={O_NHAP} />
        {loiO("tenNguoiBao")}
      </div>

      <div>
        <label htmlFor="mi-ten-doi-phuong" className="font-semibold">
          {text.counterpartLabel} <span className="text-red-600">*</span>
        </label>
        <input id="mi-ten-doi-phuong" name="tenDoiPhuong" autoComplete="off" maxLength={TEN_TOI_DA} value={tenDoiPhuong} onChange={(e) => setTenDoiPhuong(e.target.value)} className={O_NHAP} />
        {loiO("tenDoiPhuong")}
      </div>

      <fieldset>
        <legend className="font-semibold">
          Vấn đề <span className="text-red-600">*</span> <span className="font-normal text-slate-500">(chọn một hoặc nhiều)</span>
        </legend>
        <div className="mt-2 space-y-2">
          {MENTORING_ISSUE_OPTIONS.map((option, index) => (
            <label key={option.ma} className="flex items-start gap-2">
              <input type="checkbox" name="vanDe" value={option.ma} checked={vanDe.includes(option.ma)} onChange={(e) => doiVanDe(option.ma, e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {index + 1}. {option[vai]}
              </span>
            </label>
          ))}
        </div>
        {loiO("vanDe")}
      </fieldset>

      {coKhac ? (
        <div className="rounded-md border border-vam-line bg-slate-50 p-3" data-testid="mi-noi-dung-khac">
          <label htmlFor="mi-noi-dung-khac" className="font-semibold">
            Nội dung khác <span className="text-red-600">*</span> <span className="font-normal text-slate-500">(gõ chữ hoặc thu âm)</span>
          </label>
          <textarea id="mi-noi-dung-khac" name="noiDungKhac" rows={4} maxLength={CHU_TOI_DA} value={noiDungKhac} onChange={(e) => setNoiDungKhac(e.target.value)} className={O_NHAP} />
          <AudioRecorder id="mi-am-khac" value={amKhac} onChange={setAmKhac} disabled={dangGui} />
          {loiO("noiDungKhac")}
        </div>
      ) : null}

      <div>
        <label htmlFor="mi-de-xuat" className="font-semibold">
          {text.suggestionLabel} <span className="font-normal text-slate-500">(không bắt buộc — gõ chữ hoặc thu âm)</span>
        </label>
        <textarea id="mi-de-xuat" name="deXuat" rows={3} maxLength={CHU_TOI_DA} value={deXuat} onChange={(e) => setDeXuat(e.target.value)} className={O_NHAP} />
        <AudioRecorder id="mi-am-de-xuat" value={amDeXuat} onChange={setAmDeXuat} disabled={dangGui} />
        {loiO("deXuat")}
      </div>

      {/* Ô bẫy: người thật không thấy; bot điền vào thì máy chủ trả "đã gửi" mà không ghi gì. */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
        <label htmlFor="mi-website">Website</label>
        <input id="mi-website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      {thongBao ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800" role="alert">
          {thongBao}
        </p>
      ) : null}

      <button type="submit" disabled={dangGui} className="w-full rounded-md bg-vam-green px-4 py-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-60 sm:w-auto">
        {dangGui ? "Đang gửi…" : "Gửi"}
      </button>
    </form>
  );
}
