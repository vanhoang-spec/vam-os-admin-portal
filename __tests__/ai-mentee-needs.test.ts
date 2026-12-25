/**
 * VAM00053 / 00062 / 00063: phân tích nhu cầu mentee — chạy hoàn toàn bằng bản giả, không gọi DeepSeek.
 * Mọi tên / số trong file này là bịa.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  NEED_CATEGORIES,
  PROFILE_SOURCE,
  RECAP_SOURCE,
  SCAN_LIMITS,
  contentHash,
  groupEvidence,
  parseInsights,
  parseSignals,
  recapContent,
  type Evidence,
  type MenteeProfileRow,
  type RecapRow,
  type SourceLabel
} from "@/lib/mentee-needs/core";
import { buildScrubber } from "@/lib/mentee-needs/pii";
import { runMenteeNeedsScan, type MenteeNeedsDeps, type SourceData } from "@/lib/mentee-needs/scan";
import { canRunAiMenteeNeeds } from "@/lib/permissions";
import type { AiMessage } from "@/lib/ai/types";

const LONG = " Hôm nay em học cách trình bày dự án phân tích dữ liệu trong CV và cách chuẩn bị phỏng vấn thực tập.";

function profile(n: number, extra: Partial<MenteeProfileRow> = {}): MenteeProfileRow {
  return {
    id: `prof-${n}`,
    person_id: `person-${n}`,
    major: "Marketing",
    career_interest: null,
    target_industry: null,
    answers: { current_difficulty_text: "Chưa biết làm portfolio" },
    ...extra
  };
}

function recap(n: number, extra: Partial<RecapRow> = {}): RecapRow {
  return {
    id: `recap-${n}`,
    season_id: "s12",
    mentee_person_id: `person-${n}`,
    mentor_person_id: "mentor-1",
    meeting_date: "2026-12-01",
    status: "submitted",
    post_content: `Buổi ${n}.${LONG}`,
    recap_note: null,
    ...extra
  };
}

function label(source: SourceLabel["source"], id: string, person: string, extra: Partial<SourceLabel> = {}): SourceLabel {
  return {
    source,
    source_id: id,
    person_id: person,
    season_id: source === RECAP_SOURCE ? "s12" : null,
    content_hash: "h",
    signals: [{ text: `tín hiệu ${id}`, kind: "quan_tam", groups: [5] }],
    analysis_version: 2,
    source_state: "active",
    edit_count: 0,
    removed_at: null,
    ...extra
  };
}

const recapLabel = (r: RecapRow, extra: Partial<SourceLabel> = {}) =>
  label(RECAP_SOURCE, r.id, r.mentee_person_id ?? "", { content_hash: contentHash(recapContent(r) ?? ""), ...extra });

const isInsightCall = (m: AiMessage[]) => m[0].content.includes("thành tối đa");

function setup(data: Partial<SourceData>) {
  const calls: AiMessage[][] = [];
  const ai = vi.fn(async (messages: AiMessage[]) => {
    calls.push(messages);
    const user = messages[1].content;
    if (isInsightCall(messages)) {
      const n = user.split("\n").length;
      return {
        json: { insight: [{ noi_dung: "Vướng portfolio", can_cu: Array.from({ length: n }, (_, i) => i + 1), chu_de: [{ ten: "Portfolio từ con số 0", hinh_thuc: "workshop", ly_do: "x" }] }] },
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }
      };
    }
    const ids = Array.from(user.matchAll(/### (p\d+)/g)).map((m) => m[1]);
    return {
      json: { items: ids.map((id) => ({ id, tin_hieu: [{ noi_dung: "làm portfolio", loai: "kho_khan", nhom: [2, 11] }] })) },
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 }
    };
  });
  const deps = {
    loadSources: vi.fn(async () => ({ profiles: [], profileLabels: [], recaps: [], recapLabels: [], ...data })),
    loadNames: vi.fn(async () => new Map([["person-1", "Trần Thị Bưởi"], ["mentor-1", "Lê Văn Cam"]])),
    saveLabels: vi.fn(async () => {}),
    setRecapState: vi.fn(async () => {}),
    saveScan: vi.fn(async () => {}),
    ai,
    model: "gia"
  } satisfies MenteeNeedsDeps;
  const saved = () => (deps.saveLabels.mock.calls as unknown as [SourceLabel[]][]).flatMap((c) => c[0]);
  return { deps, calls, saved };
}

const scope = { seasonId: "s12", seasonLabel: "Mùa 12", actorId: "a1" };

describe("lọc định danh", () => {
  const scrub = buildScrubber(["Trần Thị Bưởi", "Lê Văn Cam", "Minh Bạch"]);

  it("bỏ email, SĐT, MSSV, link, thẻ", () => {
    const out = scrub("a.b@x.edu.vn 0912 345 678 +84912345678 0912 34 56 78 31231020001 K234050001 https://fb.com/ai #MentorLeVanCam @buoi.tran");
    expect(out).not.toMatch(/\d{3}|@|x\.edu|fb\.com|Cam|buoi/);
  });

  it("bỏ họ tên trong danh bạ, cả chữ hoa, không dấu và dạng Unicode tách dấu", () => {
    for (const s of ["gặp Trần Thị Bưởi", "gặp TRẦN THỊ BƯỞI", "gặp Tran Thi Buoi", "gặp Trần Thi Bưởi", "gặp Trần Thị Bưởi".normalize("NFD")]) {
      expect(scrub(s)).toBe("gặp [tên]");
    }
  });

  it("bỏ tên gọi của người trong bản ghi và tên đứng sau cách xưng hô", () => {
    expect(scrub("Bưởi hỏi về CV", ["Trần Thị Bưởi"])).toBe("[tên] hỏi về CV");
    expect(scrub("nhờ anh Quýt Ổi góp ý")).toBe("nhờ anh [tên] góp ý");
  });

  it("không xoá nhầm từ thường trùng tên hai chữ, không xoá năm và số tiền", () => {
    expect(scrub("cần minh bạch hơn trong năm 2026, 50 triệu")).toBe("cần minh bạch hơn trong năm 2026, 50 triệu");
  });
});

describe("nhóm chuyên ngành", () => {
  it("đủ 11 nhóm, giữ nguyên 10 nhóm cũ, ESG ở số 11", () => {
    expect(NEED_CATEGORIES.map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(NEED_CATEGORIES[0].label).toBe("Sales");
    expect(NEED_CATEGORIES[9].label).toBe("Khởi nghiệp");
    expect(NEED_CATEGORIES[10].label).toBe("ESG");
  });

  it("migration nới CHECK tới 11", () => {
    const sql = readFileSync("supabase/migrations/20261224120000_ai_need_signals.sql", "utf8");
    expect(sql).toContain("category between 0 and 11");
  });
});

describe("đọc kết quả AI", () => {
  it("bỏ id lạ, nhóm ngoài danh sách; giữ nhiều nhóm; loại lạ về quan_tam", () => {
    const got = parseSignals(
      { items: [{ id: "p1", tin_hieu: [{ noi_dung: "a", loai: "la", nhom: [11, 5, 12, 0] }] }, { id: "p9", tin_hieu: [] }] },
      new Set(["p1"])
    );
    expect(Array.from(got.entries())).toEqual([["p1", [{ text: "a", kind: "quan_tam", groups: [11, 5] }]]]);
  });

  const ev = (person: string, source: Evidence["source"] = RECAP_SOURCE): Evidence => ({ person, source, signal: { text: "x", kind: "quan_tam", groups: [5] } });

  it("Insight dưới 3 mentee khác nhau bị bỏ, kể cả khi AI nêu nhiều tín hiệu hoặc số bịa", () => {
    const evidence = [ev("a"), ev("a"), ev("a"), ev("b")];
    expect(parseInsights({ insight: [{ noi_dung: "y", can_cu: [1, 2, 3, 4, 99] }] }, 5, evidence)).toEqual([]);
  });

  it("số căn cứ do mã đếm theo người, tách hồ sơ và recap", () => {
    const evidence = [ev("a"), ev("a", PROFILE_SOURCE), ev("b"), ev("c", PROFILE_SOURCE)];
    const [got] = parseInsights({ insight: [{ noi_dung: "y", can_cu: [1, 2, 3, 4], nhom_lien_quan: [5, 4] }] }, 5, evidence);
    expect(got).toMatchObject({ people: 3, fromProfiles: 2, fromRecaps: 2, related: [4] });
  });

  it("nhóm quá đông: hồ sơ không lấn hết chỗ của recap", () => {
    const many = Array.from({ length: SCAN_LIMITS.maxSignalsPerGroup + 50 }, (_, i) => label(PROFILE_SOURCE, `p${i}`, `n${i}`));
    const got = groupEvidence([...many, label(RECAP_SOURCE, "r", "z")], 5);
    expect(got).toHaveLength(SCAN_LIMITS.maxSignalsPerGroup);
    expect(got.filter((e) => e.source === RECAP_SOURCE)).toHaveLength(1);
  });
});

describe("chọn nội dung recap", () => {
  it("bỏ ghi chú kỹ thuật và tiêu đề ngắn, nhận bài đăng thật trong recap_note", () => {
    const pad = "x".repeat(250);
    expect(recapContent({ post_content: null, recap_note: `spreadsheet_id=abc ${pad}` })).toBeNull();
    expect(recapContent({ post_content: null, recap_note: "[RECAP BUỔI 1 - 1/10/2025]" })).toBeNull();
    expect(recapContent({ post_content: null, recap_note: `Bài đăng ${pad}` })).not.toBeNull();
  });
});

describe("runMenteeNeedsScan", () => {
  it("đọc cả hồ sơ và recap, không gửi id hay tên, lưu Insight có căn cứ từ hai nguồn", async () => {
    const { deps, calls, saved } = setup({
      profiles: [profile(1), profile(2)],
      recaps: [recap(1, { post_content: `Mentee: Trần Thị Bưởi, mentor Lê Văn Cam.${LONG}` }), recap(3)]
    });
    const out = await runMenteeNeedsScan(deps, scope);
    const sent = calls.map((c) => c[1].content).join("\n");
    expect(sent).toContain("Chưa biết làm portfolio");
    expect(sent).toContain("phân tích dữ liệu trong CV");
    expect(sent).not.toMatch(/Bưởi|Cam|person-|prof-|recap-\d|mentor-1/);
    expect(saved().map((l) => l.source_id).sort()).toEqual(["prof-1", "prof-2", "recap-1", "recap-3"]);
    const esg = out.result.groups.find((g) => g.category === 11);
    expect(esg).toMatchObject({ status: "ok", insights: [{ people: 3, fromProfiles: 2, fromRecaps: 2 }] });
    expect(out.result.groups.find((g) => g.category === 1)?.status).toBe("insufficient");
    expect(deps.saveScan).toHaveBeenCalledTimes(1);
  });

  it("hồ sơ và recap đã phân tích thì không gửi lại", async () => {
    const r = recap(1);
    const { deps, calls, saved } = setup({
      profiles: [profile(1)],
      profileLabels: [label(PROFILE_SOURCE, "prof-1", "person-1")],
      recaps: [r],
      recapLabels: [recapLabel(r)]
    });
    await runMenteeNeedsScan(deps, scope);
    expect(calls.filter((c) => !isInsightCall(c))).toHaveLength(0);
    expect(saved()).toHaveLength(0);
  });

  it("hồ sơ bản 1: chỉ phân tích lại khi có đơn đăng ký", async () => {
    const { deps, saved } = setup({
      profiles: [profile(1), profile(2, { answers: null })],
      profileLabels: [1, 2].map((n) => label(PROFILE_SOURCE, `prof-${n}`, `person-${n}`, { analysis_version: 1, signals: [] }))
    });
    await runMenteeNeedsScan(deps, scope);
    expect(saved().map((l) => l.source_id)).toEqual(["prof-1"]);
  });

  it("recap sửa được đọc lại, vẫn tính một bản ghi", async () => {
    const r = recap(1);
    const { deps, saved } = setup({ recaps: [r], recapLabels: [recapLabel(r, { content_hash: "cu" })] });
    const out = await runMenteeNeedsScan(deps, scope);
    expect(saved()).toMatchObject([{ source_id: "recap-1", edit_count: 1 }]);
    expect(out.result.stats).toMatchObject({ recapsProcessed: 1, recapsCurrent: 1, recapsEditedDone: 1, recapsEditedPending: 0 });
  });

  it("recap bị xoá: ghi nhận, thôi góp vào Insight, tổng đã xử lý không giảm", async () => {
    const rows = [recap(1), recap(2), recap(3, { status: "deleted" })];
    const labels = [...rows.map((r) => recapLabel(r)), label(RECAP_SOURCE, "mat-han", "person-4")];
    const { deps } = setup({ recaps: rows, recapLabels: labels });
    const out = await runMenteeNeedsScan(deps, scope);
    expect(deps.setRecapState).toHaveBeenCalledWith(["recap-3", "mat-han"], "removed", expect.any(String));
    expect(out.result.stats).toMatchObject({ recapsProcessed: 4, recapsCurrent: 2, recapsRemoved: 2 });
    // Chỉ còn 2 mentee có căn cứ ở nhóm 5 nên không đủ Insight.
    expect(out.result.groups.find((g) => g.category === 5)?.status).toBe("insufficient");
  });

  it("có trần mỗi lần quét, phần dư báo lại", async () => {
    const { deps, saved } = setup({ recaps: Array.from({ length: SCAN_LIMITS.maxRecapsPerScan + 7 }, (_, i) => recap(i)) });
    const out = await runMenteeNeedsScan(deps, scope);
    expect(saved()).toHaveLength(SCAN_LIMITS.maxRecapsPerScan);
    expect(out.remaining).toBe(7);
  });

  it("một lời gọi hỏng không làm mất phần đã đọc xong", async () => {
    const { deps, saved } = setup({ profiles: [profile(1)], recaps: [recap(1)] });
    const good = deps.ai.getMockImplementation()!;
    deps.ai.mockImplementation(async (m) => {
      if (m[0].content.includes("bài recap")) throw new Error("hỏng");
      return good(m);
    });
    const out = await runMenteeNeedsScan(deps, scope);
    expect(saved().map((l) => l.source_id)).toEqual(["prof-1"]);
    expect(out.failed).toBe(1);
  });

  it("mọi lời gọi hỏng thì báo lỗi, không ghi lần quét rỗng", async () => {
    const { deps } = setup({ profiles: [profile(1)] });
    deps.ai.mockRejectedValue(new Error("hỏng"));
    await expect(runMenteeNeedsScan(deps, scope)).rejects.toThrow("hỏng");
    expect(deps.saveScan).not.toHaveBeenCalled();
  });

  it("không có danh bạ để lọc tên thì không gửi gì", async () => {
    const { deps } = setup({ recaps: [recap(1)] });
    deps.loadNames.mockResolvedValue(new Map());
    await expect(runMenteeNeedsScan(deps, scope)).rejects.toThrow("danh bạ");
    expect(deps.ai).not.toHaveBeenCalled();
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
