import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { aiChat } from "@/lib/ai/deepseek";
import { evaluateAiConfig } from "@/lib/ai/ai-core";
import type { MenteeNeedsDeps, ScanRecord } from "./scan";
import { PROFILE_SOURCE, type MenteeProfileRow } from "./core";
import { parseAiJson } from "@/lib/ai/types";

const PROFILE_COLUMNS = "id,person_id,university,school_raw,major,year_of_study,career_interest,target_industry";
const PAGE = 1000;

/** Bảng chưa có (migration chưa áp) — để màn hình báo rõ thay vì lỗi chung. */
export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /ai_need_(labels|scans)/.test(error.message ?? "");
}

export class MissingTableError extends Error {}

function check(error: { code?: string; message?: string } | null, what: string) {
  if (!error) return;
  if (isMissingTableError(error)) throw new MissingTableError(what);
  throw new Error(`${what}: ${error.message ?? error.code}`);
}

async function pagedProfiles(db: SupabaseClient, personIds: string[] | null): Promise<MenteeProfileRow[]> {
  const out: MenteeProfileRow[] = [];
  if (personIds) {
    for (let i = 0; i < personIds.length; i += 200) {
      const { data, error } = await db.from("mentee_profiles").select(PROFILE_COLUMNS).in("person_id", personIds.slice(i, i + 200));
      check(error, "mentee_profiles");
      out.push(...((data ?? []) as MenteeProfileRow[]));
    }
    return out;
  }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("mentee_profiles").select(PROFILE_COLUMNS).order("id").range(from, from + PAGE - 1);
    check(error, "mentee_profiles");
    out.push(...((data ?? []) as MenteeProfileRow[]));
    if (!data || data.length < PAGE) return out;
  }
}

/** Mentee của một mùa = person_season_memberships role mentee (bảng hồ sơ không có cột mùa). */
async function seasonMenteeIds(db: SupabaseClient, seasonId: string): Promise<string[]> {
  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("person_season_memberships")
      .select("person_id")
      .eq("season_id", seasonId)
      .eq("role", "mentee")
      .order("id")
      .range(from, from + PAGE - 1);
    check(error, "person_season_memberships");
    for (const r of (data ?? []) as { person_id: string | null }[]) if (r.person_id) ids.add(r.person_id);
    if (!data || data.length < PAGE) return Array.from(ids);
  }
}

export function supabaseMenteeNeedsDeps(db: SupabaseClient): MenteeNeedsDeps {
  return {
    model: evaluateAiConfig(process.env).model,
    async loadProfiles(seasonId) {
      return pagedProfiles(db, seasonId ? await seasonMenteeIds(db, seasonId) : null);
    },
    async loadLabels(sourceIds) {
      const out: Awaited<ReturnType<MenteeNeedsDeps["loadLabels"]>> = [];
      for (let i = 0; i < sourceIds.length; i += 200) {
        const { data, error } = await db
          .from("ai_need_labels")
          .select("source_id,person_id,category,needs")
          .eq("source", PROFILE_SOURCE)
          .in("source_id", sourceIds.slice(i, i + 200));
        check(error, "ai_need_labels");
        for (const r of (data ?? []) as { source_id: string; person_id: string | null; category: number; needs: unknown }[]) {
          out.push({ ...r, needs: Array.isArray(r.needs) ? (r.needs as string[]) : [] });
        }
      }
      return out;
    },
    async saveLabels(rows) {
      const { error } = await db.from("ai_need_labels").upsert(rows, { onConflict: "source,source_id" });
      check(error, "ai_need_labels");
    },
    async saveScan(row: ScanRecord) {
      const { error } = await db.from("ai_need_scans").insert(row);
      check(error, "ai_need_scans");
    },
    async ai(messages) {
      const { text, usage } = await aiChat(messages, { json: true, temperature: 0, maxTokens: 4000 });
      return { json: parseAiJson<unknown>(text), usage };
    }
  };
}

export type ScanHistoryRow = {
  id: string;
  season_label: string;
  created_at: string;
  new_labeled: number;
  remaining: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_mentees: number;
  result: import("./core").ScanSummary;
};

/** Lịch sử quét; `null` = bảng chưa có (migration chưa áp). */
export async function loadScanHistory(db: SupabaseClient, limit = 20): Promise<ScanHistoryRow[] | null> {
  const { data, error } = await db
    .from("ai_need_scans")
    .select("id,season_label,created_at,new_labeled,remaining,prompt_tokens,completion_tokens,total_mentees,result")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (isMissingTableError(error)) return null;
  if (error) throw new Error(error.message);
  return (data ?? []) as ScanHistoryRow[];
}
