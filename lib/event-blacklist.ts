import "server-only";

/**
 * Black list sự kiện (VAM00045): đọc trang quản lý, đưa vào, sửa lý do, gỡ sớm.
 * Luật tính nằm ở lib/event-blacklist-core.ts; chốt chặn đăng ký nằm ở trigger database.
 */

import { getCurrentAdminUser } from "@/lib/admin-auth";
import {
  absenceRuleFor,
  eventHasEnded,
  attendanceOutcome,
  blacklistState,
  parseBulkBlacklistItems,
  cleanReason,
  parseBlockedCount,
  type AbsenceRule,
  type BlacklistEvent,
  type BlacklistStatus
} from "@/lib/event-blacklist-core";
import { isValidUuid, requireEventAdmin } from "@/lib/events";
import { readAllPages } from "@/lib/paged-read";
import { canOperateSeason, getAdminScopeContext } from "@/lib/program-scope";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

type Row = Record<string, any>;
export type BlacklistResult = { ok: boolean; message: string };

const EVENT_COLUMNS = "id,event_name,starts_at,ends_at,status,series_id,series_index,series_total,season_id,created_at";
const REGISTRATION_COLUMNS =
  "id,event_id,linked_person_id,full_name,email,registration_status,attendance_status,checked_in_at,is_walk_in,event_confirmed_at";

export type AbsenceRow = {
  registrationId: string;
  fullName: string;
  openEntry: boolean;
};

/** Một sự kiện đã kết thúc trong bộ lọc "Chọn Event" (VAM00052): mọi thời điểm, không giới hạn 90 ngày. */
export type EndedEventOption = {
  id: string;
  label: string;
  startsAt: string | null;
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
  entries: BlacklistRow[];
  endedEvents: EndedEventOption[];
  selectedEvent: Row | null;
  absenceRule: AbsenceRule;
  absences: AbsenceRow[];
};

export function blacklistEventLabel(event: Row | null) {
  if (!event) return "(sự kiện đã xoá)";
  const name = String(event.event_name ?? "Sự kiện");
  const session = event.series_id && event.series_index ? ` · buổi ${event.series_index}/${event.series_total ?? "?"}` : "";
  return `${name}${session}`;
}

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string };
  console.error("[event-blacklist]", scope, {
    code: err?.code,
    message: err?.message ?? String(error)
  });
}

