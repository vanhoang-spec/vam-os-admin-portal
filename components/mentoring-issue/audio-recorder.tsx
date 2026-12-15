"use client";

/**
 * Thu âm trong trình duyệt (MediaRecorder) cho form Mentoring issue.
 *
 * - Chrome/Android ghi audio/webm;codecs=opus, iOS Safari ghi audio/mp4: chọn loại đầu tiên trình duyệt
 *   nhận trong DANH_SACH_MIME. Bitrate thấp (32 kbps) để file nhỏ; tự dừng ở THU_AM_TOI_DA_GIAY.
 * - Trình duyệt không có MediaRecorder / getUserMedia, hoặc người dùng từ chối micro: ẩn nút thu, hiện
 *   một câu giải thích; người dùng vẫn gõ chữ và gửi được.
 * - Bản thu chỉ nằm trong bộ nhớ trình duyệt cho tới khi bấm Gửi (xem taiAmThanhLen).
 */
import { useEffect, useRef, useState } from "react";
import { xinLinkTaiAmThanhAction } from "@/app/actions/mentoring-issue";
import { AM_THANH_TOI_DA_BYTE, THU_AM_TOI_DA_GIAY, mimeGocAmThanh } from "@/lib/mentoring-issue-core";

export const DANH_SACH_MIME = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"] as const;
const BITRATE = 32_000;

/** Loại ghi đầu tiên trình duyệt nhận; trình duyệt không có isTypeSupported (Safari cũ) → để nó tự chọn. */
export function chonMimeThuAm(): string | null {
  const MR = typeof window !== "undefined" ? (window as unknown as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder : undefined;
  if (!MR) return null;
  if (typeof MR.isTypeSupported !== "function") return "";
  return DANH_SACH_MIME.find((mime) => MR.isTypeSupported(mime)) ?? "";
}

export function hoTroThuAm(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const MR = (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
  return typeof MR === "function" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** Tải một bản thu thẳng lên kho riêng bằng link ký sẵn. Trả đường dẫn trong kho để gửi kèm báo cáo. */
export async function taiAmThanhLen(blob: Blob): Promise<string> {
  const mime = mimeGocAmThanh(blob.type) ?? "audio/webm";
  if (blob.size > AM_THANH_TOI_DA_BYTE) throw new Error("Bản thu quá dài — bạn xoá rồi thu ngắn hơn nhé.");
  const link = await xinLinkTaiAmThanhAction();
  if (!link) throw new Error("Chưa tải được bản thu lên — bạn thử lại sau ít phút, hoặc gõ chữ thay cho bản thu.");
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const res = await fetch(link.signedUrl, {
    method: "PUT",
    headers: { "content-type": mime, "x-upsert": "false", ...(apikey ? { apikey } : {}) },
    body: blob
  });
  if (!res.ok) throw new Error("Chưa tải được bản thu lên — bạn kiểm tra mạng rồi gửi lại nhé.");
  return link.path;
}

function giayThanhChu(giay: number): string {
  const m = Math.floor(giay / 60);
  const s = giay % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function AudioRecorder({
  id,
  value,
  onChange,
  disabled
}: {
  id: string;
  value: Blob | null;
  onChange: (blob: Blob | null) => void;
  disabled?: boolean;
}) {
  const [hoTro, setHoTro] = useState<boolean | null>(null);
  const [tuChoi, setTuChoi] = useState(false);
  const [dangThu, setDangThu] = useState(false);
  const [giay, setGiay] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setHoTro(hoTroThuAm());
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!value || typeof URL.createObjectURL !== "function") {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(value);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [value]);

  function dungHan() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setDangThu(false);
  }

  async function batDau() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setTuChoi(true);
      return;
    }
    const mime = chonMimeThuAm() ?? "";
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: BITRATE });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setHoTro(false);
      return;
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      const type = recorder.mimeType || mime || chunks[0]?.type || "audio/webm";
      const blob = new Blob(chunks, { type });
      dungHan();
      onChange(blob.size > 0 ? blob : null);
    };
    streamRef.current = stream;
    recorderRef.current = recorder;
    setGiay(0);
    setDangThu(true);
    // Có timeslice: Safari đôi khi không trả dữ liệu nếu chỉ lấy một lần lúc dừng.
    recorder.start(1000);
    const batDauLuc = Date.now();
    timerRef.current = setInterval(() => {
      const da = Math.floor((Date.now() - batDauLuc) / 1000);
      setGiay(da);
      if (da >= THU_AM_TOI_DA_GIAY && recorder.state !== "inactive") recorder.stop();
    }, 250);
  }

  function dung() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else dungHan();
  }

  if (hoTro === null) return null;
  if (!hoTro || tuChoi) {
    return (
      <p className="mt-1 text-xs text-slate-500" data-testid={`${id}-khong-thu`}>
        {tuChoi
          ? "Chưa được phép dùng micro, nên không thu âm được. Bạn gõ nội dung vào ô trên rồi gửi nhé."
          : "Trình duyệt này không hỗ trợ thu âm. Bạn gõ nội dung vào ô trên rồi gửi nhé."}
      </p>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid={`${id}-thu-am`}>
      {!dangThu && !value ? (
        <button type="button" disabled={disabled} onClick={batDau} className="rounded-md border border-vam-line bg-white px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-50">
          Thu âm
        </button>
      ) : null}
      {dangThu ? (
        <>
          <span className="font-medium text-red-700" aria-live="polite">
            ● Đang thu {giayThanhChu(giay)} / {giayThanhChu(THU_AM_TOI_DA_GIAY)}
          </span>
          <button type="button" onClick={dung} className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700">
            Dừng
          </button>
        </>
      ) : null}
      {value && !dangThu ? (
        <>
          <span className="text-xs font-medium text-slate-600">Nghe lại:</span>
          {url ? <audio controls src={url} className="h-9 max-w-full" aria-label="Nghe lại bản thu" /> : null}
          <button type="button" disabled={disabled} onClick={() => onChange(null)} className="rounded-md border border-vam-line bg-white px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-50">
            Xoá bản thu
          </button>
        </>
      ) : null}
      {!value && !dangThu ? <span className="text-xs text-slate-500">Tối đa 3 phút.</span> : null}
    </div>
  );
}
