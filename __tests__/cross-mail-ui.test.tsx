// @vitest-environment jsdom
/** Cửa sổ gửi mail Cross Mentoring: không gì được gửi trước khi xác nhận, và gửi đúng người đang tick. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { board, group, mentee } from "./support/cross-board";
import { mailGroup, mailRecipient } from "./support/cross-mail";

const actions = vi.hoisted(() => ({
  saveCrossGroupAction: vi.fn(), deleteCrossGroupAction: vi.fn(), cancelCrossGroupAction: vi.fn(), saveCrossFieldsAction: vi.fn(),
  setCrossFormOpenAction: vi.fn(), loadCrossAnswersAction: vi.fn(), loadCrossHistoryAction: vi.fn(),
  loadCrossMailDraftAction: vi.fn(), saveCrossMailTemplateAction: vi.fn(), sendCrossGroupMailsAction: vi.fn()
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/cross-mentoring", () => actions);

import { CrossMentoringClient } from "@/app/operations/cross-mentoring/cross-client";

const texts = { mentee: { subject: "Mentee {{ma_nhom}}", body: "Chào {{ho_ten}}" }, mentor: { subject: "Mentor {{ma_nhom}}", body: "Gửi {{xung_ho}} {{ho_ten}}" } };
const show = (over: Parameters<typeof board>[0], admin = false) =>
  render(<CrossMentoringClient seasonId="s12" board={board(over)} access={{ canOverrideQuota: admin, canEditFields: admin }} nowMs={Date.parse("2026-12-26T03:00:00Z")} />);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const draft = (...groups: ReturnType<typeof mailGroup>[]) => actions.loadCrossMailDraftAction.mockResolvedValue({ ok: true, data: { texts, versions: { mentee: 0, mentor: 2 }, groups, room: 100 } });
const finalized = [group("1", { status: "finalized" }), group("2", { status: "finalized" }), group("3")];

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset().mockResolvedValue({ ok: true, message: "Xong.", data: [] });
  actions.sendCrossGroupMailsAction.mockImplementation(async (i) => ({ ok: true, message: `Xong ${i.groupId}`, sent: i.recipients.length, failed: [], stop: false }));
});
afterEach(cleanup);

describe("gửi nhiều nhóm", () => {
  it("chỉ nhóm Đã chốt tick được; xem trước, xác nhận rồi mới gửi, mỗi nhóm một lần", async () => {
    draft(mailGroup("1", ["a"]), mailGroup("2", ["b"]));
    show({ groups: finalized });
    expect(screen.queryByLabelText("Chọn nhóm UEHCRM0003 để gửi mail")).toBeNull();
    fireEvent.click(screen.getByLabelText("Chọn mọi nhóm Đã chốt đang hiện"));
    click("Gửi mail các nhóm đã chọn (2)");
    await screen.findByText("Mentee UEHCRM0001");
    expect(actions.loadCrossMailDraftAction).toHaveBeenCalledWith("s12", expect.arrayContaining(["1", "2"]));
    click("Gửi 4 mail");
    expect(actions.sendCrossGroupMailsAction).not.toHaveBeenCalled();
    const confirm = screen.getByRole("button", { name: "Xác nhận gửi" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText("Kết quả gửi mail");
    expect(actions.sendCrossGroupMailsAction.mock.calls.map(([i]) => i.groupId)).toEqual(["1", "2"]);
    expect(actions.sendCrossGroupMailsAction.mock.calls[0][0]).toEqual({
      seasonId: "s12", groupId: "1", version: "v1", texts,
      recipients: [{ role: "mentee", registrationId: "a", expectedSent: null }, { role: "mentor", registrationId: "r", expectedSent: null }]
    });
  });

  it("lỗi chung thì dừng, không gửi nhóm sau; hiện tên người lỗi", async () => {
    draft(mailGroup("1", ["a"]), mailGroup("2", ["b"]));
    actions.sendCrossGroupMailsAction.mockResolvedValue({ ok: false, message: "UEHCRM0001: đã gửi 1/2 mail.", sent: 1, failed: [{ role: "mentee", name: "Mentee a", reason: "Chạm trần." }], stop: true });
    show({ groups: finalized });
    fireEvent.click(screen.getByLabelText("Chọn mọi nhóm Đã chốt đang hiện"));
    click("Gửi mail các nhóm đã chọn (2)");
    await screen.findByText("Mentee UEHCRM0001");
    click("Gửi 4 mail");
    click("Xác nhận gửi");
    await screen.findByText("Lỗi: Mentee Mentee a. Chạm trần.");
    expect(screen.getByText("Đã dừng, còn 1 nhóm chưa gửi.")).toBeTruthy();
    expect(actions.sendCrossGroupMailsAction).toHaveBeenCalledTimes(1);
  });
});

describe("một nhóm", () => {
  it("gửi lại: chỉ tick sẵn người lỗi; sửa nội dung thì xem trước và thư gửi đổi theo", async () => {
    draft(mailGroup("1", ["a", "b"], { recipients: [mailRecipient("mentee", "a", { lastSentId: "m1", lastSentAt: "2026-12-25T03:00:00Z" }), mailRecipient("mentee", "b", { lastError: "Hộp thư hỏng" }), mailRecipient("mentor", "r", { lastSentId: "m2", lastSentAt: "2026-12-25T03:00:00Z" })] }));
    show({ groups: [group("1", { status: "finalized", mailStarted: true })] });
    expect(screen.getByText("Còn người chưa có mail")).toBeTruthy();
    click("Gửi lại mail");
    await screen.findByText("Lần trước lỗi: Hộp thư hỏng");
    click("Sửa nội dung");
    fireEvent.change(screen.getByLabelText("Nội dung mail Mentee"), { target: { value: "Bản sửa cho {{ho_ten}}" } });
    expect(screen.getByTitle("Nội dung mail").getAttribute("srcdoc")).toContain("Bản sửa cho Mentee b");
    click("Gửi 1 mail");
    click("Xác nhận gửi");
    await waitFor(() => expect(actions.sendCrossGroupMailsAction).toHaveBeenCalledTimes(1));
    expect(actions.sendCrossGroupMailsAction.mock.calls[0][0]).toMatchObject({ texts: { mentee: { body: "Bản sửa cho {{ho_ten}}" }, mentor: texts.mentor }, recipients: [{ registrationId: "b" }] });
  });

  it("lần trước không rõ kết quả: không tick sẵn, có cảnh báo; tự tick thì xác nhận nhắc lại", async () => {
    draft(mailGroup("1", ["a", "b"], { recipients: [mailRecipient("mentee", "a", { uncertain: true, guardId: "m1", lastError: "Không rõ" }), mailRecipient("mentee", "b"), mailRecipient("mentor", "r", { lastSentId: "m2" })] }));
    show({ groups: [group("1", { status: "finalized", mailStarted: true })] });
    click("Gửi lại mail");
    await screen.findByText(/Lần gửi trước không rõ kết quả, mail có thể đã tới/);
    const box = screen.getByLabelText("Gửi cho Mentee Mentee a") as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    click("Gửi 2 mail");
    expect(screen.getByText(/Có 1 người mà lần gửi trước không rõ kết quả/)).toBeTruthy();
    click("Xác nhận gửi");
    await waitFor(() => expect(actions.sendCrossGroupMailsAction).toHaveBeenCalled());
    expect(actions.sendCrossGroupMailsAction.mock.calls[0][0].recipients).toEqual([{ role: "mentee", registrationId: "a", expectedSent: "m1" }, { role: "mentee", registrationId: "b", expectedSent: null }]);
  });

  it("còn chỗ [BTC điền]: không tới được bước xác nhận", async () => {
    actions.loadCrossMailDraftAction.mockResolvedValue({ ok: true, data: { texts: { ...texts, mentor: { subject: "x", body: "hotline: [BTC điền tên và số hotline]" } }, versions: { mentee: 0, mentor: 0 }, groups: [mailGroup("1", ["a"])], room: 100 } });
    show({ groups: finalized.slice(0, 1) });
    click("Gửi mail");
    await screen.findByText("Mentee UEHCRM0001");
    click("Gửi 2 mail");
    expect(screen.getByRole("alert").textContent).toContain("BTC điền");
    expect(screen.queryByRole("button", { name: "Xác nhận gửi" })).toBeNull();
  });

  it("đổi thành viên nhóm đã gửi mail: hỏi gửi, tick sẵn người mới và Mentor", async () => {
    draft(mailGroup("1", ["a", "c"], { status: "sent", recipients: [mailRecipient("mentee", "a", { lastSentId: "m1" }), mailRecipient("mentee", "c"), mailRecipient("mentor", "r", { lastSentId: "m2" })] }));
    show({ groups: [group("1", { status: "sent", mailStarted: true, memberIds: ["a"] })], mentees: [mentee("a", { groupId: "1" }), mentee("c")] });
    click("Sửa thành viên");
    click("Thêm mentee");
    fireEvent.click(screen.getByLabelText("Chọn Mentee c"));
    click("Lưu thay đổi");
    fireEvent.click(await screen.findByRole("button", { name: "Xem trước và gửi" }));
    await screen.findByText("Mentee UEHCRM0001");
    click("Gửi 2 mail");
    expect(screen.getByText(/1 người đã nhận mail trước đây/)).toBeTruthy();
    click("Xác nhận gửi");
    await waitFor(() => expect(actions.sendCrossGroupMailsAction).toHaveBeenCalled());
    expect(actions.sendCrossGroupMailsAction.mock.calls[0][0].recipients).toEqual([{ role: "mentee", registrationId: "c", expectedSent: null }, { role: "mentor", registrationId: "r", expectedSent: "m2" }]);
  });
});

describe("mẫu mail", () => {
  it("Core Team không thấy; Admin lưu đúng mẫu đã sửa kèm phiên bản đang thấy", async () => {
    show({});
    expect(screen.queryByRole("button", { name: "Mẫu mail" })).toBeNull();
    cleanup();
    draft();
    show({}, true);
    click("Mẫu mail");
    fireEvent.click(await screen.findByRole("button", { name: "Mail Mentor" }));
    fireEvent.change(screen.getByLabelText("Tiêu đề mail Mentor"), { target: { value: "Mới" } });
    click("Lưu mẫu");
    await waitFor(() => expect(actions.saveCrossMailTemplateAction).toHaveBeenCalledTimes(1));
    expect(actions.saveCrossMailTemplateAction).toHaveBeenCalledWith("s12", "mentor", { subject: "Mới", body: texts.mentor.body }, 2);
  });
});
