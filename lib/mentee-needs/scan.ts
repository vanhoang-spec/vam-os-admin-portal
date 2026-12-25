/**
 * Chạy một lần Quét. DB và AI được tiêm vào (`MenteeNeedsDeps`) để test chạy bằng bản giả,
 * không gọi DeepSeek thật (mỗi lần quét thật tốn phí).
 */
import {
  ANALYSIS_VERSION,
  NEED_CATEGORIES,
  PROFILE_SOURCE,
  RECAP_SOURCE,
  SCAN_LIMITS,
  chunk,
  contentHash,
  countPeople,
  groupEvidence,
  insightPrompt,
  parseInsights,
  parseSignals,
  profileToText,
  recapContent,
  recapToText,
  reviewProfiles,
  reviewRecaps,
  signalPrompt,
  sourceStats,
  type GroupResult,
  type MenteeProfileRow,
  type RecapRow,
  type ScanResultV2,
  type SourceKind,
  type SourceLabel
} from "./core";
import { buildScrubber } from "./pii";
import type { AiMessage, AiUsage } from "@/lib/ai/types";

export type LabelWrite = SourceLabel & { model: string | null; scanned_at: string };

export type ScanRecord = {
  season_id: string | null;
  season_label: string;
  created_by: string | null;
  new_labeled: number;
  remaining: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_mentees: number;
  result: ScanResultV2;
};

export type SourceData = {
  profiles: MenteeProfileRow[];
  profileLabels: SourceLabel[];
  /** Mọi trạng thái, kể cả đã xoá mềm. */
  recaps: RecapRow[];
  recapLabels: SourceLabel[];
};

export type MenteeNeedsDeps = {
  /** seasonId null = tất cả mùa. */
  loadSources(seasonId: string | null): Promise<SourceData>;
  /** Danh bạ person_id → họ tên, CHỈ để lọc tên khỏi văn bản gửi AI. */
  loadNames(): Promise<Map<string, string>>;
  saveLabels(rows: LabelWrite[]): Promise<void>;
  setRecapState(sourceIds: string[], state: "active" | "removed", at: string): Promise<void>;
  saveScan(row: ScanRecord): Promise<void>;
  ai(messages: AiMessage[]): Promise<{ json: unknown; usage: AiUsage | null }>;
  model: string | null;
};

export type ScanOutcome = { newProfiles: number; newRecaps: number; remaining: number; failed: number; failedGroups: number; result: ScanResultV2 };

type Job = { source: SourceKind; id: string; personId: string | null; seasonId: string | null; hash: string; text: string; editCount: number };

