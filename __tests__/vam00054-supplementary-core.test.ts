import { describe, expect, it } from "vitest";
import {
  canToggleSupplementaryForm,
  intakeChannelLabel,
  parseSupplementaryState,
  SUPPLEMENTARY_STATE_TEXT_KEY
} from "../lib/supplementary-intake-core";

describe("VAM00054 — lõi link bổ sung", () => {
  it("chỉ 'open' là mở; mọi giá trị khác / thiếu = đóng", () => {
    expect(parseSupplementaryState("open")).toBe("open");
    expect(parseSupplementaryState(" open ")).toBe("open");
    for (const v of [undefined, null, "", "closed", "OPEN", "pilot", 1]) {
      expect(parseSupplementaryState(v)).toBe("closed");
    }
  });

  it("khoá trạng thái hợp CHECK của application_form_texts", () => {
    expect(SUPPLEMENTARY_STATE_TEXT_KEY).toMatch(/^[a-z][a-z0-9_.]{2,79}$/);
  });

  it("quyền bật/tắt: Super Admin, hoặc Admin + full_access", () => {
    expect(canToggleSupplementaryForm("super_admin", null)).toBe(true);
    expect(canToggleSupplementaryForm("admin", "full_access")).toBe(true);
    expect(canToggleSupplementaryForm("admin", "operations")).toBe(false);
    expect(canToggleSupplementaryForm("core_team", "full_access")).toBe(false);
    expect(canToggleSupplementaryForm(null, "full_access")).toBe(false);
  });

  it("nhãn nguồn chỉ hiện cho hồ sơ bổ sung", () => {
    expect(intakeChannelLabel({ intake_channel: "bo_sung" })).toBe("Đợt bổ sung");
    expect(intakeChannelLabel({})).toBeNull();
    expect(intakeChannelLabel(null)).toBeNull();
  });
});
