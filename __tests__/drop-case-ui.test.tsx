// @vitest-environment jsdom
/** VAM00066: khung Drop Case, thẻ công việc, và phép lọc / xếp thuần. */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ketQua = vi.hoisted(() => new Map<unknown, unknown>());
// react-dom 18.3.1 ngoài Next không có hai hook này; Next mang bản có sẵn.
vi.mock("react-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-dom")>()),
  useFormState: (action: unknown, initial: unknown) => [ketQua.get(action) ?? initial, () => {}],
  useFormStatus: () => ({ pending: false })
}));
vi.mock("@/app/actions/drop-case", () => ({
  taoDropCaseAction: vi.fn(), capNhatDropCaseAction: vi.fn(), dongDropCaseAction: vi.fn(), doiViecDropCaseAction: vi.fn(), ghiLienHeDropCaseAction: vi.fn()
}));

import { DropCasePanel } from "@/components/drop-case-panel";
import { MyWorkDropCasesCard } from "@/components/my-work-drop-cases-card";
import { KET_QUA_CASE, LOC_CHUA_GIAO, LOC_CHUA_TAO, locTheoCase, tomTatCase, type DropCase } from "@/lib/drop-case-core";
import { taoDropCaseAction } from "@/app/actions/drop-case";
import { MENTORING_ISSUE_OPTIONS } from "@/lib/mentoring-issue-options";

afterEach(() => {
  cleanup();
  ketQua.clear();
});
const c = (them: Partial<DropCase> = {}): DropCase => ({
  id: "c1", matchId: "m1", seasonId: "s1", benDrop: "mentee", trangThai: "dang_xu_ly", phuTrach: "a1", phuTrachTen: "Vy", han: null, viec: "can_lam",
  ketQua: null, ketQuaKhac: null, taoLuc: "2027-01-01T00:00:00Z", dongLuc: null, capNhatLuc: "2027-01-01T00:00:00Z", ...them
});
const panel = (dropCase: DropCase | null, them = {}) =>
  render(
    <DropCasePanel matchId="m1" seasonId="s1" daDung dropCase={dropCase ? tomTatCase(dropCase, []) : null} notes={[]} nguoi={[{ id: "a2", ten: "Hà" }]} nguoiLienHe={[{ id: "p1", ten: "Mentee Bình" }]} adminId="a2" duocSua {...them} />
  );

describe("khung Drop Case", () => {
  it("danh sách kết quả = nhóm lý do của form Báo ban tổ chức; chọn Lý do khác mới hiện ô chữ", () => {
    panel(c());
    const form = within(screen.getByRole("form", { name: "Đóng Drop Case" }));
    const select = form.getByLabelText("Kết quả xử lý cuối cùng") as HTMLSelectElement;
    expect(Array.from(select.options).map((x) => x.value)).toEqual(["", ...MENTORING_ISSUE_OPTIONS.map((x) => x.ma)]);
    expect(KET_QUA_CASE.at(-1)?.nhan).toBe("Lý do khác");
    fireEvent.change(select, { target: { value: "qua_ban" } });
    expect(form.queryByLabelText("Ghi rõ lý do khác")).toBeNull();
    fireEvent.change(select, { target: { value: "noi_dung_khac" } });
    expect(form.getByLabelText("Ghi rõ lý do khác")).toBeTruthy();
  });

  it("người phụ trách không còn trong danh sách vẫn được giữ ở ô chọn", () => {
    panel(c());
    const form = within(screen.getByRole("form", { name: "Cập nhật Drop Case" }));
    expect((form.getByLabelText("Người phụ trách") as HTMLSelectElement).value).toBe("a1");
  });

  it("chưa có case thì chỉ có form tạo; không được sửa thì không có form nào", () => {
    panel(null);
    expect(screen.getAllByRole("form").map((f) => f.getAttribute("aria-label"))).toEqual(["Tạo Drop Case"]);
    cleanup();
    panel(c(), { duocSua: false });
    expect(screen.queryAllByRole("form")).toEqual([]);
  });

  it("tạo xong form biến mất nhưng câu báo chưa gửi được thư vẫn còn", () => {
    ketQua.set(taoDropCaseAction, { ok: true, message: "Chưa gửi được thư" });
    panel(c());
    expect(screen.getByRole("status").textContent).toBe("Chưa gửi được thư");
  });

  it("case đã đóng: không còn form đóng, có nút mở lại", () => {
    panel(c({ trangThai: "da_dong", viec: "hoan_tat", ketQua: "qua_ban", dongLuc: "2027-01-02T00:00:00Z" }));
    expect(screen.queryByRole("form", { name: "Đóng Drop Case" })).toBeNull();
    expect(screen.getByRole("button", { name: /Mở lại case/ })).toBeTruthy();
  });
});

describe("Công việc của tôi", () => {
  it("quá hạn đứng đầu, hoàn tất đứng cuối và không còn nút đổi việc", () => {
    const viec = (id: string, mentor: string, them: Partial<DropCase>) => ({ ...c({ id, matchId: id, ...them }), mentor, mentee: "X" });
    render(
      <MyWorkDropCasesCard
        homNay="2027-01-05"
        items={[
          viec("1", "Xong", { viec: "hoan_tat", trangThai: "da_dong", han: "2027-01-01" }),
          viec("2", "Đúng hạn", { han: "2027-01-05" }),
          viec("3", "Trễ", { han: "2027-01-04" })
        ]}
      />
    );
    const dong = screen.getAllByRole("listitem");
    expect(dong.map((d) => /Mentor (.+?) –/.exec(d.textContent ?? "")?.[1])).toEqual(["Trễ", "Đúng hạn", "Xong"]);
    expect(dong.map((d) => d.textContent?.includes("Quá hạn"))).toEqual([true, false, false]);
    expect(within(dong[2]).queryByRole("button")).toBeNull();
  });
});

it("lọc danh sách cặp dừng theo trạng thái xử lý và người phụ trách", () => {
  const rows = [{ id: "m1" }, { id: "m2" }, { id: "m3" }];
  const cases = new Map([["m1", c()], ["m2", c({ matchId: "m2", phuTrach: null, trangThai: "chua_lien_he" })]]);
  const loc = (trangThai: string, phuTrach: string) => locTheoCase(rows, cases, { trangThai, phuTrach }).map((r) => r.id);
  expect(loc("", "")).toEqual(["m1", "m2", "m3"]);
  expect(loc(LOC_CHUA_TAO, "")).toEqual(["m3"]);
  expect(loc("dang_xu_ly", "")).toEqual(["m1"]);
  expect(loc("", "a1")).toEqual(["m1"]);
  expect(loc("", LOC_CHUA_GIAO)).toEqual(["m2"]);
});
