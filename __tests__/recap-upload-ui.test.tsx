// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const action = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/recap-upload", () => ({ recapUploadAction: action }));
vi.mock("react-dom", async (original) => {
  const { useState } = await import("react");
  return {
    ...(await original<typeof import("react-dom")>()),
    // react-dom bản npm không có useFormState; Next dùng bản kèm theo của nó.
    useFormState: (fn: any, initial: any) => {
      const [state, setState] = useState(initial);
      return [state, (data: FormData) => void fn(state, data).then(setState)];
    }
  };
});
import { RecapUploadForm } from "@/app/recaps/create/recap-upload";

afterEach(cleanup);

it("xem trước rồi xác nhận: gửi đúng intent, mã xem trước và dòng được giữ", async () => {
  const base = { menteeCode: "ME01", mentorName: "A", menteeName: "B", link: "https://facebook.com/1", postedDate: "2026-11-15", warnings: [], errors: [], duplicates: [], defaultKeep: true, valid: true, keepValue: "" };
  action.mockResolvedValueOnce({
    ok: true, message: "Đã đọc", stage: "preview", fingerprint: "f", previewToken: "t",
    summary: { total: 3, validCount: 2, invalidCount: 1, duplicateCount: 1 },
    rows: [
      { ...base, excelRow: 2 },
      { ...base, excelRow: 3, valid: false, errors: ["Thiếu Mã code Mentee"] },
      { ...base, excelRow: 4, defaultKeep: false, keepValue: "4:r1", duplicates: [{ kind: "db", recapId: "r1", reason: "link", link: "x", date: "2026-11-01" }] }
    ]
  });
  action.mockResolvedValueOnce({ ok: true, message: "Đã ghi 2 recap.", stage: "done" });
  render(<RecapUploadForm seasons={[{ id: "s", code: "S12", name: null, program_id: null }]} defaultSeasonCode="S12" />);
  fireEvent.click(screen.getByText("Xem trước"));
  await screen.findByTestId("recap-upload-planned");
  expect(action.mock.calls[0][1].get("intent")).toBe("preview");
  expect(screen.getByTestId("recap-upload-planned").textContent).toBe("1");
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByTestId("recap-upload-planned").textContent).toBe("2");
  fireEvent.click(screen.getByText("Xác nhận ghi"));
  await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
  const sent = action.mock.calls[1][1];
  expect([sent.get("intent"), sent.get("preview_token"), sent.get("fingerprint"), sent.getAll("keep")]).toEqual(["confirm", "t", "f", ["4:r1"]]);
  await screen.findByText("Đã ghi 2 recap.");
});
