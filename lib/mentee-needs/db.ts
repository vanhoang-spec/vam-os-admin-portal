import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { aiChat } from "@/lib/ai/deepseek";
import { evaluateAiConfig } from "@/lib/ai/ai-core";
import { parseAiJson } from "@/lib/ai/types";
import type { MenteeNeedsDeps, ScanRecord, SourceData } from "./scan";
import {
  APPLICATION_FIELDS,
  PROFILE_SOURCE,
  RECAP_SOURCE,
  type ApplicationAnswers,
  type MenteeProfileRow,
  type RecapRow,
  type ScanResult,
  type SourceLabel
} from "./core";

const PAGE = 1000;
const IDS = 200;
const LABEL_COLUMNS =
  "source,source_id,person_id,season_id,content_hash,signals,analysis_version,source_state,edit_count,removed_at";
// Chỉ lấy đúng các câu trả lời cần phân tích; raw_payload còn chứa MSSV, liên hệ, link CV.
const APPLICATION_COLUMNS = `person_id,${APPLICATION_FIELDS.map(([key]) => `${key}:raw_payload->>${key}`).join(",")}`;

type DbError = { code?: string; message?: string } | null | undefined;

/** Bảng / cột chưa có (migration chưa áp) — để màn hình báo rõ thay vì lỗi chung. */
export function isMissingTableError(error: DbError): boolean {
  if (!error) return false;
  return ["42P01", "42703", "PGRST205", "PGRST204"].includes(error.code ?? "");
}

export class MissingTableError extends Error {}

function check(error: DbError, what: string) {
  if (!error) return;
  if (isMissingTableError(error)) throw new MissingTableError(what);
  throw new Error(`${what}: ${error.message ?? error.code}`);
}

async function allPages<T>(what: string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: DbError }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    check(error, what);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

