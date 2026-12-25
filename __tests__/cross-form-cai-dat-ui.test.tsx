// @vitest-environment jsdom
/** Trình tạo form: phần "Đăng ký Cross Mentoring" (VAM00061 giai đoạn 2). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MENTOR_FIELDS } from "./support/cross-forms";

const save = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/forms/actions", () => ({
  saveCustomFormAction: save, setCustomFormStatusAction: vi.fn(), createEventForFormAction: vi.fn(),
  sendCustomFormMentorTestAction: vi.fn(), sendCustomFormReceiptTestAction: vi.fn(), requestFormImageUploadAction: vi.fn()
}));

import { FormBuilder, type BuilderForm } from "@/app/forms/[id]/form-builder";

const SEASON = "11111111-2222-4333-8444-000000000012";
const form = (over: Partial<BuilderForm> = {}): BuilderForm => ({
  id: "form-1", publicCode: "a1b2c3d4e5f6", title: "Form", description: "", programId: null, status: "draft", opensAt: null, closesAt: null, thankYou: "",
  onePerEmail: true, autoReply: false, autoReplySubject: "", autoReplyBody: "", mentorForward: false, mentorForwardSubject: "", mentorForwardBody: "",
  fields: MENTOR_FIELDS, eventId: null, registrationLimit: null, requireKnownPerson: false, themeColor: null, bannerPath: null, logoPath: null, logoPosition: "left", ...over
});
const show = (over: Partial<BuilderForm> = {}, canCross = true, responseCount = 0) =>
  render(<FormBuilder form={form(over)} programs={[]} seasons={[{ id: SEASON, name: "Mùa 12" }]} canCross={canCross} responseCount={responseCount} publicUrl="https://example.test/f/x" />);

beforeEach(() => save.mockReset().mockResolvedValue({ ok: true, message: "Đã lưu form." }));
afterEach(cleanup);

describe("cài đặt Cross Mentoring", () => {
  it("chọn vai, mùa, tích ô khớp rồi lưu: gửi đủ cấu hình", async () => {
    show();
    expect(screen.queryByTestId("cross-match")).toBeNull();
    fireEvent.change(screen.getByTestId("cross-role"), { target: { value: "mentor" } });
    fireEvent.change(screen.getByTestId("cross-season"), { target: { value: SEASON } });
    fireEvent.click(screen.getByTestId("cross-match"));
    expect(screen.queryByTestId("known-person")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Lưu form/ }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][1]).toMatchObject({ crossRole: "mentor", crossSeasonId: SEASON, crossMatchProfile: true, crossMap: { gender: "f_wwldjfgz" } });
  });

  it("đã có câu trả lời: khóa vai và mùa, ô khớp vẫn đổi được", () => {
    show({ cross: { role: "mentor", seasonId: SEASON, matchProfile: false, map: {} } }, true, 3);
    expect((screen.getByTestId("cross-role") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("cross-season") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("cross-match") as HTMLInputElement).disabled).toBe(false);
  });

  it("vai khác không thấy phần này ở form thường", () => {
    show({}, false);
    expect(screen.queryByTestId("cross-settings")).toBeNull();
    expect(screen.getByTestId("known-person")).toBeTruthy();
  });
});
