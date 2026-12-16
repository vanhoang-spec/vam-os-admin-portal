/**
 * VAM00053 đợt 1: chạy một lần Quét (I/O). Phần thuần ở mentee-needs-core.ts.
 *
 * DB và AI được tiêm vào (`MenteeNeedsDeps`) để test chạy bằng bản giả, không gọi
 * DeepSeek thật (mỗi lần quét thật tốn phí).
 */
import {
  PROFILE_SOURCE,
  SCAN_LIMITS,
  aggregate,
  applyTopics,
  chunk,
  contentHash,
  estimateTokens,
  labelPrompt,
  parseLabels,
  pickNewProfiles,
  topicPrompt,
  type MenteeProfileRow,
  type NeedLabel,
  type ScanSummary
} from "./core";
import type { AiMessage, AiUsage } from "@/lib/ai/types";

export type LabelInsert = {
  source: string;
  source_id: string;
  person_id: string | null;
  content_hash: string;
  category: number;
  needs: string[];
  model: string | null;
};

export type ScanRecord = {
  season_id: string | null;
  season_label: string;
  created_by: string | null;
  new_labeled: number;
  remaining: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_mentees: number;
  result: ScanSummary;
};

export type MenteeNeedsDeps = {
  /** Hồ sơ mentee trong phạm vi (seasonId null = tất cả mùa). */
  loadProfiles(seasonId: string | null): Promise<MenteeProfileRow[]>;
  /** Nhãn hồ sơ đã có, theo id hồ sơ. */
  loadLabels(sourceIds: string[]): Promise<(NeedLabel & { source_id: string })[]>;
  saveLabels(rows: LabelInsert[]): Promise<void>;
  saveScan(row: ScanRecord): Promise<void>;
  ai(messages: AiMessage[]): Promise<{ json: unknown; usage: AiUsage | null }>;
  model: string | null;
};

export type ScanOutcome = { newLabeled: number; remaining: number; summary: ScanSummary; promptTokens: number; completionTokens: number };

export async function runMenteeNeedsScan(
  deps: MenteeNeedsDeps,
  scope: { seasonId: string | null; seasonLabel: string; actorId: string | null }
): Promise<ScanOutcome> {
  const profiles = await deps.loadProfiles(scope.seasonId);
  const ids = profiles.map((p) => p.id);
  const existing = await deps.loadLabels(ids);
  const labeledIds = new Set(existing.map((l) => l.source_id));
  const { picked, remaining: overCap } = pickNewProfiles(profiles, labeledIds);

  // Trần token: cắt bớt hồ sơ khi tổng ước tính vượt trần; phần bị cắt để lần sau.
  let budget = 0;
  const withinBudget = picked.filter((p) => {
    budget += estimateTokens(p.text) + 10;
    return budget <= SCAN_LIMITS.maxPromptTokensPerScan;
  });
  const remaining = overCap + (picked.length - withinBudget.length);

  let promptTokens = 0;
  let completionTokens = 0;
  const addUsage = (u: AiUsage | null) => {
    promptTokens += u?.promptTokens ?? 0;
    completionTokens += u?.completionTokens ?? 0;
  };

  const newLabels: LabelInsert[] = [];
  const batches = chunk(withinBudget, SCAN_LIMITS.profilesPerCall);
  const results = await Promise.all(
    batches.map(async (batch) => {
      const aliased = batch.map((b, i) => ({ alias: `p${i + 1}`, ...b }));
      const { json, usage } = await deps.ai(labelPrompt(aliased));
      return { aliased, labels: parseLabels(json, new Set(aliased.map((a) => a.alias))), usage };
    })
  );
  for (const { aliased, labels, usage } of results) {
    addUsage(usage);
    for (const a of aliased) {
      const got = labels.get(a.alias);
      if (!got) continue; // AI bỏ sót: chưa gắn nhãn, lần quét sau quét lại
      newLabels.push({
        source: PROFILE_SOURCE,
        source_id: a.row.id,
        person_id: a.row.person_id,
        content_hash: contentHash(a.text),
        category: got.category,
        needs: got.needs,
        model: deps.model
      });
    }
  }
  if (newLabels.length > 0) await deps.saveLabels(newLabels);

  const allLabels: NeedLabel[] = [...existing, ...newLabels];
  const totalMentees = new Set(profiles.map((p) => p.person_id ?? p.id)).size;
  let summary = aggregate(allLabels, totalMentees);
  if (summary.categories.some((c) => c.category !== 0 && c.needs.length > 0)) {
    const { json, usage } = await deps.ai(topicPrompt(summary));
    addUsage(usage);
    summary = applyTopics(summary, json);
  }

  await deps.saveScan({
    season_id: scope.seasonId,
    season_label: scope.seasonLabel,
    created_by: scope.actorId,
    new_labeled: newLabels.length,
    remaining,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_mentees: totalMentees,
    result: summary
  });
  return { newLabeled: newLabels.length, remaining, summary, promptTokens, completionTokens };
}