async function byIds<T>(what: string, ids: string[], read: (ids: string[]) => PromiseLike<{ data: unknown; error: DbError }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += IDS) {
    const { data, error } = await read(ids.slice(i, i + IDS));
    check(error, what);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

async function loadProfiles(db: SupabaseClient, seasonId: string | null): Promise<MenteeProfileRow[]> {
  type Base = Omit<MenteeProfileRow, "answers">;
  const columns = "id,person_id,major,career_interest,target_industry";
  let base: Base[];
  if (seasonId) {
    // Mentee của một mùa = person_season_memberships role mentee (bảng hồ sơ không có cột mùa).
    const members = await allPages<{ person_id: string | null }>("person_season_memberships", (a, b) =>
      db.from("person_season_memberships").select("person_id").eq("season_id", seasonId).eq("role", "mentee").order("id").range(a, b)
    );
    const ids = Array.from(new Set(members.map((m) => m.person_id).filter((id): id is string => Boolean(id))));
    base = await byIds<Base>("mentee_profiles", ids, (part) => db.from("mentee_profiles").select(columns).eq("is_sandbox", false).in("person_id", part));
  } else {
    base = await allPages<Base>("mentee_profiles", (a, b) =>
      db.from("mentee_profiles").select(columns).eq("is_sandbox", false).order("id").range(a, b)
    );
  }

  const personIds = Array.from(new Set(base.map((p) => p.person_id).filter((id): id is string => Boolean(id))));
  const applications = await byIds<ApplicationAnswers & { person_id: string }>("applications", personIds, (part) =>
    db.from("applications").select(APPLICATION_COLUMNS).eq("role_applied", "mentee").in("person_id", part).order("created_at", { ascending: true })
  );
  // Nộp nhiều đơn: đơn sau cùng thắng (đọc theo created_at tăng dần).
  const answers = new Map<string, ApplicationAnswers>();
  for (const { person_id, ...rest } of applications) {
    if (APPLICATION_FIELDS.some(([key]) => rest[key])) answers.set(person_id, rest);
  }
  return base.map((p) => ({ ...p, answers: (p.person_id && answers.get(p.person_id)) || null }));
}

/** Mọi dữ liệu nguồn + nhãn trong phạm vi; dùng chung cho nút Quét và phần thống kê trên trang. */
export async function loadSources(db: SupabaseClient, seasonId: string | null): Promise<SourceData> {
  const [profiles, recaps, allRecapLabels] = await Promise.all([
    loadProfiles(db, seasonId),
    allPages<RecapRow>("mentoring_recaps", (a, b) => {
      const q = db
        .from("mentoring_recaps")
        .select("id,season_id,mentee_person_id,mentor_person_id,meeting_date,status,post_content,recap_note")
        .eq("is_sandbox", false);
      return (seasonId ? q.eq("season_id", seasonId) : q)
        .order("meeting_date", { ascending: false, nullsFirst: false })
        .order("id")
        .range(a, b);
    }),
    allPages<SourceLabel>("ai_need_labels", (a, b) =>
      db.from("ai_need_labels").select(LABEL_COLUMNS).eq("source", RECAP_SOURCE).order("id").range(a, b)
    )
  ]);
  const profileLabels = await byIds<SourceLabel>(
    "ai_need_labels",
    profiles.map((p) => p.id),
    (part) => db.from("ai_need_labels").select(LABEL_COLUMNS).eq("source", PROFILE_SOURCE).in("source_id", part)
  );
  // Recap bị xoá hẳn khỏi bảng vẫn phải còn trong thống kê mùa, nên nhãn tự giữ season_id.
  const recapIds = new Set(recaps.map((r) => r.id));
  const recapLabels = allRecapLabels.filter((l) => !seasonId || l.season_id === seasonId || recapIds.has(l.source_id));
  return { profiles, profileLabels, recaps, recapLabels };
}

export function supabaseMenteeNeedsDeps(db: SupabaseClient): MenteeNeedsDeps {
  return {
    model: evaluateAiConfig(process.env).model,
    loadSources: (seasonId) => loadSources(db, seasonId),
    async loadNames() {
      const rows = await allPages<{ id: string; full_name: string | null }>("people", (a, b) =>
        db.from("people").select("id,full_name").order("id").range(a, b)
      );
      return new Map(rows.filter((r) => r.full_name?.trim()).map((r) => [r.id, r.full_name as string] as const));
    },
    async saveLabels(rows) {
      const { error } = await db.from("ai_need_labels").upsert(
        // category / needs là cột của bản 1 (NOT NULL): giữ đồng bộ để quay về mã cũ vẫn đọc được.
        rows.map((r) => {
          const first = r.signals.find((s) => s.groups.length > 0)?.groups[0] ?? 0;
          return { ...r, category: first, needs: r.signals.map((s) => s.text) };
        }),
        { onConflict: "source,source_id" }
      );
      check(error, "ai_need_labels");
    },
    async setRecapState(sourceIds, state, at) {
      for (let i = 0; i < sourceIds.length; i += IDS) {
        const { error } = await db
          .from("ai_need_labels")
          .update({ source_state: state, removed_at: state === "removed" ? at : null })
          .eq("source", RECAP_SOURCE)
          .in("source_id", sourceIds.slice(i, i + IDS));
        check(error, "ai_need_labels");
      }
    },
    async saveScan(row: ScanRecord) {
      const { error } = await db.from("ai_need_scans").insert(row);
      check(error, "ai_need_scans");
    },
    async ai(messages) {
      const { text, usage } = await aiChat(messages, { json: true, temperature: 0, maxTokens: 6000 });
      return { json: parseAiJson<unknown>(text), usage };
    }
  };
}

export type ScanHistoryRow = {
  id: string;
  season_label: string;
  created_at: string;
  new_labeled: number;
  total_mentees: number;
  result: ScanResult;
};

/** Lịch sử quét của phạm vi đang chọn; `null` = bảng chưa có (migration chưa áp). */
export async function loadScanHistory(db: SupabaseClient, seasonId: string | null, limit = 20): Promise<ScanHistoryRow[] | null> {
  const q = db.from("ai_need_scans").select("id,season_label,created_at,new_labeled,total_mentees,result");
  const { data, error } = await (seasonId ? q.eq("season_id", seasonId) : q.is("season_id", null))
    .order("created_at", { ascending: false })
    .limit(limit);
  if (isMissingTableError(error)) return null;
  if (error) throw new Error(error.message);
  return (data ?? []) as ScanHistoryRow[];
}
