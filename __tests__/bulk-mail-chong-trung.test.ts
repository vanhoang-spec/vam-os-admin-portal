/**
 * VAM00068: hai yêu cầu "Bắt đầu gửi" giống hệt nhau chỉ mở MỘT lô.
 * Bản giả database giữ đúng một thứ quan trọng: khoá chính của email_batches (23505 khi trùng id).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseServiceRoleClient: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendTemplatedEmail: vi.fn() }));

import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { KHUNG_CHONG_TRUNG_MS, LO_TRUNG_MESSAGE } from "@/lib/bulk-mail-chong-trung";
import { createCustomEmailBatch, createEmailBatch } from "@/lib/bulk-mail";
import type { BulkRecipient } from "@/lib/bulk-mail-core";

type Row = Record<string, any>;
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function db(options: { readError?: boolean } = {}) {
  const batches: Row[] = [];
  const frozen: Row[] = [];
  const client = {
    from: (table: string) => ({
      select: () => ({
        in: async (_column: string, ids: string[]) => {
          await tick();
          if (options.readError) return { data: null, error: { message: "boom" } };
          return { data: batches.filter((row) => ids.includes(row.id)), error: null };
        }
      }),
      insert: (payload: Row | Row[]) => {
        if (table === "email_batch_recipients") {
          frozen.push(...(payload as Row[]));
          return Promise.resolve({ error: null });
        }
        return {
          select: () => ({
            single: async () => {
              await tick();
              const row = { id: crypto.randomUUID(), ...(payload as Row) };
              if (batches.some((item) => item.id === row.id)) return { data: null, error: { code: "23505" } };
              batches.push(row);
              return { data: row, error: null };
            }
          })
        };
      }
    })
  };
  vi.mocked(getSupabaseServiceRoleClient).mockReturnValue(client as never);
  return { batches, frozen };
}

const person = (n: number): BulkRecipient => ({
  personId: "", fullName: `Khách ${n}`, email: `k${n}@example.org`, role: "external", relationTable: "external"
});
const base = {
  seasonId: "s1", kind: "general_announcement" as const, templateId: "t1", note: "n", actorAdminUserId: "a1",
  recipients: [person(1), person(2)], noiDungLuot: ["Tiêu đề", "Nội dung", null, []] as unknown[]
};
const START = 1_800_000_000_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("VAM00068: không mở hai lô giống hệt", () => {
  it("hai yêu cầu song song: một lô, danh sách chốt một lần, yêu cầu kia báo rõ", async () => {
    const store = db();
    const results = await Promise.all([createCustomEmailBatch(base), createCustomEmailBatch(base)]);
    expect(store.batches).toHaveLength(1);
    expect(store.batches[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(store.frozen).toHaveLength(2);
    expect(results.filter((item) => item.batch)).toHaveLength(1);
    expect(results.find((item) => !item.batch)?.error).toBe(LO_TRUNG_MESSAGE);
  });

  it("yêu cầu thứ hai tới sau vài giây, kể cả khi vừa sang khung mới, hoặc lô đầu đã gửi xong", async () => {
    const store = db();
    vi.setSystemTime((Math.floor(START / KHUNG_CHONG_TRUNG_MS) + 1) * KHUNG_CHONG_TRUNG_MS - 1000);
    await createCustomEmailBatch(base);
    store.batches[0].status = "completed";
    vi.setSystemTime(Date.now() + 2300);
    expect((await createCustomEmailBatch({ ...base, recipients: [person(2), person(1)] })).error).toBe(LO_TRUNG_MESSAGE);
    expect(store.batches).toHaveLength(1);
  });

  it("gửi lại có chủ ý sau 10 phút vẫn được", async () => {
    const store = db();
    await createCustomEmailBatch(base);
    vi.setSystemTime(START + 2 * KHUNG_CHONG_TRUNG_MS);
    expect((await createCustomEmailBatch(base)).error).toBeNull();
    expect(store.batches).toHaveLength(2);
  });

  it.each([
    ["người nhận khác (chia lô hợp lệ)", { recipients: [person(3), person(4)] }],
    ["mẫu khác", { templateId: "t2" }],
    ["chữ của mẫu đã sửa", { noiDungLuot: ["Tiêu đề", "Nội dung đã sửa", null, []] }],
    ["tệp kèm khác", { noiDungLuot: ["Tiêu đề", "Nội dung", null, [["a.pdf", 10]]] }]
  ])("%s: mở lô mới ngay", async (_name, change) => {
    const store = db();
    await createCustomEmailBatch(base);
    expect((await createCustomEmailBatch({ ...base, ...change })).error).toBeNull();
    expect(store.batches).toHaveLength(2);
  });

  it("lô đầu đóng vì lỗi thì thử lại ngay được", async () => {
    const store = db();
    await createCustomEmailBatch(base);
    store.batches[0].status = "failed";
    expect((await createCustomEmailBatch(base)).error).toBeNull();
    expect(store.batches).toHaveLength(2);
  });

  it("nhóm cố định cũng được chặn", async () => {
    const store = db();
    const input = {
      seasonId: "s1", kind: "general_announcement" as const, templateId: "t1", audience: "mentee" as const,
      requestedCount: 2, note: "n", actorAdminUserId: "a1", luotGui: { noiDung: base.noiDungLuot, recipients: base.recipients }
    };
    await Promise.all([createEmailBatch(input), createEmailBatch(input)]);
    expect(store.batches).toHaveLength(1);
  });

  it("không tra được lô vừa mở thì không mở lô", async () => {
    const store = db({ readError: true });
    expect((await createCustomEmailBatch(base)).batch).toBeNull();
    expect(store.batches).toHaveLength(0);
  });
});
