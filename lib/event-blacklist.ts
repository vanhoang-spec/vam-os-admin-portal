import "server-only";

/**
 * Black list sự kiện (VAM00045): đọc trang quản lý, đưa vào, sửa lý do, gỡ sớm.
 * Luật tính nằm ở lib/event-blacklist-core.ts; chốt chặn đăng ký nằm ở trigger database.
 */

import { getCurrentAdminUser } from "@/lib/admin-auth";
import {
  attendanceOutcome,
  blacklistState,
  cleanReason,
  parseBlockedCount,
  type BlacklistEvent,
  type BlacklistStatus
} from "@/lib/event-blacklist-core";
import { isValidUuid, requireEventAdmin } from "@/lib/events";
import { readAllPages } from "@/lib/paged-read";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

type Row = Record<string, any>;
export type BlacklistResult = { ok: boolean; message: string };

/** Cửa sổ tìm lượt vắng: sự kiện kết thúc trong bấy nhiêu ngày gần nhất. */
export const ABSENCE_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const EVENT_COLUMNS = "id,event_name,starts_at,ends_at,status,series_id,series_index,series_total,season_id";

export type AbsenceRow = {
  registrationId: string;
  fullName: string;
  email: string;
  event: Row;
  openEntry: boolean;
};

export type BlacklistRow = {
  id: string;
  fullName: string;
  email: string;
  reason: string;
  blockedCount: number;
  createdAt: string;
  removedAt: string | null;
  event: Row | null;
  status: BlacklistStatus;
  remaining: number;
  scope: Row[];
};

export type BlacklistPageData = {
  ok: boolean;
  error: string | null;
  absences: AbsenceRow[];
  entries: BlacklistRow[];
};

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string };
  console.error("[event-blacklist]", scope, { code: err?.code, message: err?.message ?? String(error) });
}

export async function getBlacklistPageData(now = new Date()): Promise<BlacklistPageData> {
  const empty = { absences: [], entries: [] };
  const access = await requireEventAdmin();
  if (!access.ok) return { ok: false, error: access.message, ...empty };
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false, error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server.", ...empty };

  const events = await readAllPages<Row>("events", EVENT_COLUMNS, (cols) => client.from("events").select(cols));
  if (events.error) {
    log("read events", events.error);
    return { ok: false, error: "Không đọc được danh sách sự kiện.", ...empty };
  }
  const allEvents = events.data as (BlacklistEvent & Row)[];
  const eventsById = new Map(allEvents.map((event) => [event.id, event]));

  const { data: entryData, error: entryError } = await client
    .from("event_blacklist_entries")
    .select("id,absent_event_id,absent_registration_id,email,full_name,reason,blocked_count,created_at,removed_at")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (entryError) {
    log("read entries", entryError);
    return { ok: false, error: "Không đọc được black list (đã áp migration 20261203120000 chưa?).", ...empty };
  }

  const entries: BlacklistRow[] = ((entryData ?? []) as Row[]).map((entry) => {
    const event = eventsById.get(String(entry.absent_event_id)) ?? null;
    const state = event
      ? blacklistState({ removedAt: entry.removed_at, blockedCount: Number(entry.blocked_count), absentEvent: event, events: allEvents, now })
      : { status: (entry.removed_at ? "removed" : "expired") as BlacklistStatus, remaining: 0, scope: [] };
    return {
      id: String(entry.id),
      fullName: String(entry.full_name ?? ""),
      email: String(entry.email ?? ""),
      reason: String(entry.reason ?? ""),
      blockedCount: Number(entry.blocked_count),
      createdAt: String(entry.created_at ?? ""),
      removedAt: entry.removed_at ?? null,
      event,
      status: state.status,
      remaining: state.remaining,
      scope: state.scope as Row[]
    };
  });
  const openRegistrationIds = new Set(
    ((entryData ?? []) as Row[]).filter((e) => !e.removed_at && e.absent_registration_id).map((e) => String(e.absent_registration_id))
  );

  // Vắng mặt tính lúc xem trang: chỉ sự kiện đã kết thúc trong cửa sổ gần đây.
  const since = now.getTime() - ABSENCE_WINDOW_DAYS * DAY_MS;
  const endedIds = allEvents
    .filter((event) => {
      const end = Date.parse(String(event.ends_at ?? event.starts_at ?? ""));
      return !Number.isNaN(end) && end >= since && end <= now.getTime() && event.status !== "cancelled";
    })
    .map((event) => event.id);

  const absences: AbsenceRow[] = [];
  for (let i = 0; i < endedIds.length; i += 200) {
    const chunk = endedIds.slice(i, i + 200);
    const { data, error } = await client
      .from("event_registrations")
      .select("id,event_id,full_name,email,registration_status,attendance_status,checked_in_at,is_walk_in")
      .in("event_id", chunk)
      .is("checked_in_at", null)
      .limit(5000);
    if (error) {
      log("read registrations", error);
      return { ok: false, error: "Không đọc được danh sách đăng ký.", ...empty };
    }
    for (const reg of (data ?? []) as Row[]) {
      const event = eventsById.get(String(reg.event_id));
      if (!event || attendanceOutcome(reg, event, now) !== "absent") continue;
      absences.push({
        registrationId: String(reg.id),
        fullName: String(reg.full_name ?? ""),
        email: String(reg.email ?? ""),
        event,
        openEntry: openRegistrationIds.has(String(reg.id))
      });
    }
  }
  absences.sort((a, b) => String(b.event.starts_at ?? "").localeCompare(String(a.event.starts_at ?? "")) || a.fullName.localeCompare(b.fullName, "vi"));

  return { ok: true, error: null, absences, entries };
}

