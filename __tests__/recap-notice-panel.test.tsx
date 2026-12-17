// @vitest-environment jsdom
/** VAM00044 — màn hình: cảnh báo ngày thay thế, gửi thử tách gửi chính thức, đổi ô thì phải xem trước lại. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/mail-kiem-truoc", () => ({ kiemTruocThuAction: vi.fn() }));
vi.mock("@/app/actions/bulk-mail", () => ({
  previewRecapNoticeAction: vi.fn(),
  sendTestRecapNoticeAction: vi.fn(),
  startRecapNoticeAction: vi.fn(),
  startBulkSendAction: vi.fn(),
  startCustomBulkSendAction: vi.fn(),
  sendTestEmailAction: vi.fn(),
  continueBulkSendAction: vi.fn(),
  previewCustomListAction: vi.fn(),
  searchCustomListPeopleAction: vi.fn(),
  readExternalEmailFileAction: vi.fn(),
  requestMailAttachmentUploadAction: vi.fn(),
  removeMailAttachmentAction: vi.fn()
}));
// useFormState của bản react-dom chạy trong test không nhận hàm làm action: giả bằng state thường.
const shown = vi.hoisted(() => ({ preview: null as unknown }));
vi.mock("react-dom", async (original) => {
  const actual = await original<typeof import("react-dom")>();
  return {
    ...actual,
    useFormState: (_action: unknown, initial: Record<string, unknown>) => [initial && "signature" in initial && shown.preview ? shown.preview : initial, () => {}],
    useFormStatus: () => ({ pending: false })
  };
});

import { RecapNoticePanel } from "@/app/operations/recaps/gui-email/recap-notice-panel";

const templates = [{ id: "t1", name: "News", subject: "S", approved: true }, { id: "t2", name: "Nháp", subject: "S", approved: false }];
const ok = (signature: string) => ({
  ok: true, message: null, signature, sendable: 7, unreachable: [], personId: "p1", subject: "Monthly", html: "<p>Xin chào An</p>",
  stats: { recaps: 9, zero: 2, fallbackInRange: 4, missingPosted: 6, noDate: 0, unlinked: 0 },
  rows: [{ personId: "p1", fullName: "An", count: 3 }]
});
const type = () => {
  fireEvent.change(screen.getByLabelText("Từ ngày"), { target: { value: "01112026" } });
  fireEvent.change(screen.getByLabelText(/Đến ngày/), { target: { value: "30112026" } });
};
afterEach(() => {
  cleanup();
  shown.preview = null;
});

describe("RecapNoticePanel", () => {
  it("chưa xem trước: không có nút gửi chính thức", () => {
    render(<RecapNoticePanel seasonId="s1" templates={templates} runningBatches={[]} />);
    expect(screen.queryByText("Bắt đầu gửi")).toBeNull();
    expect(screen.getByText("Gửi thử cho tôi")).toBeTruthy();
  });
  it("bản xem trước khớp: hiện cảnh báo ngày thay thế, thư hoàn chỉnh và form gửi mang đúng ô; đổi ngày thì mất", async () => {
    shown.preview = ok("t1|01/11/2026|30/11/2026");
    render(<RecapNoticePanel seasonId="s1" templates={templates} runningBatches={[]} />);
    expect(screen.queryByTestId("recap-notice-send-form")).toBeNull();
    type();
    await waitFor(() => expect(screen.getByTestId("recap-notice-send-form")).toBeTruthy());
    expect(screen.getByTestId("recap-notice-fallback").textContent).toContain("4 recap trong khoảng thiếu ngày đăng");
    const frame = screen.getByTitle("Xem trước thư hoàn chỉnh");
    expect(frame.getAttribute("srcdoc")).toContain("Xin chào An");
    expect(frame.getAttribute("sandbox")).toBe("");
    const data = new FormData(screen.getByTestId("recap-notice-send-form") as HTMLFormElement);
    expect([data.get("season_id"), data.get("template_id"), data.get("from"), data.get("to")]).toEqual(["s1", "t1", "01/11/2026", "30/11/2026"]);
    fireEvent.change(screen.getByLabelText("Từ ngày"), { target: { value: "02112026" } });
    expect(screen.queryByTestId("recap-notice-send-form")).toBeNull();
  });
  it("VAM00056: Cả hai + Đã có recap: form gửi mang đối tượng, bộ lọc, mẫu mentor; đổi mẫu mentor thì phải xem trước lại", async () => {
    shown.preview = {
      ...ok("t1|01/11/2026|30/11/2026|both|has|t1"),
      menteeSendable: 1, mentorSendable: 1, crossDuplicates: ["Bình"],
      mentorRows: [{ personId: "m1", fullName: "Cô Lan", count: 3, mentees: 2 }]
    };
    render(<RecapNoticePanel seasonId="s1" templates={templates} runningBatches={[]} />);
    expect(screen.queryByLabelText("Mẫu thư cho mentor")).toBeNull();
    type();
    fireEvent.change(screen.getByLabelText("Gửi cho"), { target: { value: "both" } });
    fireEvent.change(screen.getByLabelText("Tình trạng Recap"), { target: { value: "has" } });
    await waitFor(() => expect(screen.getByTestId("recap-notice-send-form")).toBeTruthy());
    const data = new FormData(screen.getByTestId("recap-notice-send-form") as HTMLFormElement);
    expect([data.get("target"), data.get("recap_filter"), data.get("template_id"), data.get("mentor_template_id")]).toEqual(["both", "has", "t1", "t1"]);
    expect(screen.getByTestId("recap-notice-counts").textContent).toContain("1 thư tổng hợp");
    expect(screen.getByTestId("recap-notice-duplicates").textContent).toContain("Bình");
    expect(screen.getByRole("option", { name: /Mentor · Cô Lan/ }).getAttribute("value")).toBe("mentor:m1");
    fireEvent.change(screen.getByLabelText("Mẫu thư cho mentor"), { target: { value: "t2" } });
    expect(screen.queryByTestId("recap-notice-send-form")).toBeNull();
  });
  it("mẫu chưa duyệt: xem trước được nhưng không có form gửi", () => {
    shown.preview = ok("t2|01/11/2026|30/11/2026");
    render(<RecapNoticePanel seasonId="s1" templates={templates} runningBatches={[]} />);
    type();
    fireEvent.change(screen.getByLabelText("Mẫu thư"), { target: { value: "t2" } });
    expect(screen.getByTestId("recap-notice-preview")).toBeTruthy();
    expect(screen.queryByTestId("recap-notice-send-form")).toBeNull();
  });
});