export async function runMenteeNeedsScan(
  deps: MenteeNeedsDeps,
  scope: { seasonId: string | null; seasonLabel: string; actorId: string | null }
): Promise<ScanOutcome> {
  const [data, names] = await Promise.all([deps.loadSources(scope.seasonId), deps.loadNames()]);
  // Danh bạ trống nghĩa là không lọc được họ tên: dừng, đừng gửi.
  if (names.size === 0 && data.profiles.length + data.recaps.length > 0) throw new Error("Không đọc được danh bạ để lọc họ tên.");
  const scrub = buildScrubber(Array.from(names.values()));
  const nameOf = (id: string | null) => (id ? names.get(id) ?? null : null);
  const now = new Date().toISOString();

  const profileReview = reviewProfiles(data.profiles, data.profileLabels);
  const recapReview = reviewRecaps(data.recaps, data.recapLabels);

  const newlyRemoved = recapReview.removed.filter((l) => l.source_state !== "removed");
  if (newlyRemoved.length > 0) await deps.setRecapState(newlyRemoved.map((l) => l.source_id), "removed", now);
  const restored = recapReview.current.filter((l) => l.source_state === "removed");
  if (restored.length > 0) await deps.setRecapState(restored.map((l) => l.source_id), "active", now);

  const recapQueue = [
    ...recapReview.edited.map(({ row, label }) => ({ row, editCount: label.edit_count + 1 })),
    ...recapReview.fresh.map((row) => ({ row, editCount: 0 }))
  ];
  const recapJobs: Job[] = recapQueue.slice(0, SCAN_LIMITS.maxRecapsPerScan).map(({ row, editCount }) => ({
    source: RECAP_SOURCE,
    id: row.id,
    personId: row.mentee_person_id,
    seasonId: row.season_id,
    hash: contentHash(recapContent(row) ?? ""),
    text: recapToText(row, scrub, [nameOf(row.mentee_person_id), nameOf(row.mentor_person_id)]),
    editCount
  }));
  const profileJobs: Job[] = profileReview.pending.slice(0, SCAN_LIMITS.maxProfilesPerScan).map((row) => {
    const body = profileToText(row, scrub, nameOf(row.person_id));
    return { source: PROFILE_SOURCE, id: row.id, personId: row.person_id, seasonId: null, hash: contentHash(body), text: body, editCount: 0 };
  });

  let promptTokens = 0;
  let completionTokens = 0;
  const ask = async (messages: AiMessage[]) => {
    const { json, usage } = await deps.ai(messages);
    promptTokens += usage?.promptTokens ?? 0;
    completionTokens += usage?.completionTokens ?? 0;
    return json;
  };

  // Từng lời gọi lưu riêng: một lời gọi hỏng không làm mất phần đã trả tiền của các lời gọi khác.
  const saved: LabelWrite[] = [];
  const runBatch = async (batch: Job[]) => {
    const aliased = batch.map((job, i) => ({ alias: `p${i + 1}`, job }));
    const json = await ask(signalPrompt(batch[0].source, aliased.map(({ alias, job }) => ({ alias, text: job.text }))));
    const found = parseSignals(json, new Set(aliased.map((a) => a.alias)));
    const rows: LabelWrite[] = [];
    for (const { alias, job } of aliased) {
      const signals = found.get(alias);
      if (!signals) continue; // AI bỏ sót: chưa ghi, lần quét sau làm lại
      rows.push({
        source: job.source,
        source_id: job.id,
        person_id: job.personId,
        season_id: job.seasonId,
        content_hash: job.hash,
        signals,
        analysis_version: ANALYSIS_VERSION,
        source_state: "active",
        edit_count: job.editCount,
        removed_at: null,
        model: deps.model,
        scanned_at: now
      });
    }
    if (rows.length > 0) await deps.saveLabels(rows);
    saved.push(...rows);
  };
  const batches = [...chunk(recapJobs, SCAN_LIMITS.recapsPerCall), ...chunk(profileJobs, SCAN_LIMITS.profilesPerCall)];
  const settled = await Promise.allSettled(batches.map(runBatch));
  const firstError = settled.find((s): s is PromiseRejectedResult => s.status === "rejected");
  if (firstError && saved.length === 0) throw firstError.reason;

  const savedProfiles = saved.filter((l) => l.source === PROFILE_SOURCE);
  const savedRecaps = saved.filter((l) => l.source === RECAP_SOURCE);
  const merge = (old: SourceLabel[], fresh: SourceLabel[]) => {
    const ids = new Set(fresh.map((l) => l.source_id));
    return [...fresh, ...old.filter((l) => !ids.has(l.source_id))];
  };
  const profileLabels = merge(data.profileLabels, savedProfiles);
  const recapLabels = merge(data.recapLabels, savedRecaps);

  // Recap đã xoá, hoặc đã sửa mà chưa kịp đọc lại, không góp vào kết quả mới.
  const contributing = [...reviewRecaps(data.recaps, recapLabels).current, ...profileLabels];
  const groupError: { reason?: unknown } = {};
  const groups: GroupResult[] = await Promise.all(
    NEED_CATEGORIES.map(async ({ id, label }): Promise<GroupResult> => {
      const evidence = groupEvidence(contributing, id);
      if (countPeople(evidence) < SCAN_LIMITS.minPeoplePerInsight) return { category: id, label, status: "insufficient", insights: [] };
      try {
        const insights = parseInsights(await ask(insightPrompt(id, evidence)), id, evidence);
        return { category: id, label, status: insights.length > 0 ? "ok" : "insufficient", insights };
      } catch (error) {
        groupError.reason = error;
        return { category: id, label, status: "error", insights: [] };
      }
    })
  );
  // Không nhóm nào tổng hợp được thì báo lỗi, đừng ghi một lần quét rỗng vào lịch sử.
  if (groupError.reason && !groups.some((g) => g.status === "ok")) throw groupError.reason;

  const stats = sourceStats(data.profiles, profileLabels, data.recaps, recapLabels);
  const result: ScanResultV2 = { version: 2, stats, groups };
  const remaining = stats.profilesPending + stats.recapsNew + stats.recapsEditedPending;
  await deps.saveScan({
    season_id: scope.seasonId,
    season_label: scope.seasonLabel,
    created_by: scope.actorId,
    new_labeled: saved.length,
    remaining,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_mentees: new Set(data.profiles.map((p) => p.person_id ?? p.id)).size,
    result
  });
  return {
    newProfiles: savedProfiles.length,
    newRecaps: savedRecaps.length,
    remaining,
    failed: recapJobs.length + profileJobs.length - saved.length,
    failedGroups: groups.filter((g) => g.status === "error").length,
    result
  };
}
