/**
 * VAM00043: cột "Mã thành viên" ở trang Vận hành trống vì cả hai đường nạp dữ liệu
 * (RPC và đường app) đều bỏ `people.member_code`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, fakeClient } from "./support/fake-postgrest";
import { getOperationsData } from "@/lib/data";
import { getSupabaseServerClient, getSupabaseServiceRoleClient } from "@/lib/supabase-server";

const SEASON = "11111111-1111-4111-8111-111111111111";
const { rpcResult } = vi.hoisted(() => ({ rpcResult: { value: null as any } }));
const db = createFakeDb();

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: (fn: any) => fn }));
vi.mock("@/lib/supabase", () => ({ supabase: null, supabaseUrl: "https://x.test", supabaseAnonKey: "anon" }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn(), getSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: vi.fn() }));

const NOT_FOUND = { data: null, error: { code: "PGRST202", message: "not found" } };

beforeEach(() => {
  db.tables.seasons = [{ id: SEASON, code: "UEHM-S12", name: "S12" }];
  db.tables.people = [{ id: "mentee-1", full_name: "Mentee Một", email_primary: "m1@x.test", member_code: "UEHE0001" }];
  db.tables.matches = [{ id: "match-1", season_id: SEASON, status: "active", mentee_person_id: "mentee-1", mentor_person_id: null }];
  const client = fakeClient(db, { rpc: () => rpcResult.value }) as any;
  vi.mocked(getSupabaseServerClient).mockResolvedValue(client);
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(client);
});

describe("getOperationsData — mã thành viên", () => {
  it("đường RPC: RPC không trả member_code, vẫn phải có mã", async () => {
    rpcResult.value = {
      data: {
        seasons: db.tables.seasons,
        people: [{ id: "mentee-1", full_name: "Mentee Một", email_primary: "m1@x.test" }],
        mentees: [], matches: db.tables.matches, recaps: [], events: [], eventParticipations: [], kpis: {}
      },
      error: null
    };
    const data = await getOperationsData(undefined, "UEHM-S12");
    expect(data.people.data.find((p) => p.id === "mentee-1")?.member_code).toBe("UEHE0001");
  });

  it("đường app: giữ member_code khi rút gọn cột people", async () => {
    rpcResult.value = NOT_FOUND;
    const data = await getOperationsData(undefined, "UEHM-S12");
    expect(data.people.data.find((p) => p.id === "mentee-1")?.member_code).toBe("UEHE0001");
  });

  it("đường RPC: mentee có recap nhưng không thuộc cặp nào vẫn có mã", async () => {
    db.tables.people.push({ id: "mentee-2", full_name: "Mentee Hai", email_primary: "m2@x.test", member_code: "UEHE0002" });
    rpcResult.value = {
      data: {
        seasons: db.tables.seasons,
        people: [{ id: "mentee-2", full_name: "Mentee Hai", email_primary: "m2@x.test" }],
        mentees: [], matches: [], recaps: [{ id: "r-1", season_id: SEASON, mentee_person_id: "mentee-2" }],
        events: [], eventParticipations: [], kpis: {}
      },
      error: null
    };
    const data = await getOperationsData(undefined, "UEHM-S12");
    expect(data.people.data.find((p) => p.id === "mentee-2")?.member_code).toBe("UEHE0002");
  });
});
