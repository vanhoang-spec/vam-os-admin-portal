/**
 * VAM00053 đợt 1: quét hồ sơ mentee bằng AI — chạy hoàn toàn bằng bản giả, không gọi DeepSeek.
 */
import { describe, expect, it, vi } from "vitest";
import {
  NEED_CATEGORIES,
  SCAN_LIMITS,
  UNCLASSIFIED,
  aggregate,
  applyTopics,
  parseLabels,
  profileToText,
  scrubPii,
  type MenteeProfileRow
} from "@/lib/mentee-needs/core";
import { runMenteeNeedsScan, type LabelInsert, type MenteeNeedsDeps, type ScanRecord } from "@/lib/mentee-needs/scan";
import { canRunAiMenteeNeeds } from "@/lib/permissions";
import type { AiMessage } from "@/lib/ai/types";

function profile(n: number, extra: Partial<MenteeProfileRow> = {}): MenteeProfileRow {
  return {
    id: `prof-${n}`,
    person_id: `person-${n}`,
    university: "Trường A",
    school_raw: null,
    major: "Marketing",
    year_of_study: "Năm 3",
    career_interest: "Muốn làm brand",
    target_industry: "FMCG",
    ...extra
  };
}

/** AI giả: xếp mọi hồ sơ vào nhóm 2 và trả một nhu cầu; lời gọi tổng hợp trả chủ đề. */
function fakeAi(calls: AiMessage[][]) {
  return vi.fn(async (messages: AiMessage[]) => {
    calls.push(messages);
    const user = messages[1].content;
    if (messages[0].content.includes("chọn chủ đề Content")) {
      return { json: { groups: [{ nhom: 2, chu_de: ["Xây thương hiệu cá nhân"] }] }, usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 } };
    }
    const aliases = user.split("\n").map((l) => l.split(":")[0]);
    return {
      json: { items: aliases.map((id) => ({ id, nhom: 2, nhu_cau: ["Học làm brand"] })) },
      usage: { promptTokens: 10, completionTokens: 3, totalTokens: 13 }
    };
  });
}

function deps(profiles: MenteeProfileRow[], existing: { source_id: string; person_id: string; category: number; needs: string[] }[] = []) {
  const calls: AiMessage[][] = [];
  const saved: LabelInsert[][] = [];
  const scans: ScanRecord[] = [];
  const d: MenteeNeedsDeps = {
    model: "deepseek-chat",
    loadProfiles: vi.fn(async () => profiles),
    loadLabels: vi.fn(async (ids: string[]) => existing.filter((e) => ids.includes(e.source_id))),
    saveLabels: vi.fn(async (rows: LabelInsert[]) => void saved.push(rows)),
    saveScan: vi.fn(async (row: ScanRecord) => void scans.push(row)),
    ai: fakeAi(calls)
  };
  return { d, calls, saved, scans };
}

const scope = { seasonId: null, seasonLabel: "Tất cả mùa", actorId: "u1" };

describe("lọc dữ liệu định danh", () => {
  it("bỏ email, SĐT, MSSV, link, tên", () => {
    const out = scrubPii("Liên hệ an.nguyen@gmail.com, 0912 345 678, MSSV 31221020123, https://fb.com/x, Nguyễn Văn An", ["Nguyễn Văn An"]);
    expect(out).not.toMatch(/@|0912|31221020123|fb\.com|Nguyễn Văn An/);
  });

  it("chỉ gửi trường mô tả ngành; không có MSSV hay họ tên", () => {
    const row = { ...profile(1), mssv: "31221020123", full_name: "Nguyễn Văn An" } as unknown as MenteeProfileRow;
    const text = profileToText(row);
    expect(text).toContain("Ngành học: Marketing");
    expect(text).not.toContain("31221020123");
    expect(text).not.toContain("Nguyễn");
  });
});

describe("đọc nhãn AI", () => {
  it("id lạ bị bỏ, nhóm ngoài 1–10 thành chưa đủ cơ sở", () => {
    const m = parseLabels({ items: [{ id: "p1", nhom: 11 }, { id: "zz", nhom: 3 }, { id: "p2", nhom: "5", nhu_cau: ["a", 1] }] }, new Set(["p1", "p2"]));
    expect(m.get("p1")?.category).toBe(UNCLASSIFIED);
    expect(m.has("zz")).toBe(false);
    expect(m.get("p2")).toEqual({ category: 5, needs: ["a"] });
  });
});

