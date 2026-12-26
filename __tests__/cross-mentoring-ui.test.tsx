// @vitest-environment jsdom
/** Màn hình Cross Mentoring (VAM00061 giai đoạn 3): thao tác nào hiện, và dữ liệu nào được gửi đi. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { board, group, mentee, mentor } from "./support/cross-board";

const actions = vi.hoisted(() => ({
  saveCrossGroupAction: vi.fn(), deleteCrossGroupAction: vi.fn(), cancelCrossGroupAction: vi.fn(), saveCrossFieldsAction: vi.fn(),
  setCrossFormOpenAction: vi.fn(), loadCrossAnswersAction: vi.fn(), loadCrossHistoryAction: vi.fn(),
  loadCrossMailDraftAction: vi.fn(), saveCrossMailTemplateAction: vi.fn(), sendCrossGroupMailsAction: vi.fn()
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/cross-mentoring", () => actions);

import { CrossMentoringClient } from "@/app/operations/cross-mentoring/cross-client";

const NOW = Date.parse("2026-12-26T03:00:00Z");
const show = (over: Parameters<typeof board>[0] = {}, admin = false) =>
  render(<CrossMentoringClient seasonId="s12" board={board(over)} access={{ canOverrideQuota: admin, canEditFields: admin }} nowMs={NOW} />);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset().mockResolvedValue({ ok: true, message: "Xong.", data: [] });
});
afterEach(cleanup);

describe("bảng nhóm", () => {
  it("thao tác theo trạng thái; nhóm Nháp không gửi mail được", () => {
    show({
      groups: [
        group("1"), group("2", { status: "finalized" }), group("3", { status: "finalized", mailStarted: true }), group("4", { status: "sent", mailStarted: true })
      ]
    });
    const names = (code: string) => within(screen.getByText(code).closest("tr")!).getAllByRole("button").slice(1).map((b) => b.textContent);
    expect(names("UEHCRM0001")).toEqual(["Sửa", "Xóa"]);
    expect(names("UEHCRM0002")).toEqual(["Sửa", "Gửi mail", "Xóa"]);
    expect(names("UEHCRM0003")).toEqual(["Sửa thành viên", "Gửi lại mail", "Hủy"]);
    expect(names("UEHCRM0004")).toEqual(["Sửa thành viên", "Gửi lại mail", "Hủy"]);
  });

  it("danh mục lĩnh vực chỉ Admin thấy", () => {
    show();
    expect(screen.queryByRole("button", { name: "Danh mục lĩnh vực" })).toBeNull();
    cleanup();
    show({}, true);
    expect(screen.getByRole("button", { name: "Danh mục lĩnh vực" })).toBeTruthy();
  });
});

describe("tạo nhóm", () => {
  it("tick mentee, chọn lĩnh vực và Mentor, chốt: gửi đúng một yêu cầu", async () => {
    show({ mentees: [mentee("a"), mentee("b")], mentors: [mentor("x")] });
    click("Tạo nhóm");
    fireEvent.click(screen.getByLabelText("Chọn Mentee a"));
    // Đổi bộ lọc không làm mất người đã tick.
    fireEvent.change(screen.getByLabelText("Tìm mentee"), { target: { value: "Mentee b" } });
    fireEvent.click(screen.getByLabelText("Chọn Mentee b"));
    fireEvent.change(screen.getByLabelText("Lĩnh vực của nhóm"), { target: { value: "Nhân sự" } });
    click("Chọn Mentor Mentor x");
    click("Chốt nhóm");
    await waitFor(() => expect(actions.saveCrossGroupAction).toHaveBeenCalledTimes(1));
    expect(actions.saveCrossGroupAction.mock.calls[0][0]).toEqual({
      seasonId: "s12", groupId: null, add: ["a", "b"], remove: [], removeReason: "", overLimitReason: "", field: "Nhân sự", mentorId: "x", confirmOverQuota: false, finalize: true
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("chốt khi còn thiếu: báo rõ thiếu gì, không gửi", () => {
    show({ mentees: [mentee("a")] });
    click("Tạo nhóm");
    click("Chốt nhóm");
    expect(screen.getByRole("alert").textContent).toBe("Chưa chốt được nhóm: chưa có mentee; chưa có Mentor; chưa chọn lĩnh vực.");
    expect(actions.saveCrossGroupAction).not.toHaveBeenCalled();
  });

  it("người thứ 5: bắt ghi lý do rồi mới gửi", async () => {
    show({ mentees: ["a", "b", "c", "d", "e"].map((id) => mentee(id)) });
    click("Tạo nhóm");
    for (const id of ["a", "b", "c", "d", "e"]) fireEvent.click(screen.getByLabelText(`Chọn Mentee ${id}`));
    click("Lưu nháp");
    expect(actions.saveCrossGroupAction).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Lý do nhóm quá 4 mentee/), { target: { value: "Cùng nhu cầu" } });
    click("Lưu nháp");
    await waitFor(() => expect(actions.saveCrossGroupAction).toHaveBeenCalledTimes(1));
    expect(actions.saveCrossGroupAction.mock.calls[0][0]).toMatchObject({ overLimitReason: "Cùng nhu cầu", finalize: false });
  });

  it("Mentor đã đủ: Core Team không chọn được; Admin phải đồng ý mới gán", async () => {
    const full = { mentors: [mentor("x", { used: 1 })] };
    const openAll = () => {
      click("Tạo nhóm");
      fireEvent.change(screen.getByLabelText("Tình trạng"), { target: { value: "" } });
    };
    show(full);
    openAll();
    expect((screen.getByRole("button", { name: "Chọn Mentor Mentor x" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    show(full, true);
    openAll();
    click("Chọn Mentor Mentor x");
    expect(screen.getByRole("alertdialog").textContent).toContain("Mentor này đã nhận đủ 1/1 nhóm trong tháng. Vẫn gán?");
    click("Đồng ý");
    click("Lưu nháp");
    await waitFor(() => expect(actions.saveCrossGroupAction).toHaveBeenCalledTimes(1));
    expect(actions.saveCrossGroupAction.mock.calls[0][0]).toMatchObject({ mentorId: "x", confirmOverQuota: true });
  });

  it("Mentor vừa đủ chỗ lúc đang lưu: hỏi lại rồi gửi bản ĐANG hiện, kể cả sửa sau câu hỏi", async () => {
    actions.saveCrossGroupAction.mockResolvedValueOnce({ ok: false, message: "Mentor này đã nhận đủ 1/1 nhóm trong tháng. Vẫn gán?", needsQuotaConfirm: true });
    show({ mentees: [mentee("a"), mentee("b")], mentors: [mentor("x")] }, true);
    click("Tạo nhóm");
    fireEvent.click(screen.getByLabelText("Chọn Mentee a"));
    click("Chọn Mentor Mentor x");
    click("Lưu nháp");
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByLabelText("Chọn Mentee b"));
    click("Đồng ý");
    await waitFor(() => expect(actions.saveCrossGroupAction).toHaveBeenCalledTimes(2));
    expect(actions.saveCrossGroupAction.mock.calls[1][0]).toMatchObject({ add: ["a", "b"], confirmOverQuota: true });
  });

  it("Mentor trùng Mentor chính của thành viên: cảnh báo nhưng vẫn chọn được", () => {
    show({ mentees: [mentee("a", { primaryMentorIds: ["x"] })], mentors: [mentor("x")] });
    click("Tạo nhóm");
    fireEvent.click(screen.getByLabelText("Chọn Mentee a"));
    click("Chọn Mentor Mentor x");
    expect(screen.getByText(/Mentor này đang là Mentor chính của Mentee a/)).toBeTruthy();
  });
});

describe("sửa, hủy, xóa", () => {
  it("nhóm đã chốt: bỏ người phải ghi lý do; chỉ gửi mục đã đổi", async () => {
    show({
      mentees: [mentee("a", { groupId: "2", state: "grouped" }), mentee("b", { groupId: "2", state: "grouped" })],
      mentors: [mentor("x", { used: 1 })],
      groups: [group("2", { status: "finalized", mentorId: "x", memberIds: ["a", "b"] })]
    });
    click("Sửa");
    click("Bỏ Mentee a");
    click("Lưu thay đổi");
    expect(actions.saveCrossGroupAction).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Lý do bỏ mentee/), { target: { value: "Xin rút" } });
    click("Lưu thay đổi");
    await waitFor(() => expect(actions.saveCrossGroupAction).toHaveBeenCalledTimes(1));
    const sent = actions.saveCrossGroupAction.mock.calls[0][0];
    expect(sent).toMatchObject({ groupId: "2", add: [], remove: ["a"], removeReason: "Xin rút" });
    expect(sent).not.toHaveProperty("field");
    expect(sent).not.toHaveProperty("mentorId");
  });

  it("nhóm đã gửi mail: không có chỗ đổi Mentor, lĩnh vực", () => {
    show({ groups: [group("4", { status: "sent", mailStarted: true, mentorId: "x" })], mentors: [mentor("x"), mentor("y")] });
    click("Sửa thành viên");
    expect(screen.queryByLabelText("Lĩnh vực của nhóm")).toBeNull();
    expect(screen.queryByRole("button", { name: /Chọn Mentor/ })).toBeNull();
  });

  it("hủy: cần lý do và cần chọn có trả đăng ký về Chờ gom không", async () => {
    show({ groups: [group("4", { status: "sent", mailStarted: true })] });
    click("Hủy");
    click("Hủy nhóm");
    fireEvent.change(screen.getByLabelText(/Lý do hủy/), { target: { value: "Đổi Mentor" } });
    click("Hủy nhóm");
    expect(screen.getByRole("alert").textContent).toContain("Chờ gom");
    expect(actions.cancelCrossGroupAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/Có, để gom/));
    click("Hủy nhóm");
    await waitFor(() => expect(actions.cancelCrossGroupAction).toHaveBeenCalledWith("s12", "4", "Đổi Mentor", true));
  });

  it("xóa phải xác nhận", async () => {
    show({ groups: [group("1")] });
    click("Xóa");
    expect(actions.deleteCrossGroupAction).not.toHaveBeenCalled();
    click("Xóa nhóm");
    await waitFor(() => expect(actions.deleteCrossGroupAction).toHaveBeenCalledWith("s12", "1"));
  });
});

describe("form và đăng ký", () => {
  it("công tắc: form nháp thì mở, form đang mở thì đóng", async () => {
    show({
      forms: [
        { id: "f1", role: "mentee", title: "", status: "draft", availability: "draft" },
        { id: "f2", role: "mentor", title: "", status: "published", availability: "open" }
      ]
    });
    fireEvent.click(screen.getByRole("switch", { name: /Form Mentee/ }));
    await waitFor(() => expect(actions.setCrossFormOpenAction).toHaveBeenCalledWith("s12", "f1", true));
    await waitFor(() => expect((screen.getByRole("switch", { name: /Form Mentor/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("switch", { name: /Form Mentor/ }));
    await waitFor(() => expect(actions.setCrossFormOpenAction).toHaveBeenCalledWith("s12", "f2", false));
  });

  it("bấm một đăng ký để đọc đủ câu trả lời; bộ lọc còn nguyên khi mở lại", async () => {
    actions.loadCrossAnswersAction.mockResolvedValue({ ok: true, data: [{ label: "Vấn đề", value: "Cần sửa CV" }] });
    show({ mentees: [mentee("a", { profile: "none", state: "long_waiting" }), mentee("b")] });
    click("Xem đăng ký Mentee");
    const row = within(screen.getByRole("button", { name: "Mentee a" }).closest("tr")!);
    expect(row.getByText("Chưa có hồ sơ")).toBeTruthy();
    expect(row.getByText("Chờ lâu")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Tìm mentee"), { target: { value: "Mentee a" } });
    click("Mentee a");
    expect(await screen.findByText("Cần sửa CV")).toBeTruthy();
    click("Đóng cửa sổ");
    click("Đóng cửa sổ");
    click("Xem đăng ký Mentee");
    expect(screen.queryByText("Mentee b")).toBeNull();
  });
});
