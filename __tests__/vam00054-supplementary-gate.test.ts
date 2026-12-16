import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/apply-gate", () => ({
  evaluateApplyGate: vi.fn()
}));
vi.mock("@/lib/supplementary-intake", () => ({ isSupplementaryMenteeOpen: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({
  getSupabaseServiceRoleClient: vi.fn(),
  getSupabaseServiceRoleEnvStatus: vi.fn(() => ({ sameAsAnonKey: false }))
}));

import { submitPilotApplication, type ApplicationRole } from "../lib/applications-create";
import { evaluateApplyGate } from "@/lib/apply-gate";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { isSupplementaryMenteeOpen } from "@/lib/supplementary-intake";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const CLOSED_MESSAGE =
  "Đơn đăng ký cho vai trò này hiện chưa được mở. Vui lòng chờ thông báo chính thức.";

function mockClient() {
  const applicationInsert = vi.fn(() => {
    const chain: Record<string, any> = {};
    chain.select = vi.fn(() => chain);
    chain.maybeSingle = vi.fn(async () => ({ data: { id: APPLICATION_ID }, error: null }));
    return chain;
  });

  const from = vi.fn((table: string) => {
    if (table === "seasons") {
      const chain: Record<string, any> = {};
      chain.select = vi.fn(() => chain);
      chain.eq = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => ({
        data: { id: "season-12", code: "UEHM-S12" },
        error: null
      }));
      return chain;
    }
    if (table === "intake_batches") {
      const chain: Record<string, any> = {};
      chain.select = vi.fn(() => chain);
      chain.eq = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => ({
        data: { id: "batch-1", code: "UEHM-S12-B1" },
        error: null
      }));
      return chain;
    }
    if (table === "applications") {
      return {
        select: vi.fn(() => {
          const chain: Record<string, any> = {};
          chain.eq = vi.fn(() => chain);
          chain.ilike = vi.fn(() => chain);
          chain.limit = vi.fn(() => chain);
          chain.order = vi.fn(() => chain);
          chain.maybeSingle = vi.fn(async () => ({ data: null, error: null }));
          return chain;
        }),
        insert: applicationInsert
      };
    }
    if (table === "people") {
      const chain: Record<string, any> = {};
      chain.select = vi.fn(() => chain);
      chain.ilike = vi.fn(() => chain);
      chain.limit = vi.fn(() => chain);
      chain.order = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => ({ data: null, error: null }));
      return chain;
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  return { client: { from }, from, applicationInsert };
}

function input(role: ApplicationRole, overrides: Record<string, unknown> = {}) {
  return {
    role,
    seasonCode: "UEHM-S12",
    intakeBatchCode: "UEHM-S12-B1",
    fullName: `${role} Test`,
    emailPrimary: `${role}@example.com`,
    phonePrimary: "0900000000",
    consentDataStorage: true,
    rawPayload: {},
    ...overrides
  } as Parameters<typeof submitPilotApplication>[0];
}

function gateOpen() {
  vi.mocked(evaluateApplyGate).mockResolvedValue({ status: "open", state: "open" } as never);
}

function gateClosed(code = "state_closed") {
  vi.mocked(evaluateApplyGate).mockResolvedValue({
    status: "closed",
    state: "closed",
    reason: "closed",
    code
  } as never);
}

describe("VAM00054 — cổng link đăng ký mentee bổ sung", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("đóng link bổ sung: từ chối trước mọi truy vấn, kể cả khi form chính đang mở", async () => {
    const { client, from, applicationInsert } = mockClient();
    vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(client as never);
    gateOpen();
    vi.mocked(isSupplementaryMenteeOpen).mockResolvedValue(false);

    const result = await submitPilotApplication(input("mentee", { supplementary: true }));

    expect(result).toEqual({ ok: false, code: "validation", message: CLOSED_MESSAGE });
    expect(from).not.toHaveBeenCalled();
    expect(applicationInsert).not.toHaveBeenCalled();
    expect(evaluateApplyGate).not.toHaveBeenCalled();
  });

  it("link bổ sung chỉ cho mentee: mentor bị từ chối dù công tắc mở", async () => {
    const { client, from } = mockClient();
    vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(client as never);
    vi.mocked(isSupplementaryMenteeOpen).mockResolvedValue(true);

    const result = await submitPilotApplication(input("mentor", { supplementary: true }));

    expect(result).toEqual({ ok: false, code: "validation", message: CLOSED_MESSAGE });
    expect(from).not.toHaveBeenCalled();
  });

  it("mở link bổ sung: qua cổng dù form chính đóng, rồi đi tiếp các kiểm tra chung", async () => {
    const { client, from } = mockClient();
    vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(client as never);
    gateClosed();
    vi.mocked(isSupplementaryMenteeOpen).mockResolvedValue(true);

    await submitPilotApplication(input("mentee", { supplementary: true })).catch(() => null);

    expect(evaluateApplyGate).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledWith("seasons");
    expect(from).toHaveBeenCalledWith("applications");
  });

  it("form chính không đổi: không đọc công tắc bổ sung, đóng vẫn là đóng", async () => {
    const { client, from } = mockClient();
    vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(client as never);
    gateClosed();
    vi.mocked(isSupplementaryMenteeOpen).mockResolvedValue(true);

    const result = await submitPilotApplication(input("mentee"));

    expect(result).toEqual({ ok: false, code: "validation", message: CLOSED_MESSAGE });
    expect(isSupplementaryMenteeOpen).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
});
