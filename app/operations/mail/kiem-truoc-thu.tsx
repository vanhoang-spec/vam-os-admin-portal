"use client";

import type { ReactNode } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { kiemTruocThuAction } from "@/app/actions/mail-kiem-truoc";
import { initialKiemTruocState } from "@/lib/mail-kiem-truoc-core";

/**
 * "Kiểm tra trước khi gửi" (VAM00057 đợt 1): ai thiếu dữ liệu ô nào, ai đang dùng giá trị thay thế,
 * và bản xem trước thư đã điền của một người nhận. Chỉ đọc; nút gửi bên dưới không đổi.
 */
export function KiemTruocThu(props: {
  templateId: string;
  audience: string;
  eventId: string;
  coversSeries: boolean;
  month: string;
  /** Ô ẩn thêm (Danh sách tùy chỉnh: nguồn, chữ email ngoài VAM, người đang tick). */
  extra?: ReactNode;
}) {
  const [state, action] = useFormState(kiemTruocThuAction, initialKiemTruocState);
  const ketQua = state.ketQua;

  const hidden = (
    <>
      <input type="hidden" name="template_id" value={props.templateId} />
      <input type="hidden" name="audience" value={props.audience} />
      <input type="hidden" name="event_id" value={props.eventId} />
      <input type="hidden" name="covers_series" value={props.coversSeries ? "true" : "false"} />
      <input type="hidden" name="audience_month" value={props.month} />
      {props.extra}
    </>
  );

  return (
    <div className="flex flex-col gap-3 border-t border-vam-line pt-4" data-testid="kiem-truoc-thu">
      <form action={action} className="flex flex-wrap items-center gap-3">
        {hidden}
        <NutKiem label="Kiểm tra trước khi gửi" />
        <p className="text-xs text-slate-500">
          Điền thử mẫu cho từng người nhận: liệt kê ô thiếu dữ liệu và xem trước thư đã điền. Không gửi gì.
        </p>
      </form>

      {state.message ? (
        <p className="text-sm text-red-700" role="alert">
          {state.message}
        </p>
      ) : null}

      {state.canhBao?.length ? (
        <ul className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="kiem-truoc-canh-bao">
          {state.canhBao.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}

      {ketQua ? (
        <div className="flex flex-col gap-2 text-sm text-vam-ink" data-testid="kiem-truoc-ket-qua">
          <p>
            {ketQua.tong} người nhận ·{" "}
            <strong className={ketQua.biChan ? "text-red-700" : "text-vam-green"}>{ketQua.biChan} sẽ bị chặn</strong> vì thiếu
            dữ liệu · {ketQua.dungThayThe} dùng giá trị thay thế.
          </p>
          {ketQua.biChan ? (
            <p className="text-xs text-slate-600">
              Thư của người bị chặn không đi (các thư khác vẫn đi). Muốn họ vẫn nhận thư: bổ sung dữ liệu, hoặc sửa mẫu
              đặt giá trị thay thế, ví dụ {"{{xung_ho|Anh/Chị}}"} hoặc {"{{ma_thanh_vien|}}"} để trống.
            </p>
          ) : null}
          {ketQua.dong.length ? (
            <ul className="max-h-60 overflow-auto rounded-md border border-vam-line" data-testid="kiem-truoc-dong">
              {ketQua.dong.map((dong) => (
                <li key={dong.key} className="flex flex-wrap items-center gap-2 border-b border-vam-line px-3 py-1 last:border-0">
                  <span className="font-medium">{dong.fullName || "(chưa có tên)"}</span>
                  {dong.thieu.length ? (
                    <span className="text-red-700">thiếu {dong.thieu.map((key) => `{{${key}}}`).join(", ")}</span>
                  ) : null}
                  {dong.thayThe.length ? (
                    <span className="text-slate-600">thay thế {dong.thayThe.map((key) => `{{${key}}}`).join(", ")}</span>
                  ) : null}
                  <form action={action} className="ml-auto">
                    {hidden}
                    <input type="hidden" name="preview_key" value={dong.key} />
                    <button type="submit" className="text-xs text-vam-green underline">
                      Xem thư
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {state.xemTruocLoi ? (
        <p className="text-sm text-red-700" data-testid="kiem-truoc-loi">
          {state.xemTruocLoi}
        </p>
      ) : null}
      {state.xemTruoc ? (
        <div className="flex flex-col gap-1" data-testid="kiem-truoc-xem">
          <p className="text-xs text-slate-600">
            Thư gửi <strong>{state.xemTruoc.fullName}</strong> · Tiêu đề: <strong>{state.xemTruoc.subject}</strong>
          </p>
          <iframe
            title="Xem trước thư đã điền"
            sandbox=""
            srcDoc={state.xemTruoc.html}
            className="h-96 w-full rounded-md border border-vam-line bg-white"
          />
        </div>
      ) : null}
    </div>
  );
}

function NutKiem({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-vam-line px-3 py-2 text-sm font-medium text-vam-ink hover:bg-slate-50 disabled:opacity-60"
    >
      {pending ? "Đang kiểm…" : label}
    </button>
  );
}