/** Sự kiện có gắn form Confirm không (form ở mọi trạng thái: đã từng mở Confirm là đủ). */
async function eventHasConfirmForm(client: any, eventId: string): Promise<boolean> {
  const { data, error } = await client.from("custom_forms").select("id").eq("event_id", eventId).eq("event_link_type", "confirm").limit(1);
  if (error) {
    log("read confirm forms", error);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

export async function getBlacklistPageData(input: { eventId?: string | null } = {}, now = new Date()): Promise<BlacklistPageData> {
  const empty = {
    absences: [],
    entries: [],
    endedEvents: [],
    selectedEvent: null,
    absenceRule: "registered" as AbsenceRule
  };
  const access = await requireEventAdmin();
  if (!access.ok) return { ok: false, error: access.message, ...empty };
  const client = getSupabaseServiceRoleClient();
  if (!client)
    return {
      ok: false,
      error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server.",
      ...empty
    };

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
    return {
      ok: false,
      error: "Không đọc được black list (đã áp migration 20261203120000 chưa?).",
      ...empty
    };
  }

  const entries: BlacklistRow[] = ((entryData ?? []) as Row[]).map((entry) => {
    const event = eventsById.get(String(entry.absent_event_id)) ?? null;
    const state = event
      ? blacklistState({
          removedAt: entry.removed_at,
          blockedCount: Number(entry.blocked_count),
          absentEvent: event,
          events: allEvents,
          now
        })
      : {
          status: (entry.removed_at ? "removed" : "expired") as BlacklistStatus,
          remaining: 0,
          scope: []
        };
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

  // Bộ lọc Event: mọi sự kiện đã kết thúc (không giới hạn 90 ngày) trong mùa admin được vận hành.
  const ctx = await getAdminScopeContext();
  const seasonAllowed = new Map<string, boolean>();
  for (const seasonId of Array.from(new Set(allEvents.map((event) => String(event.season_id ?? ""))))) {
    seasonAllowed.set(seasonId, await canOperateSeason(ctx, seasonId || null));
  }
  const ended = allEvents
    .filter((event) => eventHasEnded(event, now) && seasonAllowed.get(String(event.season_id ?? "")) === true)
    .sort((a, b) => String(b.starts_at ?? "").localeCompare(String(a.starts_at ?? "")));
  const endedEvents: EndedEventOption[] = ended.map((event) => ({
    id: String(event.id),
    label: blacklistEventLabel(event),
    startsAt: (event.starts_at as string | null) ?? null
  }));

  const wanted = String(input.eventId ?? "").trim();
  const selectedEvent = (wanted ? ended.find((event) => event.id === wanted) : ended[0]) ?? null;
  if (!selectedEvent) {
    return {
      ok: true,
      error: wanted ? "Không tìm thấy Event đã chọn (chưa kết thúc, đã huỷ, hoặc ngoài phạm vi của bạn)." : null,
      ...empty,
      entries,
      endedEvents
    };
  }

  const absenceRule = absenceRuleFor(selectedEvent.created_at as string | null, await eventHasConfirmForm(client, String(selectedEvent.id)));
  const { data, error } = await client
    .from("event_registrations")
    .select(REGISTRATION_COLUMNS)
    .eq("event_id", selectedEvent.id)
    .is("checked_in_at", null)
    .limit(5000);
  if (error) {
    log("read registrations", error);
    return {
      ok: false,
      error: "Không đọc được danh sách đăng ký.",
      ...empty,
      entries,
      endedEvents
    };
  }
  const absences: AbsenceRow[] = ((data ?? []) as Row[])
    .filter((reg) => attendanceOutcome(reg, selectedEvent, now, absenceRule) === "absent")
    .map((reg) => ({
      registrationId: String(reg.id),
      fullName: String(reg.full_name ?? reg.email ?? ""),
      openEntry: openRegistrationIds.has(String(reg.id))
    }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));

  return {
    ok: true,
    error: null,
    entries,
    endedEvents,
    selectedEvent,
    absenceRule,
    absences
  };
}

async function guard(): Promise<{ client: any; adminId: string | null } | BlacklistResult> {
  const access = await requireEventAdmin();
  if (!access.ok) return { ok: false, message: access.message };
  const client = getSupabaseServiceRoleClient();
  if (!client)
    return {
      ok: false,
      message: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server."
    };
  const admin = await getCurrentAdminUser();
  return { client, adminId: (admin?.id as string | undefined) ?? null };
}

async function canOperateEvent(client: any, eventId: string) {
  const { data } = await client.from("events").select("season_id").eq("id", eventId).maybeSingle();
  if (!data) return false;
  return canOperateSeason(await getAdminScopeContext(), (data as Row).season_id ?? null);
}

type SeasonCheck = (seasonId: string | null) => Promise<boolean>;

/** Quyền theo mùa, nhớ kết quả trong một lượt (đưa hàng loạt nhiều người cùng sự kiện). */
async function seasonChecker(): Promise<SeasonCheck> {
  const ctx = await getAdminScopeContext();
  const cache = new Map<string, boolean>();
  return async (seasonId) => {
    const key = seasonId ?? "";
    if (!cache.has(key)) cache.set(key, await canOperateSeason(ctx, seasonId));
    return cache.get(key)!;
  };
}

/**
 * Ghi MỘT lượt vào black list sau khi kiểm lại từ database: quyền vận hành mùa của sự kiện, lượt đó đúng là
 * vắng theo quy tắc của sự kiện (đăng ký / Confirm), có email. Dùng chung cho thao tác lẻ và hàng loạt.
 */
async function insertEntry(
  client: any,
  adminId: string | null,
  canOperate: SeasonCheck,
  item: { registrationId: string; blockedCount: number; reason: string },
  now: Date
): Promise<BlacklistResult & { duplicate?: boolean }> {
  const { data: reg, error } = await client.from("event_registrations").select(REGISTRATION_COLUMNS).eq("id", item.registrationId).maybeSingle();
  if (error || !reg) return { ok: false, message: "Không tìm thấy lượt đăng ký." };
  const { data: event } = await client
    .from("events")
    .select(EVENT_COLUMNS)
    .eq("id", (reg as Row).event_id)
    .maybeSingle();
  if (!event) return { ok: false, message: "Không tìm thấy sự kiện." };
  if (!(await canOperate(((event as Row).season_id as string | null) ?? null))) {
    return {
      ok: false,
      message: "Bạn không có quyền operations trong mùa của sự kiện này."
    };
  }
  const rule = absenceRuleFor((event as Row).created_at as string | null, await eventHasConfirmForm(client, String((event as Row).id)));
  if (attendanceOutcome(reg as Row, event as BlacklistEvent, now, rule) !== "absent") {
    return {
      ok: false,
      message: "Lượt này không phải vắng mặt (sự kiện chưa kết thúc, đã check-in, đã huỷ, hoặc chưa Confirm)."
    };
  }
  const email = String((reg as Row).email ?? "")
    .trim()
    .toLowerCase();
  if (!email) return { ok: false, message: "Lượt đăng ký không có email." };

  const { error: insertError } = await client.from("event_blacklist_entries").insert({
    absent_event_id: (event as Row).id,
    absent_registration_id: item.registrationId,
    person_id: (reg as Row).linked_person_id ?? null,
    email,
    full_name: String((reg as Row).full_name ?? "").trim() || email,
    reason: cleanReason(item.reason),
    blocked_count: item.blockedCount,
    created_by: adminId
  });
  if (insertError) {
    if ((insertError as { code?: string }).code === "23505")
      return {
        ok: false,
        duplicate: true,
        message: "Lượt vắng này đang có trong black list."
      };
    log("insert entry", insertError);
    return { ok: false, message: "Không thể đưa vào black list lúc này." };
  }
  return { ok: true, message: "Đã đưa vào black list." };
}

/** Đưa MỘT lượt vắng vào black list (giữ nguyên thao tác lẻ của VAM00045). */
export async function addBlacklistEntry(
  input: { registrationId: unknown; blockedCount: unknown; reason: unknown },
  now = new Date()
): Promise<BlacklistResult> {
  const g = await guard();
  if ("ok" in g) return g;
  const registrationId = String(input.registrationId ?? "").trim();
  if (!isValidUuid(registrationId)) return { ok: false, message: "Lượt đăng ký không hợp lệ." };
  const count = parseBlockedCount(input.blockedCount);
  if (!count.ok) return { ok: false, message: count.message };
  const result = await insertEntry(
    g.client,
    g.adminId,
    await seasonChecker(),
    {
      registrationId,
      blockedCount: count.value,
      reason: String(input.reason ?? "")
    },
    now
  );
  return { ok: result.ok, message: result.message };
}

export type BulkBlacklistResult = BlacklistResult & {
  added: number;
  skipped: Array<{ name: string; message: string }>;
};

/**
 * Đưa NHIỀU lượt vắng vào black list (VAM00052 mục 2.2–2.4), chỉ gọi sau bước xác nhận. Quyền và điều kiện
 * vắng kiểm lại TỪNG lượt ở server như thao tác lẻ; lượt không đạt thì bỏ qua và báo tên, các lượt khác vẫn ghi.
 */
export async function addBlacklistEntriesBulk(input: { items: unknown }, now = new Date()): Promise<BulkBlacklistResult> {
  const g = await guard();
  if ("ok" in g) return { ...g, added: 0, skipped: [] };
  const parsed = parseBulkBlacklistItems(input.items, isValidUuid);
  if (!parsed.ok) return { ok: false, message: parsed.message, added: 0, skipped: [] };
  const canOperate = await seasonChecker();
  let added = 0;
  const skipped: BulkBlacklistResult["skipped"] = [];
  for (const item of parsed.items) {
    const result = await insertEntry(g.client, g.adminId, canOperate, item, now);
    if (result.ok) {
      added += 1;
      continue;
    }
    const { data } = await g.client.from("event_registrations").select("full_name").eq("id", item.registrationId).maybeSingle();
    skipped.push({
      name: String((data as Row | null)?.full_name ?? "(không rõ tên)"),
      message: result.message
    });
  }
  const message = skipped.length ? `Đã đưa ${added} Mentee vào black list; bỏ qua ${skipped.length}.` : `Đã đưa ${added} Mentee vào black list.`;
  return { ok: added > 0, message, added, skipped };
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
    .update({
      reason: cleanReason(input.reason),
      updated_at: new Date().toISOString()
    })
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