describe("tổng hợp", () => {
  it("đếm theo người, không trùng khi một người có hai hồ sơ; có đủ 10 nhóm + chưa đủ cơ sở", () => {
    const s = aggregate(
      [
        { person_id: "a", category: 5, needs: ["Học SQL"] },
        { person_id: "a", category: 5, needs: ["học sql"] },
        { person_id: "d", category: 5, needs: [] },
        { person_id: "b", category: 1, needs: [] },
        { person_id: "c", category: 0, needs: [] }
      ],
      4
    );
    expect(s.categories).toHaveLength(NEED_CATEGORIES.length + 1);
    expect(s.categories[0]).toMatchObject({ category: 5, rank: 1, count: 2, rate: 0.5 });
    expect(s.categories[0].needs).toEqual([{ text: "học sql", count: 2 }]);
    expect(s.categories.at(-1)).toMatchObject({ category: 0, count: 1, rank: null });
  });

  it("không gắn chủ đề cho nhóm không có nhu cầu thật", () => {
    const s = aggregate([{ person_id: "b", category: 1, needs: [] }], 1);
    const out = applyTopics(s, { groups: [{ nhom: 1, chu_de: ["Bịa"] }] });
    expect(out.categories.find((c) => c.category === 1)?.topics).toEqual([]);
  });
});

describe("runMenteeNeedsScan", () => {
  it("chỉ quét hồ sơ chưa gắn nhãn, lưu nhãn và một dòng lịch sử", async () => {
    const { d, calls, saved, scans } = deps([profile(1), profile(2)], [{ source_id: "prof-1", person_id: "person-1", category: 5, needs: [] }]);
    const out = await runMenteeNeedsScan(d, scope);
    expect(out.newLabeled).toBe(1);
    expect(saved).toHaveLength(1);
    expect(saved[0].map((r) => r.source_id)).toEqual(["prof-2"]);
    expect(saved[0][0]).toMatchObject({ source: "mentee_profile", person_id: "person-2", category: 2 });
    // Lời gọi nhãn không mang id thật.
    expect(calls[0][1].content).not.toContain("prof-2");
    expect(calls[0][1].content).not.toContain("person-2");
    expect(scans).toHaveLength(1);
    expect(scans[0]).toMatchObject({ new_labeled: 1, total_mentees: 2, season_id: null, prompt_tokens: 15 });
    expect(scans[0].result.categories.find((c) => c.category === 2)?.topics).toEqual(["Xây thương hiệu cá nhân"]);
  });

  it("đã quét hết thì không gọi AI gắn nhãn, không ghi nhãn", async () => {
    const { d, saved } = deps([profile(1)], [{ source_id: "prof-1", person_id: "person-1", category: 0, needs: [] }]);
    await runMenteeNeedsScan(d, scope);
    expect(d.ai).not.toHaveBeenCalled();
    expect(saved).toHaveLength(0);
    expect(d.saveScan).toHaveBeenCalledTimes(1);
  });

  it("có trần số hồ sơ mỗi lần quét", async () => {
    const many = Array.from({ length: SCAN_LIMITS.maxProfilesPerScan + 7 }, (_, i) => profile(i));
    const { d, saved } = deps(many);
    const out = await runMenteeNeedsScan(d, scope);
    expect(saved.flat()).toHaveLength(SCAN_LIMITS.maxProfilesPerScan);
    expect(out.remaining).toBe(7);
  });

  it("hồ sơ AI bỏ sót không bị lưu nhãn (lần sau quét lại)", async () => {
    const { d, saved } = deps([profile(1), profile(2)]);
    d.ai = vi.fn(async () => ({ json: { items: [{ id: "p1", nhom: 3 }] }, usage: null }));
    await runMenteeNeedsScan(d, scope);
    expect(saved[0].map((r) => r.source_id)).toEqual(["prof-1"]);
  });
});

describe("quyền", () => {
  it("chỉ Admin", () => {
    expect(canRunAiMenteeNeeds("admin")).toBe(true);
    expect(canRunAiMenteeNeeds("super_admin")).toBe(true);
    expect(canRunAiMenteeNeeds("core_team")).toBe(false);
    expect(canRunAiMenteeNeeds("support_team")).toBe(false);
    expect(canRunAiMenteeNeeds(null)).toBe(false);
  });
});
