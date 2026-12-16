/**
 * @vitest-environment jsdom
 */
/**
 * Form công khai "Báo ban tổ chức — Mentoring issue" chạy trên trình duyệt (jsdom + MediaRecorder giả).
 *
 * Điều phải đúng:
 *   - một thành phần, hai vai: chữ của mentor / mentee đúng chiều; 7 mục, "Nội dung khác" CUỐI;
 *   - chọn nhiều mục (có nhieu_lan_huy) đi nguyên vào lệnh gửi; thiếu trường thì không gọi máy chủ;
 *   - "Nội dung khác" chỉ bung khi chọn, và bắt buộc chữ HOẶC bản thu;
 *   - bản thu tải thẳng lên link ký sẵn (PUT) rồi chỉ đường dẫn đi vào lệnh gửi;
 *   - không có MediaRecorder / từ chối micro: không có nút thu, có câu giải thích, vẫn gửi chữ được;
 *   - gửi xong là trang cảm ơn, không lộ mã nào.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const h = vi.hoisted(() => ({
  gui: vi.fn(async (_vai: string, _input: Record<string, unknown>) => ({ ok: true }) as { ok: boolean; message?: string; errors?: Record<string, string> }),
  xinLink: vi.fn(async () => ({ path: "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", signedUrl: "https://kho.test/upload/sign" }) as { path: string; signedUrl: string } | null)
}));
vi.mock("@/app/actions/mentoring-issue", () => ({ guiMentoringIssueAction: h.gui, xinLinkTaiAmThanhAction: h.xinLink }));

import { MentoringIssueForm } from "@/components/mentoring-issue/issue-form";
import { MENTORING_ISSUE_OPTIONS } from "@/lib/mentoring-issue-options";

class FakeRecorder {
  static isTypeSupported = (mime: string) => mime === "audio/mp4";
  state = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_stream: unknown, opts: { mimeType?: string; audioBitsPerSecond?: number }) {
    this.mimeType = opts.mimeType ?? "";
    FakeRecorder.last = opts;
  }
  static last: { mimeType?: string; audioBitsPerSecond?: number } | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70])], { type: this.mimeType }) });
    this.onstop?.();
  }
}

const fetchMock = vi.fn(async () => ({ ok: true }) as Response);
const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: () => undefined }] }));

function coMicro() {
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
}

beforeEach(() => {
  h.gui.mockReset().mockImplementation(async () => ({ ok: true }));
  h.xinLink.mockReset().mockImplementation(async () => ({ path: "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", signedUrl: "https://kho.test/upload/sign" }));
  fetchMock.mockClear();
  getUserMedia.mockReset().mockImplementation(async () => ({ getTracks: () => [{ stop: () => undefined }] }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
});

const go = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tick = (label: string) => fireEvent.click(screen.getByLabelText(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));
async function bamGui() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
  });
}

describe("chữ và danh sách vấn đề", () => {
  it("form mentor: 7 mục đúng thứ tự hằng, mục 6 là nhieu_lan_huy, Nội dung khác CUỐI", () => {
    render(<MentoringIssueForm vai="mentor" />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.value)).toEqual(MENTORING_ISSUE_OPTIONS.map((o) => o.ma));
    expect(boxes.map((b) => b.value)).toEqual([
      "chua_lien_he",
      "qua_ban",
      "im_lang_sau_dien_thoai",
      "zalo_chua_chap_nhan",
      "tin_nhan_chua_tra_loi",
      "nhieu_lan_huy",
      "noi_dung_khac"
    ]);
    expect(screen.getByText(/^6\. Mentee đã hẹn lịch gặp rồi nhưng nhiều lần huỷ/)).toBeTruthy();
    expect(screen.getByText("7. Nội dung khác")).toBeTruthy();
    expect(screen.getByLabelText(/Họ tên mentor \(người điền\)/)).toBeTruthy();
    expect(screen.getByLabelText(/^Họ tên mentee/)).toBeTruthy();
    expect(screen.getByText("Đề xuất của mentor")).toBeTruthy();
  });

  it("form mentee: đảo vai", () => {
    render(<MentoringIssueForm vai="mentee" />);
    expect(screen.getByLabelText(/Họ tên mentee \(người điền\)/)).toBeTruthy();
    expect(screen.getByText(/^1\. Mentor chưa liên hệ với tôi/)).toBeTruthy();
    expect(screen.getByText(/^6\. Mentor đã hẹn lịch gặp rồi nhưng nhiều lần huỷ/)).toBeTruthy();
    expect(screen.getByText("Đề xuất của mentee")).toBeTruthy();
  });

  it("ô Nội dung khác chỉ bung khi chọn mục 7", () => {
    render(<MentoringIssueForm vai="mentor" />);
    expect(screen.queryByTestId("mi-noi-dung-khac")).toBeNull();
    tick("7. Nội dung khác");
    expect(screen.getByTestId("mi-noi-dung-khac")).toBeTruthy();
  });
});

describe("điện thoại", () => {
  // jsdom không nạp Tailwind nên không đo được px thật; khoá ở mức lớp CSS, đúng chỗ lỗi sinh ra.
  it("ô nhập chữ từ 16 px trên điện thoại (iPhone không tự phóng to), 14 px chỉ từ màn hình sm", () => {
    render(<MentoringIssueForm vai="mentor" />);
    fireEvent.click(screen.getByLabelText(/^7\. Nội dung khác/));
    const oNhap = Array.from(document.querySelectorAll<HTMLElement>("input[type=text], input:not([type]), textarea")).filter((el) => el.id !== "mi-website");
    // 2 ô tên + Nội dung khác (đã bung) + Đề xuất.
    expect(oNhap.length).toBe(4);
    for (const el of oNhap) {
      const lop = el.className.split(/\s+/);
      expect(lop, el.id).toContain("text-base");
      expect(lop, el.id).not.toContain("text-sm");
      expect(lop, el.id).toContain("sm:text-sm");
    }
  });

  it("ô tick không bị nhãn dài ép co lại (flex mặc định cho co), cả 7 mục", () => {
    render(<MentoringIssueForm vai="mentee" />);
    const oTick = Array.from(document.querySelectorAll<HTMLInputElement>("input[type=checkbox]"));
    expect(oTick.length).toBe(MENTORING_ISSUE_OPTIONS.length);
    for (const el of oTick) expect(el.className.split(/\s+/), el.value).toContain("shrink-0");
  });
});

describe("gửi", () => {
  it("thiếu tên và vấn đề → hiện lỗi, KHÔNG gọi máy chủ", async () => {
    render(<MentoringIssueForm vai="mentor" />);
    await bamGui();
    expect(screen.getByText("Vui lòng nhập họ tên của bạn.")).toBeTruthy();
    expect(screen.getByText("Vui lòng chọn ít nhất một vấn đề.")).toBeTruthy();
    expect(h.gui).not.toHaveBeenCalled();
  });

  it("chọn nhiều mục (có nhieu_lan_huy) → đi nguyên vào lệnh gửi; xong là trang cảm ơn không lộ mã", async () => {
    render(<MentoringIssueForm vai="mentor" />);
    go(/Họ tên mentor/, "Nguyễn Văn A");
    go(/^Họ tên mentee/, "Trần Thị B");
    tick("1. Mentee chưa liên hệ");
    tick("6. Mentee đã hẹn lịch gặp");
    await bamGui();
    expect(h.gui).toHaveBeenCalledTimes(1);
    expect(h.gui.mock.calls[0][0]).toBe("mentor");
    expect(h.gui.mock.calls[0][1]).toMatchObject({
      tenNguoiBao: "Nguyễn Văn A",
      tenDoiPhuong: "Trần Thị B",
      vanDe: ["chua_lien_he", "nhieu_lan_huy"],
      noiDungKhac: "",
      noiDungKhacAmThanh: null,
      deXuatAmThanh: null,
      website: ""
    });
    expect(screen.getByRole("status").textContent).toMatch(/Cảm ơn bạn/);
    expect(document.body.textContent).not.toMatch(/VAM\d|[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it("Nội dung khác không chữ, không bản thu → chặn; có chữ → gửi được", async () => {
    render(<MentoringIssueForm vai="mentee" />);
    go(/Họ tên mentee/, "Lê C");
    go(/^Họ tên mentor/, "Phạm D");
    tick("7. Nội dung khác");
    await bamGui();
    expect(screen.getByText(/vui lòng gõ nội dung hoặc thu âm/)).toBeTruthy();
    expect(h.gui).not.toHaveBeenCalled();
    go(/^Nội dung khác/, "Mentor đổi số điện thoại");
    await bamGui();
    expect(h.gui.mock.calls[0][1]).toMatchObject({ vanDe: ["noi_dung_khac"], noiDungKhac: "Mentor đổi số điện thoại" });
  });

  it("lỗi máy chủ trả về hiện đúng ô", async () => {
    h.gui.mockImplementation(async () => ({ ok: false, message: "Một vài mục chưa đúng", errors: { tenDoiPhuong: "Vui lòng nhập họ tên mentee." } }));
    render(<MentoringIssueForm vai="mentor" />);
    go(/Họ tên mentor/, "Nguyễn Văn A");
    go(/^Họ tên mentee/, "Trần Thị B");
    tick("2. Mentee đã liên hệ rồi");
    await bamGui();
    expect(screen.getByText("Vui lòng nhập họ tên mentee.")).toBeTruthy();
    expect(screen.queryByText(/Cảm ơn bạn/)).toBeNull();
  });
});

describe("thu âm", () => {
  it("có micro: Thu âm → Dừng → bản thu tải thẳng lên link ký sẵn (PUT, audio/mp4) → chỉ đường dẫn vào lệnh gửi", async () => {
    coMicro();
    render(<MentoringIssueForm vai="mentor" />);
    go(/Họ tên mentor/, "Nguyễn Văn A");
    go(/^Họ tên mentee/, "Trần Thị B");
    tick("7. Nội dung khác");
    const khung = screen.getByTestId("mi-am-khac-thu-am");
    await act(async () => {
      fireEvent.click(khung.querySelector("button")!);
    });
    expect(FakeRecorder.last).toMatchObject({ mimeType: "audio/mp4", audioBitsPerSecond: 32000 });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dừng" }));
    });
    expect(screen.getAllByRole("button", { name: "Xoá bản thu" })).toHaveLength(1);
    expect(screen.getByText("Nghe lại:")).toBeTruthy();
    await bamGui();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://kho.test/upload/sign");
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["content-type"]).toBe("audio/mp4");
    expect(h.gui.mock.calls[0][1]).toMatchObject({
      vanDe: ["noi_dung_khac"],
      noiDungKhac: "",
      noiDungKhacAmThanh: "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    });
  });

  async function thuMotBan(testId: string) {
    await act(async () => {
      fireEvent.click(screen.getByTestId(testId).querySelector("button")!);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dừng" }));
    });
  }
  const LOI_TAM = { ok: false, message: "Hệ thống đang bận — bạn thử lại sau ít phút nhé.", errors: {} };

  it("máy chủ từ chối vì lỗi tạm rồi gửi lại → bản thu chỉ xin link + tải lên MỘT lần, lần 2 dùng lại đường dẫn", async () => {
    coMicro();
    h.gui.mockImplementationOnce(async () => LOI_TAM);
    render(<MentoringIssueForm vai="mentor" />);
    go(/Họ tên mentor/, "Nguyễn Văn A");
    go(/^Họ tên mentee/, "Trần Thị B");
    tick("1. Mentee chưa liên hệ");
    await thuMotBan("mi-am-de-xuat-thu-am");
    await bamGui();
    expect(screen.getByRole("alert").textContent).toMatch(/đang bận/);
    await bamGui();
    expect(h.gui).toHaveBeenCalledTimes(2);
    expect(h.xinLink).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const path = "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    expect(h.gui.mock.calls[0][1]).toMatchObject({ deXuatAmThanh: path });
    expect(h.gui.mock.calls[1][1]).toMatchObject({ deXuatAmThanh: path });
    expect(screen.getByRole("status").textContent).toMatch(/Cảm ơn bạn/);
  });

  it("gửi lỗi, rồi xoá bản thu và THU LẠI → bản mới được tải lên mới, không dùng đường dẫn cũ", async () => {
    coMicro();
    h.gui.mockImplementationOnce(async () => LOI_TAM);
    h.xinLink
      .mockImplementationOnce(async () => ({ path: "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", signedUrl: "https://kho.test/upload/1" }))
      .mockImplementationOnce(async () => ({ path: "0123456789abcdef/11111111-2222-4333-8444-555555555555", signedUrl: "https://kho.test/upload/2" }));
    render(<MentoringIssueForm vai="mentor" />);
    go(/Họ tên mentor/, "Nguyễn Văn A");
    go(/^Họ tên mentee/, "Trần Thị B");
    tick("1. Mentee chưa liên hệ");
    await thuMotBan("mi-am-de-xuat-thu-am");
    await bamGui();
    fireEvent.click(screen.getByRole("button", { name: "Xoá bản thu" }));
    await thuMotBan("mi-am-de-xuat-thu-am");
    await bamGui();
    expect(h.xinLink).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1] as unknown as [string])[0]).toBe("https://kho.test/upload/2");
    expect(h.gui.mock.calls[1][1]).toMatchObject({ deXuatAmThanh: "0123456789abcdef/11111111-2222-4333-8444-555555555555" });
  });

  it("Xoá bản thu → quay về nút Thu âm, không tải gì lên", async () => {
    coMicro();
    render(<MentoringIssueForm vai="mentor" />);
    const khung = screen.getByTestId("mi-am-de-xuat-thu-am");
    await act(async () => {
      fireEvent.click(khung.querySelector("button")!);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dừng" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Xoá bản thu" }));
    expect(screen.getByRole("button", { name: "Thu âm" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("trình duyệt không có MediaRecorder: không có nút thu, có câu giải thích, vẫn gửi chữ được", async () => {
    render(<MentoringIssueForm vai="mentor" />);
    expect(screen.queryByRole("button", { name: "Thu âm" })).toBeNull();
    expect(screen.getByTestId("mi-am-de-xuat-khong-thu").textContent).toMatch(/không hỗ trợ thu âm/);
    go(/Họ tên mentor/, "Nguyễn Văn A");
    go(/^Họ tên mentee/, "Trần Thị B");
    tick("5. Tôi có nhắn tin");
    go(/Đề xuất của mentor/, "Nhờ BTC nhắc mentee");
    await bamGui();
    expect(h.gui.mock.calls[0][1]).toMatchObject({ deXuat: "Nhờ BTC nhắc mentee", deXuatAmThanh: null });
  });

  it("người dùng từ chối micro: ẩn nút thu, có câu giải thích", async () => {
    coMicro();
    getUserMedia.mockImplementation(async () => {
      throw new Error("NotAllowedError");
    });
    render(<MentoringIssueForm vai="mentee" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Thu âm" }));
    });
    expect(screen.queryByRole("button", { name: "Thu âm" })).toBeNull();
    expect(screen.getByTestId("mi-am-de-xuat-khong-thu").textContent).toMatch(/Chưa được phép dùng micro/);
  });
});
