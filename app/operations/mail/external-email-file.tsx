"use client";

import { useFormStatus } from "react-dom";
import { EXTERNAL_FILE_FIELD } from "@/lib/bulk-mail-external-core";
import { COT_ANH_XA, O_DA_CHON_COT, tenOChonCot } from "@/lib/mail-anh-xa-core";

/**
 * Ô chọn file Excel danh sách email ngoài VAM (VAM00027).
 *
 * Chỉ nhận .xlsx. Byte của file KHÔNG được đọc ở trình duyệt: form gửi file lên lệnh
 * `readExternalEmailFileAction`, và máy chủ chỉ lấy byte qua lib/ai/uploads.ts › readEmailListXlsx
 * (kiểm cỡ, kiểm byte đầu, đọc ra chữ). Xem mục 3 và 3b của
 * __tests__/image-optimizer-attack-surface.test.ts.
 */
export function ExternalEmailFileForm({
  action,
  columns = [],
  mapping = {}
}: {
  action: (formData: FormData) => void;
  /** Tiêu đề cột của lần đọc trước — có thì cho chọn cột cho từng ô (VAM00057 đợt 2). */
  columns?: string[];
  mapping?: Record<string, number>;
}) {
  return (
    <form action={action} className="flex flex-wrap items-center gap-2" data-testid="external-file-form">
      {columns.length ? (
        <fieldset className="grid w-full gap-1 rounded-md border border-vam-line bg-white p-2 text-xs" data-testid="external-file-mapping">
          <legend className="px-1 font-medium text-vam-ink">Ánh xạ cột của file vào ô điền (đổi xong bấm “Đọc file Excel” lại)</legend>
          <input type="hidden" name={O_DA_CHON_COT} value="1" />
          {COT_ANH_XA.map((cot) => (
            <label key={`${cot.key}:${mapping[cot.key] ?? ""}`} className="flex flex-wrap items-center gap-2">
              <span className="w-72 text-slate-700">
                {cot.oDien ? <code>{`{{${cot.key}}}`}</code> : null} {cot.label}
              </span>
              <select
                name={tenOChonCot(cot.key)}
                defaultValue={mapping[cot.key] === undefined ? "" : String(mapping[cot.key])}
                aria-label={`Cột cho ${cot.label}`}
                className="rounded border border-vam-line px-2 py-1"
              >
                <option value="">— không dùng —</option>
                {columns.map((name, index) => (
                  <option key={index} value={String(index)}>
                    {name || `Cột ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p className="text-slate-500">
            Người khớp chắc một hồ sơ VAM (email trùng đúng một hồ sơ, SĐT / họ tên không mâu thuẫn) dùng dữ liệu hồ sơ trước. Không
            suy đoán giới tính / xưng hô.
          </p>
        </fieldset>
      ) : null}
      <input
        type="file"
        name={EXTERNAL_FILE_FIELD}
        accept=".xlsx"
        aria-label="Chọn file Excel danh sách email"
        className="max-w-full text-sm text-slate-700 file:mr-2 file:rounded-md file:border file:border-vam-line file:bg-white file:px-3 file:py-1.5 file:text-sm"
      />
      <ReadButton />
    </form>
  );
}

function ReadButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-vam-line bg-white px-4 py-2 text-sm font-semibold text-vam-ink transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "Đang đọc file…" : "Đọc file Excel"}
    </button>
  );
}
