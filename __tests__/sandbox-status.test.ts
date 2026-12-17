/** VAM00058 đợt 2 — khu thử chỉ bật khi đủ mọi lớp DB. */
import { describe, expect, it } from "vitest";
import { evaluateSandboxStatus } from "@/lib/sandbox-status-core";

const FULL = { version: 2, capable: ["people", "matches", "person_season_memberships", "outbound_emails", "admin_audit_log"], unguarded: [], mentor_person_id: "m1" };

describe("evaluateSandboxStatus", () => {
  it("đủ lớp → bật", () => {
    expect(evaluateSandboxStatus(FULL)).toMatchObject({ ready: true, mentorPersonId: "m1" });
  });
  it("thiếu bất kỳ lớp nào → tắt", () => {
    for (const raw of [
      null,
      "lỗi",
      { ...FULL, version: 1 },
      { ...FULL, unguarded: ["bang_moi"] },
      { ...FULL, capable: ["people"] },
      { ...FULL, mentor_person_id: null }
    ]) {
      expect(evaluateSandboxStatus(raw).ready).toBe(false);
    }
  });
});