async function guard(): Promise<{ client: any; adminId: string | null } | BlacklistResult> {
  const access = await requireEventAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const client = getSupabaseServiceRoleClient();
  if (!client) return { ok: false, message: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server." };
  const admin = await getCurrentAdminUser();
  return { client, adminId: (admin?.id as string | undefined) ?? null };
}

async function canOperateEvent(client: any, eventId: string) {
  const { data } = await client.from("events").select("season_id").eq("id", eventId).maybeSingle();
  if (!data) return false;
  return canOperateSeason(await getAdminScopeContext(), (data as Row).season_id ?? null);
}

/** Đưa MỘT lượt vắng vào black list. Hàm tự kiểm lại lượt đó có đúng là vắng không. */
export async function addBlacklistEntry(input: { registrationId: unknown; blockedCount: unknown; reason: unknown }, now = new Date()): Promise<BlacklistResult> {
  const g = await guard();
  if ("ok" in g) return g;
  const registrationId = String(input.registrationId ?? "").trim();
  if (!isValidUuid(registrationId)) return { ok: false, message: "Lượt đăng ký không hợp lệ." };
  const count = parseBlockedCount(input.blockedCount);
  if (!count.ok) return { ok: false, message: count.message };

  const { data: reg, error } = await g.client
    .from("event_registrations")
    .select("id,event_id,linked_person_id,full_name,email,registration_status,attendance_status,checked_in_at,is_walk_in")
    .eq("id", registrationId)
    .maybeSingle();
  if (error || !reg) return { ok: false, message: "Không tìm thấy lượt đăng ký." };
  const { data: event } = await g.client.from("events").select(EVENT_COLUMNS).eq("id", (reg as Row).event_id).maybeSingle();
  if (!event) return { ok: false, message: "Không tìm thấy sự kiện." };
  if (!(await canOperateEvent(g.client, String((event as Row).id)))) {
    return { ok: false, message: "Bạn không có quyền operations trong mùa của sự kiện này." };
  }
  if (attendanceOutcome(reg as Row, event as BlacklistEvent, now) !== "absent") {
    return { ok: false, message: "Lượt này không phải vắng mặt (sự kiện chưa kết thúc, đã check-in, hoặc đã huỷ)." };
  }
  const email = String((reg as Row).email ?? "").trim().toLowerCase();
  if (!email) return { ok: false, message: "Lượt đăng ký không có email." };

  const { error: insertError } = await g.client.from("event_blacklist_entries").insert({
    absent_event_id: (event as Row).id,
    absent_registration_id: registrationId,
    person_id: (reg as Row).linked_person_id ?? null,
    email,
    full_name: String((reg as Row).full_name ?? "").trim() || email,
    reason: cleanReason(input.reason),
    blocked_count: count.value,
    created_by: g.adminId
  });
  if (insertError) {
    if ((insertError as { code?: string }).code === "23505") return { ok: false, message: "Lượt vắng này đang có trong black list." };
    log("insert entry", insertError);
    return { ok: false, message: "Không thể đưa vào black list lúc này." };
  }
  return { ok: true, message: "Đã đưa vào black list." };
}

async function loadOpenEntry(client: any, id: string) {
  const { data } = await client.from("event_blacklist_entries").select("id,absent_event_id,removed_at").eq("id", id).maybeSingle();
  return (data as Row | null) ?? null;
}

/** Sửa lý do. Chỉ chạm cột reason. */
export async function updateBlacklistReason(input: { id: unknown; reason: unknown }): Promise<BlacklistResult> {
  const g = await guard();
  if ("ok" in g) return g;
  const id = String(input.id ?? "").trim();
  if (!isValidUuid(id)) return { ok: false, message: "Lượt black list không hợp lệ." };
  const entry = await loadOpenEntry(g.client, id);
  if (!entry) return { ok: false, message: "Không tìm thấy lượt black list." };
  if (!(await canOperateEvent(g.client, String(entry.absent_event_id)))) return { ok: false, message: "Bạn không có quyền với lượt này." };
  const { error } = await g.client
    .from("event_blacklist_entries")
    .update({ reason: cleanReason(input.reason), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    log("update reason", error);
    return { ok: false, message: "Không thể lưu lý do." };
  }
  return { ok: true, message: "Đã lưu lý do." };
}

/** Gỡ sớm: ghi removed_at, không xoá dòng. */
export async function removeBlacklistEntry(input: { id: unknown }): Promise<BlacklistResult> {
  const g = await guard();
  if ("ok" in g) return g;
  const id = String(input.id ?? "").trim();
  if (!isValidUuid(id)) return { ok: false, message: "Lượt black list không hợp lệ." };
  const entry = await loadOpenEntry(g.client, id);
  if (!entry) return { ok: false, message: "Không tìm thấy lượt black list." };
  if (entry.removed_at) return { ok: true, message: "Lượt này đã được gỡ." };
  if (!(await canOperateEvent(g.client, String(entry.absent_event_id)))) return { ok: false, message: "Bạn không có quyền với lượt này." };
  const nowIso = new Date().toISOString();
  const { error } = await g.client
    .from("event_blacklist_entries")
    .update({ removed_at: nowIso, removed_by: g.adminId, updated_at: nowIso })
    .eq("id", id)
    .is("removed_at", null);
  if (error) {
    log("remove entry", error);
    return { ok: false, message: "Không thể gỡ lúc này." };
  }
  return { ok: true, message: "Đã gỡ khỏi black list." };
}
