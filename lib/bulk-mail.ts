import "server-only";

import { docGiaTriLoTuyChinh, giaTriLoTuyChinh, type HoSoDoiChieu } from "@/lib/mail-anh-xa-core";
import { randomUUID } from "crypto";

import {
  BULK_AUDIENCE_LABELS,
  BULK_RUN_LEASE_SECONDS,
  BULK_SEND_CHUNK,
  BULK_TIME_BUDGET_MS,
  FIXED_BULK_AUDIENCES,
  STAFF_ROLES,
  buildRecipientValues,
  isCvRejected,
  isHeldFromInterviewLetter,
  isMembershipAudience,
  menteeInterviewLetterGroup,
  partitionRecipients,
  remainingRecipients,
  rolesForAudience,
  isBulkAudience,
  type BulkAudience,
  type BulkEventOption,
  type BulkRecipient,
  type FixedBulkAudience,
  type ProfileReviewVerdict,
  type RecipientPartition,
  type RecipientRole,
  type RecipientSource
} from "@/lib/bulk-mail-core";
import {
  EVENT_CHECKIN_FILTER_LABELS,
  matchesCheckinFilter,
  mergeCustomSources,
  type CustomListSpec,
  type EventCheckinFilter
} from "@/lib/bulk-mail-custom-core";
import { customRunAllowance, outboundRelationFor } from "@/lib/bulk-mail-external-core";
import {
  RECAP_AUDIENCE,
  countCcMentors,
  formatRecapMonth,
  isRecapMonth,
  menteesWithoutRecap,
  recapMonthChoices,
  type RecapMatchRow,
  type RecapMonthOption,
  type RecapRow
} from "@/lib/bulk-mail-recap-core";
import {
  RECAP_NOTICE_AUDIENCE,
  collectRecapsInRange,
  groupMenteesByMentor,
  mentorRecapTotal,
  readMentorRecapMergeValues,
  readRecapMergeValues,
  toMentorRecapMergeValues,
  toRecapMergeValues,
  type RecapNoticeStats,
  type RecapRange
} from "@/lib/bulk-mail-recap-notice-core";
import { normalizeEmailAddress } from "@/lib/email-core";
import { DAILY_EMAIL_LIMIT } from "@/lib/email-quota-core";
import { dauLuotGui, idLoCuaLuotGui, LO_TRUNG_MESSAGE } from "@/lib/bulk-mail-chong-trung";
import { countSentInWindow } from "@/lib/mentee-invite-dispatch";
import { escapeIlikePattern } from "@/lib/identity";
import { readAllPages, readAllPagesIn, readBounded } from "@/lib/paged-read";
import { formatDate, vietnamDateKey } from "@/lib/utils";
import { displayCurrentMemberCode } from "@/lib/member-code-core";
import { renderTemplate, renderTemplateHtml, type TemplateKind } from "@/lib/email-templates-core";
import { laMauThietKe, locHtmlThu } from "@/lib/mail-soan-thao-core";
import { sendTemplatedEmail } from "@/lib/email";
import { tepCuaLo } from "@/lib/mail-dinh-kem";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";

/**
 * lib/bulk-mail.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Chạy một lượt gửi hàng loạt.
 *
 * ---------------------------------------------------------------------------
 * VÌ SAO MỘT LÔ KHÔNG GỬI XONG TRONG MỘT LẦN
 * ---------------------------------------------------------------------------
 * Cả hệ thống dùng chung một trần thư trong ngày (lib/email-quota-core.ts), mà một
 * mùa có thể vượt số đó giữa mentor và mentee. Các lời gọi lại chạy tuần tự, nên một request cũng
 * không đủ dài để đi hết danh sách.
 *
 * Nên một lô là một BẢN GHI, không phải một tiến trình: `email_batches` giữ nó
 * lại, `outbound_emails.batch_id` nối từng lá thư vào nó, và lần chạy sau đọc
 * xem đã gửi tới ai rồi để đi tiếp. Bị cắt giữa chừng cũng không ai nhận hai
 * lá — điều đó đúng vì chỗ đã-gửi-tới-đâu nằm trong database chứ không nằm
 * trong bộ nhớ của tiến trình.
 */

const VI_ERROR = "Không chạy được lượt gửi.";
const PAGE = 1000;

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string; hint?: string; details?: string };
  console.error("[bulk-mail]", scope, {
    code: err?.code,
    message: err?.message ?? String(error),
    hint: err?.hint,
    details: err?.details
  });
}

/**
 * Người nhận của một mùa, theo đối tượng.
 *
 * Sắp theo tên để thứ tự ổn định: lần chạy sau phải nhìn thấy cùng một danh
 * sách theo cùng một thứ tự, nếu không thì việc "bỏ những người đã gửi rồi" tuy
 * vẫn đúng nhưng con số còn lại nhảy loạn giữa hai lần xem.
 */
export async function listBulkRecipients(input: {
  seasonId: string;
  audience: BulkAudience;
  /** Chỉ dùng với nhóm `event`. */
  eventId?: string | null;
  /** Chỉ dùng với nhóm `event`. */
  coversSeries?: boolean;
  /** Chỉ dùng với nhóm `mentee_no_recap_month`: tháng `YYYY-MM`. */
  month?: string | null;
}): Promise<{ partition: RecipientPartition; error: string | null; label?: string }> {
  const empty: RecipientPartition = { sendable: [], unreachable: [] };
  const client = getSupabaseServiceRoleClient();
  if (!client) return { partition: empty, error: VI_ERROR };

  // Danh sách tùy chỉnh không có câu truy vấn nào dựng lại được — rơi xuống nhánh cuối
  // là đọc nhầm thành nhóm sự kiện. Lô `custom` đọc danh sách đã chốt (readFrozenRecipients).
  if (input.audience === "custom") {
    return { partition: empty, error: "Danh sách tùy chỉnh không dựng lại được từ tên nhóm." };
  }

  // Lô thông báo recap mang số liệu chốt theo người; tên nhóm không nói được khoảng ngày nào.
  if (input.audience === RECAP_NOTICE_AUDIENCE) {
    return { partition: empty, error: "Danh sách thông báo recap không dựng lại được từ tên nhóm." };
  }

  let result: RecipientRows;
  if (isMembershipAudience(input.audience)) {
    result = await membershipRecipients(client, input.seasonId, input.audience);
  } else if (input.audience === "staff") {
    result = await staffRecipients(client);
  } else if (input.audience === "returning_mentor") {
    result = await returningMentorRecipients(client, input.seasonId);
  } else if (input.audience === "mentee_cv_rejected" || input.audience === "mentee_invite_withdrawn") {
    result = await rejectedMenteeRecipients(client, input.seasonId, input.audience);
  } else if (input.audience === "mentee_interview_rejected") {
    result = await interviewRejectedMenteeRecipients(client, input.seasonId);
  } else if (input.audience === RECAP_AUDIENCE) {
    result = await noRecapRecipients(client, input.seasonId, input.month ?? null);
  } else {
    result = await eventRecipients(client, input.seasonId, input.eventId ?? null, input.coversSeries === true);
  }
  if (result.error) return { partition: empty, error: result.error };

  const rows = result.rows
    .slice()
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi") || a.email.localeCompare(b.email));

  return {
    partition: partitionRecipients(rows),
    error: null,
    label: result.label ?? BULK_AUDIENCE_LABELS[input.audience]
  };
}

type RecipientRows = { rows: BulkRecipient[]; error: string | null; label?: string };

/** Mentor, mentee, hoặc cả hai — theo membership đang hoạt động của mùa. */
async function membershipRecipients(
  client: any,
  seasonId: string,
  audience: "mentee" | "mentor" | "both"
): Promise<RecipientRows> {
  const roles = rolesForAudience(audience);

  // Vai trò theo person_id. Một người có thể mang cả hai vai trò trong cùng một
  // mùa; giữ vai trò gặp trước, và `partitionRecipients` lo phần một-lá-một-người.
  const roleByPerson = new Map<string, "mentor" | "mentee">();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("person_season_memberships")
      .select("person_id, role")
      .eq("season_id", seasonId)
      .eq("status", "active")
      .in("role", roles)
      .range(from, from + PAGE - 1);

    if (error) {
      log("listBulkRecipients:memberships", error);
      return { rows: [], error: VI_ERROR };
    }

    const batch = (data ?? []) as Array<{ person_id: string; role: string }>;
    for (const row of batch) {
      const personId = String(row.person_id ?? "").trim();
      if (!personId || roleByPerson.has(personId)) continue;
      if (row.role === "mentor" || row.role === "mentee") {
        roleByPerson.set(personId, row.role);
      }
    }
    if (batch.length < PAGE) break;
  }

  return peopleRecipients(client, roleByPerson);
}

/** Họ tên và địa chỉ trong danh bạ của những người đã chọn ra, kèm vai trò. */
async function peopleRecipients(
  client: any,
  roleByPerson: Map<string, "mentor" | "mentee">
): Promise<RecipientRows> {
  const personIds = Array.from(roleByPerson.keys());
  if (!personIds.length) return { rows: [], error: null };

  const rows: BulkRecipient[] = [];
  // Từng mẻ 500: một mệnh đề `in` với vài trăm UUID đã là một URL rất dài, và
  // PostgREST nhận qua query string.
  for (let index = 0; index < personIds.length; index += 500) {
    const chunk = personIds.slice(index, index + 500);
    const { data, error } = await client
      .from("people")
      .select("id, full_name, email_primary, member_code, gender")
      .in("id", chunk);

    if (error) {
      log("listBulkRecipients:people", error);
      return { rows: [], error: VI_ERROR };
    }

    for (const raw of (data ?? []) as Array<{
      id: string;
      full_name: string | null;
      email_primary: string | null;
      member_code?: string | null;
      gender?: string | null;
    }>) {
      const personId = String(raw.id);
      const memberCode = String(raw.member_code ?? "").trim();
      const gender = String(raw.gender ?? "").trim();
      rows.push({
        personId,
        fullName: String(raw.full_name ?? "").trim(),
        email: String(raw.email_primary ?? "").trim(),
        role: roleByPerson.get(personId) ?? "mentee",
        ...(memberCode ? { memberCode } : {}),
        ...(gender ? { gender } : {})
      });
    }
  }

  return attachLegacyCodes(client, rows);
}

/**
 * Người chưa có mã mới thì lấy mã cũ trong hồ sơ mentor/mentee, theo đúng vai
 * trò trong lô — cùng quy tắc `displayCurrentMemberCode` mà trang Mentor, Mentee
 * đang hiện (VAM00024). Thư và màn hình nói hai mã khác nhau cho một người là
 * thứ BTC sẽ phải giải thích với từng người nhận.
 *
 * Đọc hỏng thì trả lỗi cho cả danh sách, như mọi bước đọc khác ở đây: gửi tiếp
 * với mã thiếu nghĩa là ô {{ma_thanh_vien}} lặng lẽ trống ở những thư lẽ ra có mã.
 */
async function attachLegacyCodes(client: any, rows: BulkRecipient[]): Promise<RecipientRows> {
  const tables = [
    { role: "mentor" as const, table: "mentor_profiles", column: "mentor_code" },
    { role: "mentee" as const, table: "mentee_profiles", column: "mentee_code" }
  ];

  for (const { role, table, column } of tables) {
    const needing = rows.filter((row) => row.role === role && !row.memberCode);
    if (!needing.length) continue;

    const legacyByPerson = new Map<string, string>();
    const ids = needing.map((row) => row.personId);
    for (let index = 0; index < ids.length; index += 500) {
      const { data, error } = await client
        .from(table)
        .select(`person_id, ${column}`)
        .in("person_id", ids.slice(index, index + 500));
      if (error) {
        log(`listBulkRecipients:${table}`, error);
        return { rows: [], error: VI_ERROR };
      }
      for (const raw of (data ?? []) as Array<Record<string, string | null>>) {
        const personId = String(raw.person_id ?? "").trim();
        const code = String(raw[column] ?? "").trim();
        if (personId && code && !legacyByPerson.has(personId)) legacyByPerson.set(personId, code);
      }
    }

    for (const row of needing) {
      const code = displayCurrentMemberCode(null, legacyByPerson.get(row.personId));
      if (code) row.memberCode = code;
    }
  }

  return { rows, error: null };
}

/**
 * Ban tổ chức: tài khoản đang hoạt động mang một vai trò trong STAFF_ROLES.
 *
 * Tài khoản trống họ tên thì lấy tên trong danh bạ theo cùng email. Lúc viết, 9
 * trên 20 tài khoản BTC trống họ tên, và cả 9 đều có tên trong danh bạ. Không
 * lấy tên từ đó thì gần nửa BTC rơi vào "không gửi được" chỉ vì màn hình tạo tài
 * khoản không bắt nhập tên.
 *
 * Không theo mùa: BTC là người vận hành chương trình, không phải người tham gia
 * một mùa.
 */
async function staffRecipients(client: any): Promise<RecipientRows> {
  const accounts = await readBounded<{ id: string; full_name: string | null; email: string | null }>(
    "bulk mail staff accounts",
    client
      .from("admin_users")
      .select("id, full_name, email")
      .eq("status", "active")
      .in("role", Array.from(STAFF_ROLES))
  );
  if (accounts.error) {
    log("listBulkRecipients:staff", accounts.error);
    return { rows: [], error: VI_ERROR };
  }

  const nameByEmail = new Map<string, string>();
  for (const account of accounts.data) {
    const email = String(account.email ?? "").trim();
    if (!email || String(account.full_name ?? "").trim()) continue;

    // So khớp không phân biệt hoa thường, nhưng thoát `_` và `%`: một địa chỉ có
    // dấu gạch dưới không được khớp nhầm sang tên của một người khác.
    const people = await readBounded<{ full_name: string | null; email_primary: string | null }>(
      "bulk mail staff name",
      client.from("people").select("full_name, email_primary").ilike("email_primary", escapeIlikePattern(email))
    );
    if (people.error) {
      log("listBulkRecipients:staff-names", people.error);
      return { rows: [], error: VI_ERROR };
    }
    const match = people.data.find(
      (person) =>
        String(person.email_primary ?? "").trim().toLowerCase() === email.toLowerCase() &&
        String(person.full_name ?? "").trim()
    );
    if (match) nameByEmail.set(email.toLowerCase(), String(match.full_name).trim());
  }

  const rows: BulkRecipient[] = accounts.data.map((account) => {
    const email = String(account.email ?? "").trim();
    return {
      personId: String(account.id),
      fullName: String(account.full_name ?? "").trim() || nameByEmail.get(email.toLowerCase()) || "",
      email,
      role: "staff",
      relationTable: "admin_users"
    };
  });

  return { rows, error: null };
}

/**
 * Mentor đã chấp nhận lời mời quay lại mùa này, và vẫn còn tham gia.
 *
 * Giao với membership đang hoạt động: chấp nhận rồi rút khỏi chương trình thì
 * không còn là người cần nhận thư của mùa. Lúc viết, cả 204 người chấp nhận đều
 * còn hoạt động — phép giao này canh cho những lần sau.
 */
async function returningMentorRecipients(client: any, seasonId: string): Promise<RecipientRows> {
  const invites = await readAllPages<{ id: string; person_id: string }>(
    "person_season_invites",
    "person_id",
    (projection) =>
      client
        .from("person_season_invites")
        .select(projection)
        .eq("season_id", seasonId)
        .eq("role", "mentor")
        .eq("outcome", "accepted")
  );
  if (invites.error) {
    log("listBulkRecipients:invites", invites.error);
    return { rows: [], error: VI_ERROR };
  }

  const accepted = Array.from(
    new Set(invites.data.map((row) => String(row.person_id ?? "").trim()).filter(Boolean))
  );
  if (!accepted.length) return { rows: [], error: null };

  const active = await readAllPagesIn<{ id: string; person_id: string }>(
    client,
    "person_season_memberships",
    "person_id",
    accepted,
    "person_id",
    (query) => query.eq("season_id", seasonId).eq("role", "mentor").eq("status", "active")
  );
  if (active.error) {
    log("listBulkRecipients:returning-memberships", active.error);
    return { rows: [], error: VI_ERROR };
  }

  const acceptedSet = new Set(accepted);
  const roleByPerson = new Map<string, "mentor" | "mentee">();
  for (const row of active.data) {
    const personId = String(row.person_id ?? "").trim();
    if (acceptedSet.has(personId)) roleByPerson.set(personId, "mentor");
  }

  return peopleRecipients(client, roleByPerson);
}

/** Đơn đã dừng ở vòng hồ sơ. Đơn ở mọi trạng thái khác là đơn "còn sống". */
const CV_STAGE_END_STATUSES = new Set(["screening_completed", "rejected_or_not_fit"]);
const DEAD_APPLICATION_STATUSES = new Set(["screening_completed", "rejected_or_not_fit", "withdrawn"]);

/**
 * Mentee rớt vòng hồ sơ (CV) của mùa — BTC 07/10/2026.
 *
 * Một lá thư rớt gửi nhầm không rút lại được, nên nhóm này loại theo lối
 * fail-closed — mỗi phép loại dưới đây đều đã có người thật khớp vào lúc viết:
 *   - phiếu chấm phải nói rớt (`isCvRejected`): reject, hoặc đề xuất khác dưới 13;
 *   - đơn đang ở `screening_completed` / `rejected_or_not_fit` — đơn đã được mời,
 *     đã phỏng vấn hay đã đậu thì không ở hai trạng thái này;
 *   - chưa từng có thư mời chọn ca, chưa từng giữ chỗ, chưa từng check-in — kể cả
 *     khi trạng thái đơn đã bị đổi ngược (15 bạn bị tạm khoá link ngày 07/10 đang
 *     ở `screening_completed` nhưng đã nhận thư mời: BTC quyết riêng cho họ);
 *   - người đó không có tư cách đang hoạt động nào trong mùa, không có tài khoản
 *     BTC, và không có đơn nào khác của mùa còn sống (vd. đơn mentor đã duyệt);
 *   - CHƯA nhận thư rớt ở một lô nào của hai nhóm thư rớt (08/10/2026) — mỗi người
 *     nhận đúng MỘT lá thư rớt.
 *
 * Nhóm `mentee_invite_withdrawn` (BTC 08/10/2026) là nửa còn lại: người ĐÃ nhận thư
 * mời chọn ca đợt 2 rồi bị khoá link và BTC chuyển "Không đạt" — đơn ở
 * `rejected_or_not_fit`, đã có thư mời, chưa từng giữ chỗ, chưa từng check-in. Họ cần
 * một lá thư riêng có nhắc tới thư mời đã nhận; thư rớt chung nói "chưa thể chọn hồ sơ
 * của bạn để bước tiếp vào vòng phỏng vấn" sẽ khó hiểu với người đã được mời.
 *
 * Đọc hỏng bất kỳ bảng nào thì trả lỗi chứ không trả danh sách thiếu phép loại.
 *
 * Họ tên và email lấy từ ĐƠN, nối thư về `applications`: phần lớn người rớt vòng
 * hồ sơ chưa có trong danh bạ (07/10: 144/146 bạn không có person_id).
 */
const REJECTION_LETTER_AUDIENCES = ["mentee_cv_rejected", "mentee_invite_withdrawn", "mentee_interview_rejected"] as const;

async function rejectedMenteeRecipients(
  client: any,
  seasonId: string,
  audience: "mentee_cv_rejected" | "mentee_invite_withdrawn"
): Promise<RecipientRows> {
  const withdrawn = audience === "mentee_invite_withdrawn";
  type AppRow = {
    id: string;
    person_id: string | null;
    full_name: string | null;
    email_primary: string | null;
    role_applied: string | null;
    status: string | null;
  };
  const apps = await readAllPages<AppRow>(
    "applications",
    "id, person_id, full_name, email_primary, role_applied, status",
    (projection) => client.from("applications").select(projection).eq("season_id", seasonId)
  );
  if (apps.error) {
    log("listBulkRecipients:cv-rejected-applications", apps.error);
    return { rows: [], error: VI_ERROR };
  }

  const candidates = apps.data.filter((app) => {
    if (String(app.role_applied ?? "") !== "mentee") return false;
    const status = String(app.status ?? "");
    // Người đã được mời rồi bị rút lời mời: chỉ khi BTC đã chốt "Không đạt".
    return withdrawn ? status === "rejected_or_not_fit" : CV_STAGE_END_STATUSES.has(status);
  });
  if (!candidates.length) return { rows: [], error: null };
  const ids = candidates.map((app) => String(app.id));

  const [reviews, invites, bookings, operations, memberships, accounts] = await Promise.all([
    readAllPagesIn<{ id: string; application_id: string } & ProfileReviewVerdict>(
      client,
      "application_reviews",
      "application_id",
      ids,
      "id, application_id, status, recommendation, total_score",
      (query) => query.eq("review_round", "profile_screening")
    ),
    readAllPagesIn<{ id: string; application_id: string; first_sent_at: string | null }>(
      client,
      "mentee_interview_invites",
      "application_id",
      ids,
      "id, application_id, first_sent_at"
    ),
    readAllPagesIn<{ id: string; application_id: string }>(client, "mentee_interview_bookings", "application_id", ids, "id, application_id"),
    readAllPagesIn<{ id: string }>(client, "mentee_interview_operations", "id", ids, "id"),
    readAllPages<{ id: string; person_id: string | null }>(
      "person_season_memberships",
      "id, person_id",
      (projection) => client.from("person_season_memberships").select(projection).eq("season_id", seasonId).eq("status", "active")
    ),
    readAllPages<{ id: string; email: string | null }>("admin_users", "id, email", (projection) =>
      client.from("admin_users").select(projection)
    )
  ]);
  const failed = [reviews, invites, bookings, operations, memberships, accounts].find((result) => result.error);
  if (failed) {
    log("listBulkRecipients:cv-rejected-exclusions", failed.error);
    return { rows: [], error: VI_ERROR };
  }

  // BTC 08/10/2026: sáng gửi 146 bạn, chiều có thêm 11 hồ sơ vừa chấm rớt — mở lô mới thì
  // chỉ được gửi 11 bạn đó; và không ai nhận hai lá thư rớt.
  const receipts = await readRejectionLetterReceipts(client, seasonId);
  if (receipts.error) {
    log("listBulkRecipients:cv-rejected-received", receipts.error);
    return { rows: [], error: VI_ERROR };
  }

  const reviewsByApp = new Map<string, ProfileReviewVerdict[]>();
  for (const review of reviews.data) {
    const key = String(review.application_id);
    reviewsByApp.set(key, [...(reviewsByApp.get(key) ?? []), review]);
  }
  const invited = new Set(invites.data.map((row) => String(row.application_id)));
  const invitationSent = new Set(invites.data.filter((row) => row.first_sent_at).map((row) => String(row.application_id)));
  const bookedOrSeen = new Set<string>([
    ...bookings.data.map((row) => String(row.application_id)),
    ...operations.data.map((row) => String(row.id))
  ]);
  const normalizeEmail = (value: unknown) => String(value ?? "").trim().toLowerCase();
  const activePeople = new Set(memberships.data.map((row) => String(row.person_id ?? "")).filter(Boolean));
  const staffEmails = new Set(accounts.data.map((row) => normalizeEmail(row.email)).filter(Boolean));
  const livePeople = new Set<string>();
  const liveEmails = new Set<string>();
  for (const app of apps.data) {
    if (DEAD_APPLICATION_STATUSES.has(String(app.status ?? ""))) continue;
    if (app.person_id) livePeople.add(String(app.person_id));
    const email = normalizeEmail(app.email_primary);
    if (email) liveEmails.add(email);
  }

  const rows: BulkRecipient[] = [];
  for (const app of candidates) {
    const id = String(app.id);
    if (!isCvRejected(reviewsByApp.get(id) ?? [])) continue;
    // Chưa từng giữ chỗ, chưa từng check-in — ở cả hai nhóm.
    if (bookedOrSeen.has(id)) continue;
    // Thư rớt chung: chưa từng có lời mời. Thư rút lời mời: đã THẬT SỰ nhận thư mời.
    if (withdrawn ? !invitationSent.has(id) : invited.has(id)) continue;
    const personId = String(app.person_id ?? "");
    const email = normalizeEmail(app.email_primary);
    if (personId && (activePeople.has(personId) || livePeople.has(personId))) continue;
    if (email && (staffEmails.has(email) || liveEmails.has(email))) continue;
    // Theo cả email lẫn đơn: BTC sửa email của đơn sau khi đã gửi thì vẫn là người đã nhận.
    if (receipts.apps.has(id) || (email && receipts.emails.has(email))) continue;
    rows.push({
      personId: id,
      fullName: String(app.full_name ?? "").trim(),
      email: String(app.email_primary ?? "").trim(),
      role: "mentee",
      relationTable: "applications"
    });
  }
  return { rows, error: null };
}

/**
 * Ai đã nhận một lá thư rớt (của bất kỳ nhóm thư rớt nào) trong mùa — theo cả đơn lẫn email. Tính cả lô
 * đang chạy, để "Gửi tiếp" đếm đúng phần còn lại; thư hỏng không tính là đã nhận.
 */
async function readRejectionLetterReceipts(
  client: any,
  seasonId: string
): Promise<{ apps: Set<string>; emails: Set<string>; error: unknown }> {
  const empty = { apps: new Set<string>(), emails: new Set<string>() };
  const batches = await readBounded<{ id: string }>(
    "bulk mail rejection batches",
    client.from("email_batches").select("id").eq("season_id", seasonId).in("audience", Array.from(REJECTION_LETTER_AUDIENCES)),
    500
  );
  if (batches.error) return { ...empty, error: batches.error };
  const batchIds = batches.data.map((row) => String(row.id));
  if (!batchIds.length) return { ...empty, error: null };
  const received = await readAllPagesIn<{ id: string; to_email: string | null; related_id: string | null }>(
    client,
    "outbound_emails",
    "batch_id",
    batchIds,
    "id, to_email, related_id",
    (query) => query.in("status", ["sent", "queued"])
  );
  if (received.error) return { ...empty, error: received.error };
  return {
    apps: new Set(received.data.map((row) => String(row.related_id ?? "")).filter(Boolean)),
    emails: new Set(received.data.map((row) => String(row.to_email ?? "").trim().toLowerCase()).filter(Boolean)),
    error: null
  };
}

/**
 * Mentee không trúng tuyển vòng phỏng vấn mùa 12 (BTC 24/10/2026): rớt phỏng vấn; check-in, phân bàn
 * hoặc chọn ca mà không phỏng vấn; được mời mà không chọn ca. Đơn nào vào nhóm nào: xem
 * `menteeInterviewLetterGroup` (lib/bulk-mail-core.ts).
 *
 * Cùng nếp fail-closed với thư rớt hồ sơ — một lá thư rớt gửi nhầm không rút lại được:
 *   - đọc hỏng bất kỳ bảng nào thì trả lỗi, không trả danh sách thiếu phép loại;
 *   - không gửi cho người đang có tư cách hoạt động trong mùa (đang là mentee — kể cả đặc cách — hay
 *     mentor), tài khoản BTC, người có một đơn đã được duyệt, đơn đã rút;
 *   - mỗi người nhận đúng MỘT lá thư rớt, tính chung cả ba nhóm thư rớt;
 *   - giữ lại 5 bạn BTC dặn (`MENTEE_INTERVIEW_LETTER_HELD_NAMES`), so cả tên trên đơn lẫn tên hồ sơ.
 *
 * Họ tên và email lấy từ ĐƠN, nối thư về `applications` — như hai nhóm thư rớt trước.
 */
async function interviewRejectedMenteeRecipients(client: any, seasonId: string): Promise<RecipientRows> {
  type AppRow = {
    id: string;
    person_id: string | null;
    full_name: string | null;
    email_primary: string | null;
    role_applied: string | null;
    status: string | null;
  };
  const apps = await readAllPages<AppRow>(
    "applications",
    "id, person_id, full_name, email_primary, role_applied, status",
    (projection) => client.from("applications").select(projection).eq("season_id", seasonId)
  );
  if (apps.error) {
    log("listBulkRecipients:interview-rejected-applications", apps.error);
    return { rows: [], error: VI_ERROR };
  }
  const mentees = apps.data.filter((app) => String(app.role_applied ?? "") === "mentee");
  if (!mentees.length) return { rows: [], error: null };
  const ids = mentees.map((app) => String(app.id));
  const personIds = Array.from(new Set(mentees.map((app) => String(app.person_id ?? "")).filter(Boolean)));

  const [operations, bookings, invites, memberships, accounts, people] = await Promise.all([
    readAllPagesIn<{ id: string; outcome: string | null; checked_in_at: string | null; interviewer_id: string | null }>(
      client,
      "mentee_interview_operations",
      "id",
      ids,
      "id, outcome, checked_in_at, interviewer_id"
    ),
    readAllPagesIn<{ id: string; application_id: string; status: string | null }>(
      client,
      "mentee_interview_bookings",
      "application_id",
      ids,
      "id, application_id, status"
    ),
    readAllPagesIn<{ id: string; application_id: string; first_sent_at: string | null }>(
      client,
      "mentee_interview_invites",
      "application_id",
      ids,
      "id, application_id, first_sent_at"
    ),
    readAllPages<{ id: string; person_id: string | null }>(
      "person_season_memberships",
      "id, person_id",
      (projection) => client.from("person_season_memberships").select(projection).eq("season_id", seasonId).eq("status", "active")
    ),
    readAllPages<{ id: string; email: string | null }>("admin_users", "id, email", (projection) =>
      client.from("admin_users").select(projection)
    ),
    readAllPagesIn<{ id: string; full_name: string | null }>(client, "people", "id", personIds, "id, full_name")
  ]);
  const failed = [operations, bookings, invites, memberships, accounts, people].find((result) => result.error);
  if (failed) {
    log("listBulkRecipients:interview-rejected-sources", failed.error);
    return { rows: [], error: VI_ERROR };
  }
  const receipts = await readRejectionLetterReceipts(client, seasonId);
  if (receipts.error) {
    log("listBulkRecipients:interview-rejected-received", receipts.error);
    return { rows: [], error: VI_ERROR };
  }

  const normalizeEmail = (value: unknown) => String(value ?? "").trim().toLowerCase();
  const opById = new Map(operations.data.map((row) => [String(row.id), row]));
  const booked = new Set(bookings.data.filter((row) => row.status === "booked").map((row) => String(row.application_id)));
  const everBooked = new Set(bookings.data.map((row) => String(row.application_id)));
  const invited = new Set(invites.data.filter((row) => row.first_sent_at).map((row) => String(row.application_id)));
  const activePeople = new Set(memberships.data.map((row) => String(row.person_id ?? "")).filter(Boolean));
  const staffEmails = new Set(accounts.data.map((row) => normalizeEmail(row.email)).filter(Boolean));
  const profileName = new Map(people.data.map((row) => [String(row.id), row.full_name]));
  const approvedPeople = new Set<string>();
  const approvedEmails = new Set<string>();
  for (const app of apps.data) {
    if (!String(app.status ?? "").startsWith("approved_as_")) continue;
    if (app.person_id) approvedPeople.add(String(app.person_id));
    const email = normalizeEmail(app.email_primary);
    if (email) approvedEmails.add(email);
  }

  const rows: BulkRecipient[] = [];
  for (const app of mentees) {
    const id = String(app.id);
    const group = menteeInterviewLetterGroup({
      applicationStatus: app.status,
      operation: opById.get(id) ?? null,
      hasBookedSeat: booked.has(id),
      hadAnyBooking: everBooked.has(id),
      inviteSent: invited.has(id)
    });
    if (!group) continue;
    if (String(app.status ?? "") === "withdrawn") continue;
    const personId = String(app.person_id ?? "");
    if (isHeldFromInterviewLetter(app.full_name, personId ? profileName.get(personId) : null)) continue;
    const email = normalizeEmail(app.email_primary);
    if (personId && (activePeople.has(personId) || approvedPeople.has(personId))) continue;
    if (email && (staffEmails.has(email) || approvedEmails.has(email))) continue;
    if (receipts.apps.has(id) || (email && receipts.emails.has(email))) continue;
    rows.push({
      personId: id,
      fullName: String(app.full_name ?? "").trim(),
      email: String(app.email_primary ?? "").trim(),
      role: "mentee",
      relationTable: "applications"
    });
  }
  return { rows, error: null };
}

// ─────────────────────────────────────────────────────────────────────────────
// Mentee chưa có recap trong tháng (thư nhắc ngày 20) — quy ước ở lib/bulk-mail-recap-core.ts
// ─────────────────────────────────────────────────────────────────────────────

type NoRecapPerson = { id: string; full_name: string | null; email_primary: string | null; member_code: string | null; gender: string | null };
type NoRecapSource = { matches: RecapMatchRow[]; recaps: RecapRow[]; people: Map<string, NoRecapPerson> };

/**
 * Cặp, recap hợp lệ và hồ sơ của mùa — đọc MỘT lần, rồi tính được cho mọi tháng (ô chọn tháng
 * đếm sẵn nhiều tháng). Đọc hỏng bước nào thì trả lỗi cho cả nhóm: danh sách nhắc thiếu một trang
 * recap là thư nhắc gửi cho người đã đăng bài.
 */
async function readNoRecapSource(client: any, seasonId: string): Promise<{ source: NoRecapSource | null; error: string | null }> {
  const [matches, recaps] = await Promise.all([
    readAllPages<{
      id: string;
      mentee_person_id: string | null;
      mentor_person_id: string | null;
      status: string | null;
      matched_at: string | null;
      ended_at: string | null;
      updated_at: string | null;
    }>("matches", "id, mentee_person_id, mentor_person_id, status, matched_at, ended_at, updated_at", (projection) =>
      client.from("matches").select(projection).eq("season_id", seasonId)
    ),
    readAllPages<{
      id: string;
      mentee_person_id: string | null;
      meeting_date: string;
      meeting_month: string;
      status: string;
      captured_by: string | null;
      created_at: string | null;
    }>("mentoring_recaps", "id, mentee_person_id, meeting_date, meeting_month, status, captured_by, created_at", (projection) =>
      client.from("mentoring_recaps").select(projection).eq("season_id", seasonId).in("status", ["submitted", "needs_review"])
    )
  ]);
  if (matches.error || recaps.error) {
    log("listBulkRecipients:no-recap", matches.error ?? recaps.error);
    return { source: null, error: VI_ERROR };
  }

  const ids = new Set<string>();
  for (const row of matches.data) {
    if (row.mentee_person_id) ids.add(String(row.mentee_person_id));
    if (row.mentor_person_id) ids.add(String(row.mentor_person_id));
  }
  const people = await readAllPagesIn<NoRecapPerson>(
    client,
    "people",
    "id",
    Array.from(ids),
    "id, full_name, email_primary, member_code, gender"
  );
  if (people.error) {
    log("listBulkRecipients:no-recap-people", people.error);
    return { source: null, error: VI_ERROR };
  }

  return {
    source: {
      matches: matches.data.map((row) => ({
        id: String(row.id),
        menteePersonId: row.mentee_person_id ? String(row.mentee_person_id) : null,
        mentorPersonId: row.mentor_person_id ? String(row.mentor_person_id) : null,
        status: String(row.status ?? ""),
        matchedAt: row.matched_at ?? null,
        endedAt: row.ended_at ?? null,
        updatedAt: row.updated_at ?? null
      })),
      recaps: recaps.data.map((row) => ({
        menteePersonId: row.mentee_person_id ? String(row.mentee_person_id) : null,
        meetingDate: String(row.meeting_date ?? ""),
        meetingMonth: String(row.meeting_month ?? ""),
        status: String(row.status ?? ""),
        capturedBy: row.captured_by ?? null,
        createdAt: row.created_at ?? null
      })),
      people: new Map(people.data.map((row) => [String(row.id), row]))
    },
    error: null
  };
}

/** Danh sách nhắc của một tháng thành người nhận: mentee là người nhận, mentor của cặp là CC. */
function noRecapRowsFor(source: NoRecapSource, month: string): BulkRecipient[] {
  const { noRecap } = menteesWithoutRecap({ month, matches: source.matches, recaps: source.recaps });
  return noRecap.map((entry) => {
    const mentee = source.people.get(entry.menteePersonId);
    const mentor = entry.mentorPersonId ? source.people.get(entry.mentorPersonId) : undefined;
    const mentorEmail = normalizeEmailAddress(mentor?.email_primary);
    const mentorName = String(mentor?.full_name ?? "").trim() || "(chưa có tên)";
    const memberCode = String(mentee?.member_code ?? "").trim();
    const gender = String(mentee?.gender ?? "").trim();
    return {
      personId: entry.menteePersonId,
      fullName: String(mentee?.full_name ?? "").trim(),
      email: String(mentee?.email_primary ?? "").trim(),
      role: "mentee" as const,
      ...(memberCode ? { memberCode } : {}),
      ...(gender ? { gender } : {}),
      ...(mentorEmail ? { ccEmails: [mentorEmail] } : {}),
      ...(mentorEmail
        ? {}
        : {
            ccWarning: entry.mentorPersonId
              ? `mentor ${mentorName} chưa có email hợp lệ, thư gửi không CC`
              : "cặp chưa ghi mentor, thư gửi không CC"
          })
    };
  });
}

/**
 * Mentee chưa có recap trong tháng `month`, mỗi người kèm CC mentor của cặp active mới nhất.
 * Mentor thiếu email thì mentee VẪN nhận thư (thư nhắc là cho mentee) và dòng đó mang cảnh báo.
 */
async function noRecapRecipients(client: any, seasonId: string, month: string | null): Promise<RecipientRows> {
  if (!isRecapMonth(month)) return { rows: [], error: "Chưa chọn tháng cho nhóm mentee chưa có recap." };
  const read = await readNoRecapSource(client, seasonId);
  if (read.error || !read.source) return { rows: [], error: read.error ?? VI_ERROR };
  const coded = await attachLegacyCodes(client, noRecapRowsFor(read.source, month));
  if (coded.error) return coded;
  return { rows: coded.rows, error: null, label: `Mentee chưa có recap tháng ${formatRecapMonth(month)}` };
}

/**
 * Các tháng chọn được cho nhóm, mỗi tháng đếm sẵn qua ĐÚNG phép lọc + partitionRecipients mà
 * lệnh gửi dùng — con số trong ô chọn phải bằng con số người bấm gõ xác nhận.
 */
async function listRecapMonthOptions(
  seasonId: string,
  now: Date = new Date()
): Promise<{ options: RecapMonthOption[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { options: [], error: VI_ERROR };
  const read = await readNoRecapSource(client, seasonId);
  if (read.error || !read.source) return { options: [], error: read.error ?? VI_ERROR };
  const source = read.source;
  if (!source.matches.length) return { options: [], error: null };

  const earliest = source.matches
    .map((row) => vietnamDateKey(row.matchedAt))
    .filter((day): day is string => Boolean(day))
    .sort()[0];
  const currentMonth = String(vietnamDateKey(now) ?? "").slice(0, 7);
  const months = recapMonthChoices({ currentMonth, earliestMonth: earliest ? earliest.slice(0, 7) : null });

  const options = months.map((month) => {
    const partition = partitionRecipients(
      noRecapRowsFor(source, month)
        .slice()
        .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi") || a.email.localeCompare(b.email))
    );
    return {
      month,
      label: `Tháng ${formatRecapMonth(month)}`,
      sendable: partition.sendable.length,
      unreachable: partition.unreachable.length,
      ccMentors: countCcMentors(partition.sendable),
      ccMissing: partition.sendable.filter((row) => !row.ccEmails?.length).length
    };
  });
  return { options, error: null };
}

/**
 * Người nhận mail thông báo recap (VAM00044): ĐÚNG nhóm "mentee đang tham gia" sẵn có, mỗi người kèm
 * số recap trong khoảng — 0 là một con số thật (đã đọc đủ và không thấy bài nào). Đọc recap hỏng, kể
 * cả thiếu cột posted_date, là lỗi cho cả lượt: không có nhánh nào biến lỗi thành 0.
 */
export async function listRecapNoticeRecipients(input: {
  seasonId: string;
  range: RecapRange;
  /** VAM00056: dựng thêm danh sách mentor kèm bảng recap của các mentee đang liên kết. */
  withMentors?: boolean;
}): Promise<{
  partition: RecipientPartition;
  stats: RecapNoticeStats | null;
  error: string | null;
  mentors?: RecipientPartition;
}> {
  const empty: RecipientPartition = { sendable: [], unreachable: [] };
  const client = getSupabaseServiceRoleClient();
  if (!client) return { partition: empty, stats: null, error: VI_ERROR };

  const recaps = await readAllPages<{
    id: string;
    mentee_person_id: string | null;
    meeting_date: string | null;
    posted_date: string | null;
    status: string;
    captured_by: string | null;
    created_at: string | null;
    recap_url?: string | null;
  }>(
    "mentoring_recaps",
    `id, mentee_person_id, meeting_date, posted_date, status, captured_by, created_at${input.withMentors ? ", recap_url" : ""}`,
    (projection) =>
      client.from("mentoring_recaps").select(projection).eq("season_id", input.seasonId).in("status", ["submitted", "needs_review"])
  );
  if (recaps.error) {
    log("listRecapNoticeRecipients:recaps", recaps.error);
    const missing = /posted_date/.test(String((recaps.error as { message?: string })?.message ?? ""));
    return {
      partition: empty,
      stats: null,
      error: missing
        ? "Database chưa có cột ngày đăng recap (migration 20261130120000 chưa áp), nên chưa tính được số recap."
        : "Không đọc được danh sách recap, nên chưa tính được số recap. Thử lại sau ít phút."
    };
  }

  const list = await listBulkRecipients({ seasonId: input.seasonId, audience: "mentee" });
  if (list.error) return { partition: empty, stats: null, error: list.error };

  const collected = collectRecapsInRange(
    recaps.data.map((row) => ({
      menteePersonId: row.mentee_person_id ? String(row.mentee_person_id) : null,
      meetingDate: row.meeting_date,
      postedDate: row.posted_date,
      status: String(row.status ?? ""),
      capturedBy: row.captured_by,
      createdAt: row.created_at,
      url: row.recap_url ?? null
    })),
    input.range
  );
  const sendable = list.partition.sendable.map((row) => ({
    ...row,
    recapStats: { ...input.range, count: collected.byMentee.get(row.personId)?.length ?? 0 }
  }));

  let mentors: RecipientPartition | undefined;
  if (input.withMentors) {
    const built = await mentorRecapRecipients(client, input.seasonId, input.range, collected.byMentee);
    if (built.error || !built.partition) return { partition: empty, stats: null, error: built.error ?? VI_ERROR };
    mentors = built.partition;
  }

  return {
    partition: { sendable, unreachable: list.partition.unreachable },
    stats: {
      recaps: sendable.reduce((sum, row) => sum + row.recapStats.count, 0),
      zero: sendable.filter((row) => row.recapStats.count === 0).length,
      fallbackInRange: collected.fallbackInRange,
      missingPosted: collected.missingPosted,
      noDate: collected.noDate,
      unlinked: collected.unlinked
    },
    error: null,
    ...(mentors ? { mentors } : {})
  };
}

/**
 * Mentor nhận thư tổng hợp recap (VAM00056): mentor đang tham gia mùa (đúng nhóm "mentor" sẵn có) có ít
 * nhất một cặp `active` trong mùa, kèm bảng recap của CHỈ các mentee của các cặp đó. Đọc cặp hay tên
 * mentee hỏng là lỗi cả lượt — không gửi một bảng thiếu người.
 */
async function mentorRecapRecipients(
  client: any,
  seasonId: string,
  range: RecapRange,
  recapsByMentee: Map<string, Array<{ date: string; url: string | null }>>
): Promise<{ partition: RecipientPartition | null; error: string | null }> {
  const matches = await readAllPages<{ mentor_person_id: string | null; mentee_person_id: string | null; status: string | null }>(
    "matches",
    "mentor_person_id, mentee_person_id, status",
    (projection) => client.from("matches").select(projection).eq("season_id", seasonId).eq("status", "active")
  );
  if (matches.error) {
    log("listRecapNoticeRecipients:matches", matches.error);
    return { partition: null, error: VI_ERROR };
  }
  const links = matches.data.map((row) => ({
    mentorPersonId: row.mentor_person_id ? String(row.mentor_person_id) : null,
    menteePersonId: row.mentee_person_id ? String(row.mentee_person_id) : null,
    status: row.status ?? null
  }));
  const menteeIds = links.map((row) => row.menteePersonId).filter((id): id is string => Boolean(id));
  const people = await readAllPagesIn<{ id: string; full_name: string | null }>(client, "people", "id", menteeIds, "id, full_name");
  if (people.error) {
    log("listRecapNoticeRecipients:mentees", people.error);
    return { partition: null, error: VI_ERROR };
  }
  const grouped = groupMenteesByMentor({
    matches: links,
    menteeNames: new Map(people.data.map((row) => [String(row.id), String(row.full_name ?? "")])),
    recapsByMentee
  });

  const list = await listBulkRecipients({ seasonId, audience: "mentor" });
  if (list.error) return { partition: null, error: list.error };
  const sendable: BulkRecipient[] = [];
  for (const row of list.partition.sendable) {
    const entries = grouped.get(row.personId);
    if (!entries?.length) continue;
    sendable.push({ ...row, role: "mentor", recapStats: { ...range, count: mentorRecapTotal(entries) }, mentorRecap: entries });
  }
  const listed = new Set([...list.partition.sendable, ...list.partition.unreachable].map((row) => row.personId));
  const unreachable = [
    ...list.partition.unreachable.filter((row) => grouped.has(row.personId)),
    // Mentor có cặp đang hoạt động mà không còn là mentor đang tham gia mùa: nói ra, không lặng lẽ bỏ.
    ...Array.from(grouped.keys())
      .filter((id) => !listed.has(id))
      .map((id) => ({ personId: id, fullName: `Mentor ${id.slice(0, 8)}`, reason: "Không còn là mentor đang tham gia mùa" }))
  ];
  return { partition: { sendable, unreachable }, error: null };
}

/**
 * Người đã đăng ký một sự kiện của mùa — hoặc cả chuỗi mà sự kiện ấy thuộc về.
 *
 * Lấy họ tên và email từ PHIẾU ĐĂNG KÝ, không từ danh bạ: người đăng ký sự kiện
 * phần lớn chưa có trong danh bạ. Lúc viết, 25 người đăng ký Mentor Orientation
 * chỉ có 2 người có trong danh bạ; đi qua danh bạ là bỏ sót 23 người.
 *
 * Sự kiện phải thuộc đúng mùa đang gửi. Kiểm ở đây chứ không tin ô chọn: event id
 * là thứ người gửi form tự đặt được, và một id của mùa khác là gửi thư của mùa
 * này tới người của mùa kia.
 *
 * Không gồm phiếu đã huỷ và phiếu bị từ chối: người bị từ chối nhận một lá thư
 * "hẹn gặp ở buổi orientation" là một lá thư nói sai với họ.
 */
async function eventRecipients(
  client: any,
  seasonId: string,
  eventId: string | null,
  coversSeries: boolean,
  // Chỉ danh sách tùy chỉnh truyền khác "all"; nhóm `event` cũ luôn đi "all", nên danh
  // sách của nó không đổi (VAM00026).
  checkin: EventCheckinFilter = "all"
): Promise<RecipientRows> {
  if (!eventId) return { rows: [], error: "Chưa chọn sự kiện cho nhóm người đã đăng ký." };

  const anchor = await readBounded<{
    id: string;
    season_id: string | null;
    series_id: string | null;
    event_name: string | null;
    starts_at: string | null;
  }>(
    "bulk mail event",
    client.from("events").select("id, season_id, series_id, event_name, starts_at").eq("id", eventId),
    2
  );
  if (anchor.error) {
    log("listBulkRecipients:event", anchor.error);
    return { rows: [], error: VI_ERROR };
  }

  const event = anchor.data[0];
  if (!event || String(event.season_id ?? "") !== seasonId) {
    return { rows: [], error: "Sự kiện này không thuộc mùa đang gửi thư." };
  }

  const seriesId = String(event.series_id ?? "").trim();
  let eventIds = [String(event.id)];
  if (coversSeries && seriesId) {
    const siblings = await readBounded<{ id: string }>(
      "bulk mail event series",
      client
        .from("events")
        .select("id")
        .eq("series_id", seriesId)
        .eq("season_id", seasonId)
        .neq("status", "cancelled")
    );
    if (siblings.error) {
      log("listBulkRecipients:event-series", siblings.error);
      return { rows: [], error: VI_ERROR };
    }
    eventIds = Array.from(new Set(eventIds.concat(siblings.data.map((row) => String(row.id)))));
  }

  const registrations = await readAllPagesIn<{
    id: string;
    full_name: string | null;
    email: string | null;
    registration_status: string | null;
    attendance_status: string | null;
  }>(client, "event_registrations", "event_id", eventIds, "id, full_name, email, registration_status, attendance_status");
  if (registrations.error) {
    log("listBulkRecipients:event-registrations", registrations.error);
    return { rows: [], error: VI_ERROR };
  }

  const rows: BulkRecipient[] = [];
  for (const row of registrations.data) {
    const status = String(row.registration_status ?? "").trim();
    if (status === "cancelled" || status === "rejected") continue;
    if (!matchesCheckinFilter(row.attendance_status, checkin)) continue;
    rows.push({
      personId: String(row.id),
      fullName: String(row.full_name ?? "").trim(),
      email: String(row.email ?? "").trim(),
      role: "attendee",
      relationTable: "event_registrations"
    });
  }

  const name = String(event.event_name ?? "").trim() || "sự kiện";
  const when = event.starts_at ? formatDate(event.starts_at) : "";
  const checkinPart = checkin === "all" ? "" : ` · ${EVENT_CHECKIN_FILTER_LABELS[checkin].toLowerCase()}`;
  const label = `Người đã đăng ký ${name}${when ? ` · ${when}` : ""}${coversSeries && seriesId ? " (cả chuỗi)" : ""}${checkinPart}`;

  return { rows, error: null, label };
}

// ─────────────────────────────────────────────────────────────────────────────
// Danh sách tùy chỉnh (VAM00026)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tập ứng viên của một danh sách tùy chỉnh: hợp của các nguồn đã tick, cộng người thêm tay,
 * mỗi email một lá.
 *
 * Mỗi nguồn đi qua ĐÚNG hàm đọc của nhóm cũ tương ứng — membershipRecipients, staffRecipients,
 * eventRecipients — để "Mentor đang tham gia mùa này" ở đây là cùng những người với nhóm cố
 * định cùng tên, không phải một câu truy vấn thứ hai có thể trôi lệch.
 *
 * Thứ tự nguồn quyết định bản giữ lại khi trùng email: mentor/mentee → BTC → người đăng ký sự
 * kiện → người thêm tay. Một mentor cũng đăng ký sự kiện nhận thư với vai trò "mentor".
 *
 * Một nguồn đọc hỏng, sự kiện không thuộc mùa, hay một người thêm tay không thuộc mùa là lỗi
 * cho cả danh sách — không trả về một danh sách thiếu mà trông như đủ.
 */
export async function buildCustomRecipientUniverse(input: {
  seasonId: string;
  spec: CustomListSpec;
}): Promise<{ partition: RecipientPartition; error: string | null; label: string }> {
  const empty: RecipientPartition = { sendable: [], unreachable: [] };
  const label = BULK_AUDIENCE_LABELS.custom;
  const client = getSupabaseServiceRoleClient();
  if (!client) return { partition: empty, error: VI_ERROR, label };

  const { spec, seasonId } = input;
  const groups: BulkRecipient[][] = [];
  const parts: string[] = [];

  if (spec.mentor || spec.mentee) {
    const audience = spec.mentor && spec.mentee ? "both" : spec.mentor ? "mentor" : "mentee";
    const result = await membershipRecipients(client, seasonId, audience);
    if (result.error) return { partition: empty, error: result.error, label };
    groups.push(result.rows);
    if (spec.mentor) parts.push("mentor");
    if (spec.mentee) parts.push("mentee");
  }
  if (spec.staff) {
    const result = await staffRecipients(client);
    if (result.error) return { partition: empty, error: result.error, label };
    groups.push(result.rows);
    parts.push("BTC");
  }
  if (spec.event) {
    const result = await eventRecipients(client, seasonId, spec.event.eventId, spec.event.coversSeries, spec.event.checkin);
    if (result.error) return { partition: empty, error: result.error, label };
    groups.push(result.rows);
    parts.push(lowerFirstChar(result.label ?? "người đăng ký sự kiện"));
  }
  if (spec.addedPersonIds.length) {
    const result = await manualPeopleRecipients(client, seasonId, spec.addedPersonIds);
    if (result.error) return { partition: empty, error: result.error, label };
    groups.push(result.rows);
    parts.push(`${spec.addedPersonIds.length} người thêm tay`);
  }

  return {
    partition: mergeCustomSources(groups),
    error: null,
    label: parts.length ? `${label}: ${parts.join(" + ")}` : label
  };
}

function lowerFirstChar(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export type CustomListPerson = {
  personId: string;
  fullName: string;
  email: string;
  memberCode: string | null;
  role: RecipientRole;
};

/**
 * Những người trong danh bạ được phép thêm tay vào thư của mùa này.
 *
 * "Thuộc mùa" nghĩa là có một dòng membership của mùa (mọi vai trò, mọi trạng thái), có một
 * đơn của mùa, hoặc là BTC đang hoạt động (cùng email với một tài khoản trong STAFF_ROLES).
 * Người chỉ có trong danh bạ từ các mùa trước thì không: id là thứ form tự đặt được, và một
 * id bất kỳ trong danh bạ không được là một đường gửi thư của mùa này tới người không liên quan.
 *
 * Vai trò điền vào {{vai_tro}}: mentor/mentee theo membership ĐANG HOẠT ĐỘNG của mùa (mentor
 * thắng nếu có cả hai); không có thì "ban tổ chức" nếu là BTC; còn lại là "người tham dự" — chữ
 * trung tính nhất trong RECIPIENT_ROLE_WORDS cho người có liên hệ với mùa mà không đang giữ vai
 * trò nào (vd. ứng viên, mentor đã rút). Không đoán một vai trò người đó không có.
 */
async function seasonScopedPeople(
  client: any,
  seasonId: string,
  personIds: string[]
): Promise<{ people: Map<string, CustomListPerson>; error: string | null }> {
  const people = new Map<string, CustomListPerson>();
  if (!personIds.length) return { people, error: null };

  const [rows, memberships, applications, staff] = await Promise.all([
    readAllPagesIn<{ id: string; full_name: string | null; email_primary: string | null; member_code: string | null }>(
      client,
      "people",
      "id",
      personIds,
      "id, full_name, email_primary, member_code"
    ),
    readAllPagesIn<{ id: string; person_id: string; role: string | null; status: string | null }>(
      client,
      "person_season_memberships",
      "person_id",
      personIds,
      "id, person_id, role, status",
      (query) => query.eq("season_id", seasonId)
    ),
    readAllPagesIn<{ id: string; person_id: string }>(
      client,
      "applications",
      "person_id",
      personIds,
      "id, person_id",
      (query) => query.eq("season_id", seasonId)
    ),
    readBounded<{ id: string; email: string | null }>(
      "bulk mail custom staff emails",
      client.from("admin_users").select("id, email").eq("status", "active").in("role", Array.from(STAFF_ROLES))
    )
  ]);
  const failed = [rows, memberships, applications, staff].find((result) => result.error);
  if (failed) {
    log("customList:scope", failed.error);
    return { people: new Map(), error: VI_ERROR };
  }

  const staffEmails = new Set(staff.data.map((row) => normalizeEmailAddress(row.email)).filter(Boolean) as string[]);
  const inSeason = new Set<string>([
    ...memberships.data.map((row) => String(row.person_id)),
    ...applications.data.map((row) => String(row.person_id))
  ]);
  const activeRoles = new Map<string, Set<string>>();
  for (const row of memberships.data) {
    if (row.status !== "active") continue;
    const key = String(row.person_id);
    activeRoles.set(key, (activeRoles.get(key) ?? new Set()).add(String(row.role ?? "")));
  }

  for (const row of rows.data) {
    const personId = String(row.id);
    const email = String(row.email_primary ?? "").trim();
    const isStaff = Boolean(normalizeEmailAddress(email) && staffEmails.has(normalizeEmailAddress(email) as string));
    if (!inSeason.has(personId) && !isStaff) continue;
    const roles = activeRoles.get(personId);
    const role: RecipientRole = roles?.has("mentor")
      ? "mentor"
      : roles?.has("mentee")
        ? "mentee"
        : isStaff
          ? "staff"
          : "attendee";
    people.set(personId, {
      personId,
      fullName: String(row.full_name ?? "").trim(),
      email,
      memberCode: String(row.member_code ?? "").trim() || null,
      role
    });
  }
  return { people, error: null };
}

/**
 * Người thêm tay. Mọi id phải là một người thuộc mùa — một id lạ là từ chối cả danh sách, vì
 * người bấm đã thấy người đó trên màn hình, và bỏ đi lặng lẽ là gửi thiếu mà không ai biết.
 * Họ tên và email lấy từ danh bạ, nối thư về `people`.
 */
async function manualPeopleRecipients(client: any, seasonId: string, personIds: string[]): Promise<RecipientRows> {
  const scoped = await seasonScopedPeople(client, seasonId, personIds);
  if (scoped.error) return { rows: [], error: scoped.error };
  const missing = personIds.filter((id) => !scoped.people.has(id)).length;
  if (missing) {
    return {
      rows: [],
      error: `${missing} người thêm tay không còn trong hệ thống hoặc không thuộc mùa này. Bỏ họ ra rồi xem lại danh sách.`
    };
  }
  return {
    rows: personIds.map((id) => {
      const person = scoped.people.get(id) as CustomListPerson;
      return {
        personId: person.personId,
        fullName: person.fullName,
        email: person.email,
        role: person.role,
        relationTable: "people" as const
      };
    }),
    error: null
  };
}

/** Bao nhiêu dòng danh bạ quét qua cho một lần tìm, và bao nhiêu người trả về. */
const PEOPLE_SEARCH_SCAN = 200;
const PEOPLE_SEARCH_RESULTS = 20;

/**
 * Tìm người trong danh bạ để thêm tay — theo họ tên, email hoặc mã thành viên.
 *
 * Chỉ trả về người thuộc mùa (seasonScopedPeople), để ô tìm không gợi ý người mà lệnh gửi sẽ
 * từ chối. Bỏ các ký tự có nghĩa trong cú pháp lọc của PostgREST (dấu phẩy, ngoặc, nháy) và ký
 * tự đại diện của LIKE: chữ người gõ là chữ để tìm, không phải một bộ lọc.
 */
export async function searchCustomListPeople(input: {
  seasonId: string;
  query: string;
}): Promise<{ rows: CustomListPerson[]; error: string | null }> {
  const cleaned = String(input.query ?? "")
    .replace(/[,()"'%_*:\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 2) return { rows: [], error: "Gõ ít nhất 2 ký tự để tìm." };

  const client = getSupabaseServiceRoleClient();
  if (!client) return { rows: [], error: VI_ERROR };

  const pattern = `%${cleaned}%`;
  const { data, error } = await client
    .from("people")
    .select("id")
    .or(`full_name.ilike.${pattern},email_primary.ilike.${pattern},member_code.ilike.${pattern}`)
    .limit(PEOPLE_SEARCH_SCAN);
  if (error) {
    log("customList:search", error);
    return { rows: [], error: VI_ERROR };
  }

  const ids = Array.from(new Set(((data ?? []) as Array<{ id: string }>).map((row) => String(row.id))));
  const scoped = await seasonScopedPeople(client, input.seasonId, ids);
  if (scoped.error) return { rows: [], error: scoped.error };

  const rows = Array.from(scoped.people.values())
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi") || a.email.localeCompare(b.email))
    .slice(0, PEOPLE_SEARCH_RESULTS);
  return { rows, error: null };
}

const FROZEN_SOURCES = new Set<RecipientSource>(["people", "admin_users", "event_registrations", "applications", "external"]);
const FROZEN_ROLES = new Set<RecipientRole>(["mentor", "mentee", "staff", "attendee", "external"]);

/**
 * Danh sách đã chốt của một lô `custom`, đúng thứ tự lúc chốt.
 *
 * Số dòng phải bằng `requested_count` của lô: ít hơn nghĩa là lần ghi danh sách đã hỏng giữa
 * chừng, và đi tiếp với nửa danh sách là gửi thiếu mà lô vẫn báo "xong".
 */
async function readFrozenRecipients(
  client: any,
  batch: EmailBatchRow
): Promise<{ partition: RecipientPartition; error: string | null }> {
  const empty: RecipientPartition = { sendable: [], unreachable: [] };
  // Chỉ lô nhóm "chưa có recap" mang CC; lô custom đọc đúng các cột như trước.
  const withCc = batch.audience === RECAP_AUDIENCE;
  // Chỉ lô thông báo recap đọc cột số liệu: lô khác chạy được cả khi migration VAM00044 chưa áp.
  const withStats = batch.audience === RECAP_NOTICE_AUDIENCE;
  // Lô custom đọc thêm dữ liệu chốt từ file Excel / hồ sơ khớp (VAM00057 đợt 2). Cột đã có từ VAM00044.
  const withCustom = batch.audience === "custom";
  const result = await readAllPages<{
    id: string;
    position: number;
    relation_table: string;
    relation_id: string | null;
    email: string;
    full_name: string;
    role: string;
    cc_emails?: unknown;
    merge_values?: unknown;
  }>(
    "email_batch_recipients",
    `id, position, relation_table, relation_id, email, full_name, role${withCc ? ", cc_emails" : ""}${withStats || withCustom ? ", merge_values" : ""}`,
    (projection) => client.from("email_batch_recipients").select(projection).eq("batch_id", batch.id)
  );
  if (result.error) {
    log("runEmailBatch:frozen", result.error);
    return { partition: empty, error: VI_ERROR };
  }

  const broken = "Danh sách đã chốt của lô này không đầy đủ. Vui lòng mở lô mới.";
  if (!result.data.length || result.data.length !== batch.requestedCount) return { partition: empty, error: broken };

  const sendable: BulkRecipient[] = [];
  for (const row of result.data.slice().sort((a, b) => Number(a.position) - Number(b.position))) {
    const email = normalizeEmailAddress(row.email);
    const source = row.relation_table as RecipientSource;
    const role = row.role as RecipientRole;
    if (!email || !FROZEN_SOURCES.has(source) || !FROZEN_ROLES.has(role)) return { partition: empty, error: broken };
    // Người ngoài VAM (VAM00027) không trỏ vào hồ sơ nào: id của họ là id dòng chốt, để sổ thư nối
    // lá thư về đúng dòng này. Dòng VAM mà thiếu relation_id, hay dòng ngoài mà lại có, là danh sách hỏng.
    const external = source === "external";
    if (external !== (row.relation_id === null || row.relation_id === undefined)) return { partition: empty, error: broken };
    // CC đã chốt phải đọc lại được nguyên vẹn: một địa chỉ hỏng ở đây là CC lặng lẽ biến mất ở
    // lần "Gửi tiếp", trong khi người bấm đã xác nhận lô có CC.
    let ccEmails: string[] = [];
    if (withCc) {
      if (!Array.isArray(row.cc_emails)) return { partition: empty, error: broken };
      ccEmails = row.cc_emails.map((cc) => normalizeEmailAddress(cc) ?? "");
      if (ccEmails.some((cc) => !cc)) return { partition: empty, error: broken };
    }
    const recapStats = withStats ? readRecapMergeValues(row.merge_values) : null;
    if (withStats && !recapStats) return { partition: empty, error: broken };
    // Dòng mentor của lô thông báo recap mang bảng tổng hợp (VAM00056); đọc hỏng thì không gửi bảng thiếu.
    const mentorRecap = withStats && role === "mentor" ? readMentorRecapMergeValues(row.merge_values) : null;
    if (withStats && role === "mentor" && !mentorRecap) return { partition: empty, error: broken };
    const custom = withCustom ? docGiaTriLoTuyChinh(row.merge_values) : null;
    if (custom && !custom.ok) return { partition: empty, error: broken };
    // Hồ sơ khớp chỉ gắn với người ngoài; dòng VAM đã có hồ sơ của mình.
    if (custom?.ok && custom.hoSoId && !external) return { partition: empty, error: broken };
    sendable.push({
      personId: external ? String(row.id) : String(row.relation_id),
      fullName: String(row.full_name ?? "").trim(),
      email,
      role,
      relationTable: source,
      ...(ccEmails.length ? { ccEmails } : {}),
      ...(recapStats ? { recapStats } : {}),
      ...(mentorRecap ? { mentorRecap } : {}),
      ...(custom?.ok && Object.keys(custom.fileValues).length ? { fileValues: custom.fileValues } : {}),
      ...(custom?.ok && custom.hoSoId ? { hoSoId: custom.hoSoId } : {})
    });
  }
  const details = await attachFrozenPeopleDetails(client, sendable);
  if (details.error) return { partition: empty, error: details.error };
  return { partition: { sendable, unreachable: [] }, error: null };
}

/**
 * Mã thành viên và giới tính cho các dòng chốt (VAM00024, VAM00029), đọc LÚC GỬI chứ không chốt vào
 * lô: mã được cấp hay sửa giữa hai lần "Gửi tiếp" thì thư sau mang mã đúng, và bảng danh sách chốt
 * không phải giữ thêm dữ liệu cá nhân nào.
 *
 * Dòng nối về `people`: mã mới trong `people.member_code`, chưa có thì mã cũ theo vai trò
 * (attachLegacyCodes) — cùng quy tắc với các nhóm đọc từ danh bạ.
 *
 * Dòng nối về phiếu đăng ký sự kiện: xem attachRegistrationPeopleDetails. Dòng nối về tài khoản BTC
 * không có hai giá trị này — như nhóm "Ban tổ chức" — nên ô của họ để trống.
 *
 * Đọc hỏng thì báo lỗi cho cả lượt, không gửi thư với ô mã lặng lẽ trống.
 */
async function attachFrozenPeopleDetails(client: any, rows: BulkRecipient[]): Promise<{ error: string | null }> {
  const people = rows.filter((row) => (row.relationTable ?? "people") === "people");
  if (people.length) {
    const read = await readAllPagesIn<{ id: string; member_code: string | null; gender: string | null }>(
      client,
      "people",
      "id",
      people.map((row) => row.personId),
      "id, member_code, gender"
    );
    if (read.error) {
      log("runEmailBatch:frozen-people", read.error);
      return { error: VI_ERROR };
    }
    const byId = new Map(read.data.map((row) => [String(row.id), row]));
    for (const row of people) {
      const found = byId.get(row.personId);
      const memberCode = String(found?.member_code ?? "").trim();
      const gender = String(found?.gender ?? "").trim();
      if (memberCode) row.memberCode = memberCode;
      if (gender) row.gender = gender;
    }

    // Chỉ dòng `people`: id của dòng BTC hay phiếu đăng ký không phải person_id của hồ sơ nào.
    const legacy = await attachLegacyCodes(client, people);
    if (legacy.error) return { error: legacy.error };
  }

  // Người ngoài đã khớp chắc một hồ sơ lúc mở lô (VAM00057 đợt 2): mã và giới tính đọc LÚC GỬI theo đúng
  // hồ sơ đã chốt, như dòng `people`. Chỉ mã mới — vai trò trong lô là khách mời, không tra mã cũ.
  const matched = rows.filter((row) => row.relationTable === "external" && row.hoSoId);
  if (matched.length) {
    const read = await readAllPagesIn<{ id: string; member_code: string | null; gender: string | null }>(
      client,
      "people",
      "id",
      matched.map((row) => String(row.hoSoId)),
      "id, member_code, gender"
    );
    if (read.error) {
      log("runEmailBatch:frozen-external-people", read.error);
      return { error: VI_ERROR };
    }
    const byId = new Map(read.data.map((row) => [String(row.id), row]));
    for (const row of matched) {
      const found = byId.get(String(row.hoSoId));
      const memberCode = String(found?.member_code ?? "").trim();
      const gender = String(found?.gender ?? "").trim();
      if (memberCode) row.memberCode = memberCode;
      if (gender) row.gender = gender;
    }
  }

  const registrations = rows.filter((row) => row.relationTable === "event_registrations");
  if (registrations.length) return attachRegistrationPeopleDetails(client, registrations);
  return { error: null };
}

/**
 * Dòng chốt nối về phiếu đăng ký sự kiện (VAM00029): nguồn "người đăng ký sự kiện" của Danh sách
 * tùy chỉnh. Phần lớn người check-in là mentee đã có mã, nên để trống ô mã của họ là thư sai.
 *
 * Nối bằng email đã chuẩn hoá (trim + lowercase, như normalizeEmailAddress), và chỉ khi email khớp
 * ĐÚNG MỘT hồ sơ `people`. Hai hồ sơ cùng email thì không biết mã nào là của người nhận: để trống,
 * không đoán. Không khớp hồ sơ nào (khách ngoài chương trình) cũng trống.
 *
 * Không dùng `event_registrations.linked_person_id`: cột đó ghi một lần lúc đăng ký bằng phép
 * `.find()` đầu tiên trên các hồ sơ cùng email (gặp hồ sơ trùng thì lấy bừa một), không cập nhật khi
 * hồ sơ được tạo sau, và đọc nó là đọc lại một bảng nguồn lúc gửi. Email trong dòng chốt chính là
 * địa chỉ nhận thư, nên "mã của chính người nhận" là mã của hồ sơ mang đúng địa chỉ đó.
 *
 * Chỉ mã mới (`people.member_code`): vai trò trong lô là "người tham dự", không phải mentor hay
 * mentee, nên không có bảng mã cũ nào đúng vai trò để tra (attachLegacyCodes) — tra mã cũ theo một
 * vai trò người đó không mang trong lô là lối gán nhầm mã mentor cho mentee. Giới tính gắn vào cho đủ
 * hồ sơ, nhưng {{xung_ho}} vẫn chỉ có ở vai trò mentor (buildRecipientValues).
 *
 * Đọc cả danh bạ một lần thay vì hỏi từng email: so khớp không phân biệt hoa thường mà PostgREST
 * nhận qua `in` thì phân biệt, còn hỏi từng email là hàng nghìn lời gọi cho một lô lớn. Danh bạ vài
 * nghìn dòng là vài trang đọc.
 */
async function attachRegistrationPeopleDetails(
  client: any,
  rows: BulkRecipient[]
): Promise<{ error: string | null }> {
  const read = await readAllPages<{ id: string; email_primary: string | null; member_code: string | null; gender: string | null }>(
    "people",
    "id, email_primary, member_code, gender",
    (projection) => client.from("people").select(projection)
  );
  if (read.error) {
    log("runEmailBatch:frozen-registration-people", read.error);
    return { error: VI_ERROR };
  }

  const byEmail = new Map<string, Array<{ member_code: string | null; gender: string | null }>>();
  for (const person of read.data) {
    const email = normalizeEmailAddress(person.email_primary);
    if (!email) continue;
    byEmail.set(email, (byEmail.get(email) ?? []).concat(person));
  }

  for (const row of rows) {
    const email = normalizeEmailAddress(row.email);
    const matches = email ? byEmail.get(email) ?? [] : [];
    if (matches.length !== 1) continue;
    const memberCode = String(matches[0].member_code ?? "").trim();
    const gender = String(matches[0].gender ?? "").trim();
    if (memberCode) row.memberCode = memberCode;
    if (gender) row.gender = gender;
  }
  return { error: null };
}

/**
 * Migration 20261217200000 (VAM00057 đợt 2) đã áp chưa: lô custom chốt được `merge_values` không.
 * Không gọi được (chưa áp, lỗi mạng) thì coi như CHƯA — tắt ánh xạ, gửi như trước; không mở lô rồi mới vỡ.
 */
export async function anhXaTepDaBat(): Promise<boolean> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return false;
  try {
    const { data, error } = await client.rpc("email_custom_merge_values_enabled");
    return !error && data === true;
  } catch {
    return false;
  }
}

/**
 * Danh bạ để đối chiếu người ngoài (VAM00057 đợt 2): id, họ tên, email, SĐT, mã, giới tính.
 * Đọc cả danh bạ một lần như attachRegistrationPeopleDetails. Chỉ dùng trong máy chủ; ra màn hình chỉ
 * có họ tên hồ sơ trong lời cảnh báo, không có email / SĐT của hồ sơ.
 */
export async function readPeopleForMatching(): Promise<{ rows: HoSoDoiChieu[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { rows: [], error: VI_ERROR };
  const read = await readAllPages<{
    id: string;
    full_name: string | null;
    email_primary: string | null;
    phone_primary: string | null;
    member_code: string | null;
    gender: string | null;
  }>("people", "id, full_name, email_primary, phone_primary, member_code, gender", (projection) =>
    client.from("people").select(projection)
  );
  if (read.error) {
    log("readPeopleForMatching", read.error);
    return { rows: [], error: VI_ERROR };
  }
  return {
    rows: read.data.map((row) => ({
      id: String(row.id),
      fullName: String(row.full_name ?? "").trim(),
      email: normalizeEmailAddress(row.email_primary),
      phone: row.phone_primary ?? null,
      memberCode: row.member_code ?? null,
      gender: row.gender ?? null
    })),
    error: null
  };
}

/** Mỗi lần ghi danh sách chốt bao nhiêu dòng. */
const FREEZE_CHUNK = 500;

/**
 * Mở một lô `custom` và chốt danh sách người nhận vào nó.
 *
 * Hai bước không nằm trong một transaction (PostgREST), nên bước hai hỏng thì lô bị ĐÓNG
 * (failed) ngay — chưa lá thư nào đi, và "Gửi tiếp" không bao giờ chạy trên một danh sách
 * chốt dở. readFrozenRecipients còn kiểm lại số dòng, phòng cả khi lần đóng lô cũng hỏng.
 */
export async function createCustomEmailBatch(input: {
  seasonId: string;
  kind: TemplateKind;
  templateId: string;
  recipients: BulkRecipient[];
  /** Nội dung thư + tệp của lượt gửi, để chặn mở hai lô giống hệt (VAM00068). */
  noiDungLuot?: unknown[];
  note: string;
  actorAdminUserId: string | null;
}): Promise<{ batch: EmailBatchRow | null; error: string | null }> {
  return createFrozenEmailBatch({ ...input, audience: "custom" });
}

/**
 * Mở một lô nhóm "Mentee chưa có recap trong tháng" và chốt danh sách (kèm CC từng thư) vào nó.
 * Cùng đường chốt với lô custom: "Gửi tiếp" đọc danh sách chốt, không dựng lại từ dữ liệu recap
 * đã đổi sau lúc bấm (xem migration 20261120150000).
 */
export async function createNoRecapEmailBatch(input: {
  seasonId: string;
  kind: TemplateKind;
  templateId: string;
  month: string;
  recipients: BulkRecipient[];
  /** Nội dung thư + tệp của lượt gửi, để chặn mở hai lô giống hệt (VAM00068). */
  noiDungLuot?: unknown[];
  note: string;
  actorAdminUserId: string | null;
}): Promise<{ batch: EmailBatchRow | null; error: string | null }> {
  if (!isRecapMonth(input.month)) return { batch: null, error: "Chưa chọn tháng cho nhóm mentee chưa có recap." };
  return createFrozenEmailBatch({ ...input, audience: RECAP_AUDIENCE, audienceMonth: input.month });
}

/** Mở lô thông báo recap (VAM00044) và chốt số liệu từng người; "Gửi tiếp" không đếm lại recap. */
export async function createRecapNoticeEmailBatch(input: {
  seasonId: string;
  kind: TemplateKind;
  templateId: string;
  recipients: BulkRecipient[];
  /** Nội dung thư + tệp của lượt gửi, để chặn mở hai lô giống hệt (VAM00068). */
  noiDungLuot?: unknown[];
  note: string;
  actorAdminUserId: string | null;
}): Promise<{ batch: EmailBatchRow | null; error: string | null }> {
  if (input.recipients.some((row) => !row.recapStats)) {
    return { batch: null, error: "Có người nhận chưa có số liệu recap, nên không mở lô." };
  }
  return createFrozenEmailBatch({ ...input, audience: RECAP_NOTICE_AUDIENCE });
}

async function createFrozenEmailBatch(input: {
  seasonId: string;
  kind: TemplateKind;
  templateId: string;
  audience: "custom" | typeof RECAP_AUDIENCE | typeof RECAP_NOTICE_AUDIENCE;
  audienceMonth?: string;
  recipients: BulkRecipient[];
  /** Nội dung thư + tệp của lượt gửi, để chặn mở hai lô giống hệt (VAM00068). */
  noiDungLuot?: unknown[];
  note: string;
  actorAdminUserId: string | null;
}): Promise<{ batch: EmailBatchRow | null; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { batch: null, error: VI_ERROR };
  if (!input.recipients.length) return { batch: null, error: "Danh sách chưa có ai được chọn." };

  const created = await createEmailBatch({
    seasonId: input.seasonId,
    kind: input.kind,
    templateId: input.templateId,
    audience: input.audience,
    ...(input.audience === RECAP_AUDIENCE ? { audienceMonth: input.audienceMonth } : {}),
    requestedCount: input.recipients.length,
    ...(input.noiDungLuot ? { luotGui: { noiDung: input.noiDungLuot, recipients: input.recipients } } : {}),
    note: input.note,
    actorAdminUserId: input.actorAdminUserId
  });
  if (created.error || !created.batch) return created;
  const batch = created.batch;

  for (let start = 0; start < input.recipients.length; start += FREEZE_CHUNK) {
    const chunk = input.recipients.slice(start, start + FREEZE_CHUNK).map((row, index) => ({
      batch_id: batch.id,
      position: start + index,
      relation_table: row.relationTable ?? "people",
      // Người ngoài VAM không có hồ sơ để trỏ vào (VAM00027); ràng buộc trong database bắt đúng điều này.
      relation_id: row.relationTable === "external" ? null : row.personId,
      email: row.email,
      full_name: row.fullName,
      role: row.role,
      // Lô custom ghi đúng các cột như trước; lô "chưa có recap" ghi CC của từng thư.
      ...(input.audience === RECAP_AUDIENCE ? { cc_emails: row.ccEmails ?? [] } : {}),
      ...(input.audience === "custom" && giaTriLoTuyChinh(row)
        ? { merge_values: giaTriLoTuyChinh(row) }
        : {}),
      ...(input.audience === RECAP_NOTICE_AUDIENCE && row.recapStats
        ? { merge_values: row.mentorRecap ? toMentorRecapMergeValues(row.recapStats, row.mentorRecap) : toRecapMergeValues(row.recapStats) }
        : {})
    }));
    const { error } = await client.from("email_batch_recipients").insert(chunk);
    if (error) {
      log("createCustomEmailBatch:freeze", error);
      const { error: closeError } = await client
        .from("email_batches")
        .update({ status: "failed", completed_at: new Date().toISOString() })
        .eq("id", batch.id);
      if (closeError) log("createCustomEmailBatch:close", closeError);
      return { batch: null, error: "Không chốt được danh sách người nhận. Lô đã đóng, chưa lá thư nào đi." };
    }
  }
  return { batch, error: null };
}

export type EmailBatchRow = {
  id: string;
  seasonId: string;
  kind: TemplateKind;
  templateId: string | null;
  /**
   * Đối tượng nhận thư, chốt lúc mở lô.
   *
   * Lần chạy tiếp theo đọc từ đây chứ không nhận từ màn hình — một lô mở cho
   * mentor mà bấm tiếp được với mentee thì những người chưa từng nằm trong lô
   * ấy nhận thư như thể họ có.
   *
   * Nullable trong database vì cột được thêm sau; ở đây null nghĩa là lô cũ
   * không dùng tiếp được, và `runEmailBatch` từ chối nó.
   */
  audience: BulkAudience | null;
  /** Sự kiện của nhóm `event`, chốt lúc mở lô. Null với mọi nhóm khác. */
  audienceEventId: string | null;
  /** Nhóm `event` có gồm cả các buổi khác cùng chuỗi không. */
  audienceCoversSeries: boolean;
  /** Tháng `YYYY-MM` của nhóm `mentee_no_recap_month`, chốt lúc mở lô. Null với mọi nhóm khác. */
  audienceMonth?: string | null;
  status: "running" | "completed" | "failed";
  requestedCount: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  note: string | null;
  createdAt: string;
  completedAt: string | null;
};

function toBatch(raw: Record<string, unknown>): EmailBatchRow {
  return {
    id: String(raw.id),
    seasonId: String(raw.season_id),
    kind: raw.kind as TemplateKind,
    templateId: raw.template_id ? String(raw.template_id) : null,
    audience: isBulkAudience(raw.audience) ? raw.audience : null,
    audienceEventId: raw.audience_event_id ? String(raw.audience_event_id) : null,
    audienceCoversSeries: raw.audience_covers_series === true,
    audienceMonth: isRecapMonth(raw.audience_month) ? raw.audience_month : null,
    status: raw.status as EmailBatchRow["status"],
    requestedCount: Number(raw.requested_count ?? 0),
    sentCount: Number(raw.sent_count ?? 0),
    skippedCount: Number(raw.skipped_count ?? 0),
    failedCount: Number(raw.failed_count ?? 0),
    note: raw.note ? String(raw.note) : null,
    createdAt: String(raw.created_at ?? ""),
    completedAt: raw.completed_at ? String(raw.completed_at) : null
  };
}

const BATCH_COLUMNS =
  "id, season_id, kind, template_id, audience, audience_event_id, audience_covers_series, audience_month, status, requested_count, sent_count, skipped_count, failed_count, note, created_at, completed_at";

export async function listEmailBatches(
  seasonId: string,
  limit = 20
): Promise<{ rows: EmailBatchRow[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { rows: [], error: VI_ERROR };

  const { data, error } = await client
    .from("email_batches")
    .select(BATCH_COLUMNS)
    .eq("season_id", seasonId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    log("listEmailBatches", error);
    return { rows: [], error: VI_ERROR };
  }
  return { rows: ((data ?? []) as Record<string, unknown>[]).map(toBatch), error: null };
}

/** Id cho lô của lượt gửi này, hoặc lý do không mở lô. Không tra được thì không mở (fail-closed). */
async function idChoLuotGui(
  client: any,
  input: {
    seasonId: string;
    templateId: string;
    audience: BulkAudience;
    audienceEventId?: string | null;
    audienceCoversSeries?: boolean;
    audienceMonth?: string | null;
    luotGui: { noiDung: unknown[]; recipients: BulkRecipient[] };
  }
): Promise<{ id: string | null; error: string | null }> {
  const dau = dauLuotGui({
    chung: [
      input.seasonId,
      input.templateId,
      input.audience,
      input.audienceEventId ?? null,
      input.audienceCoversSeries === true,
      input.audienceMonth ?? null,
      input.luotGui.noiDung
    ],
    nguoiNhan: input.luotGui.recipients.map((row) => [
      row.email,
      row.fullName,
      row.ccEmails ?? [],
      giaTriLoTuyChinh(row) ?? null,
      row.recapStats ?? null,
      row.mentorRecap ?? null
    ])
  });
  const ids = idLoCuaLuotGui(dau, Date.now());
  const { data, error } = await client.from("email_batches").select("id, status").in("id", [...ids.hienTai, ...ids.truoc]);
  if (error) {
    log("createEmailBatch:chongTrung", error);
    return { id: null, error: VI_ERROR };
  }
  const rows = (data ?? []) as Array<{ id: string; status: string }>;
  if (rows.some((row) => row.status !== "failed")) return { id: null, error: LO_TRUNG_MESSAGE };
  const used = new Set(rows.map((row) => String(row.id)));
  const id = ids.hienTai.find((value) => !used.has(value)) ?? null;
  return id ? { id, error: null } : { id: null, error: "Lượt gửi này đã lỗi nhiều lần liên tiếp. Chờ vài phút rồi thử lại." };
}

export async function createEmailBatch(input: {
  seasonId: string;
  kind: TemplateKind;
  templateId: string;
  audience: BulkAudience;
  audienceEventId?: string | null;
  audienceCoversSeries?: boolean;
  /** Chỉ nhóm `mentee_no_recap_month`. */
  audienceMonth?: string | null;
  requestedCount: number;
  note: string;
  actorAdminUserId: string | null;
  /** Có thì hai lượt gửi giống hệt trong vài phút chỉ mở được MỘT lô (VAM00068). */
  luotGui?: { noiDung: unknown[]; recipients: BulkRecipient[] };
}): Promise<{ batch: EmailBatchRow | null; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { batch: null, error: VI_ERROR };

  // Nhóm "chưa có recap" không có tháng là lô không dựng lại được; chặn ở đây thay vì để CHECK
  // của database ném lỗi khó hiểu giữa thao tác gửi.
  if (input.audience === RECAP_AUDIENCE && !isRecapMonth(input.audienceMonth)) {
    return { batch: null, error: "Chưa chọn tháng cho nhóm mentee chưa có recap." };
  }

  const luot = input.luotGui ? await idChoLuotGui(client, { ...input, luotGui: input.luotGui }) : null;
  if (luot?.error) return { batch: null, error: luot.error };

  const { data, error } = await client
    .from("email_batches")
    .insert({
      ...(luot?.id ? { id: luot.id } : {}),
      season_id: input.seasonId,
      kind: input.kind,
      template_id: input.templateId,
      audience: input.audience,
      // Chỉ nhóm `event` mang sự kiện. Ràng buộc hình dạng trong database cũng
      // bắt điều này; ghi đúng ngay từ đây để không lô nào bị từ chối lúc mở.
      audience_event_id: input.audience === "event" ? input.audienceEventId ?? null : null,
      audience_covers_series: input.audience === "event" && input.audienceCoversSeries === true,
      // Chỉ thêm khoá khi là nhóm mới: lô nhóm cũ ghi đúng các cột như trước.
      ...(input.audience === RECAP_AUDIENCE ? { audience_month: input.audienceMonth } : {}),
      requested_count: input.requestedCount,
      note: input.note,
      created_by: input.actorAdminUserId,
      status: "running"
    })
    .select(BATCH_COLUMNS)
    .single();

  if (error || !data) {
    // 23505 trên id tự tính: yêu cầu giống hệt vừa mở lô này trước ta một nhịp.
    if (luot?.id && (error as { code?: string } | null)?.code === "23505") {
      return { batch: null, error: LO_TRUNG_MESSAGE };
    }
    log("createEmailBatch", error);
    // 23514 = CHECK chặn nhóm mới: migration VAM00044 chưa áp. Chưa dòng nào được ghi.
    if (input.audience === RECAP_NOTICE_AUDIENCE && (error as { code?: string } | null)?.code === "23514") {
      return { batch: null, error: "Database chưa áp migration mail thông báo recap (20261130150000). Chưa mở lô, chưa lá thư nào đi." };
    }
    return { batch: null, error: VI_ERROR };
  }
  return { batch: toBatch(data as Record<string, unknown>), error: null };
}

/** Các địa chỉ đã có kết quả trong lô này, để lần chạy sau không gửi lại. */
/** Dòng sổ thư của một lá bị nhà cung cấp trả 429 (lib/email.ts ghi "Brevo HTTP 429: …" / "Resend HTTP 429: …"). */
function isRateLimitedRow(row: { status?: string | null; error?: string | null }): boolean {
  return row.status === "failed" && /\bHTTP 429\b/.test(String(row.error ?? ""));
}

/** Bao nhiêu lá lỗi nhà cung cấp LIÊN TIẾP (không phải 429) thì dừng lần chạy: nhà cung cấp đang hỏng. */
const PROVIDER_FAILURE_STREAK_STOP = 5;

async function alreadyHandled(batchId: string): Promise<{ emails: string[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { emails: [], error: VI_ERROR };

  const emails: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("outbound_emails")
      .select("to_email, status, error")
      .eq("batch_id", batchId)
      .range(from, from + PAGE - 1);

    if (error) {
      log("alreadyHandled", error);
      return { emails: [], error: VI_ERROR };
    }
    const rows = (data ?? []) as Array<{ to_email: string; status?: string | null; error?: string | null }>;
    for (const row of rows) {
      // Lá bị nhà cung cấp từ chối vì 429, hoặc bị cấu hình chặn (cổng gửi đóng), CHƯA đi: lần sau
      // phải gửi lại người này. Mọi dòng khác (đã gửi, lỗi khác) là đã xử lý — gửi lại lỗi vĩnh viễn
      // (422…) chỉ lặp lỗi mãi.
      if (isRateLimitedRow(row) || row.status === "skipped") continue;
      emails.push(String(row.to_email ?? ""));
    }
    if (rows.length < PAGE) break;
  }
  return { emails, error: null };
}

export type BulkRunResult = {
  ok: boolean;
  sent: number;
  failed: number;
  skipped: number;
  remaining: number;
  /** Người không nhận được thư, kèm lý do — tối đa vài dòng để còn đọc nổi. */
  problems: string[];
  error: string | null;
  /**
   * Nhà cung cấp trả 429 (chạm giới hạn tốc độ / hạn mức) nên lần chạy DỪNG ngay, không đốt phần
   * còn lại của danh sách từng lá một. Lá bị 429 không tính là đã xử lý: nó còn trong `remaining`
   * và lần sau được gửi lại. Nút "Gửi tiếp tới hết" dừng theo cờ này.
   */
  rateLimited?: boolean;
  /**
   * Số lá trong `failed` vì thiếu dữ liệu điền ô: KHÔNG ghi sổ, nên lần chạy sau gặp lại đúng người
   * đó. Không được tính là "tiến được" — nếu không, vòng tự gửi chạy rỗng mãi trên cùng nhóm lỗi.
   */
  fillFailed?: number;
  /** Dừng vì nhiều lá lỗi nhà cung cấp liên tiếp (không phải 429): đừng đốt cả lô thành "lỗi". */
  providerTrouble?: boolean;
  /** Lô đang được một lần chạy khác giữ (khoá lô): lần này không gửi lá nào. */
  busy?: boolean;
  /**
   * Dừng vì cấu hình đang chặn gửi thư (lá "bị cấu hình chặn" đầu tiên). Cổng đóng là trạng thái
   * chung: mọi lá sau cũng bị chặn, nên đi tiếp chỉ đốt cả lô thành "bị chặn".
   */
  configBlocked?: boolean;
};

/**
 * Gửi phần tiếp theo của một lô.
 *
 * Dừng lại khi hết chỉ tiêu của một lần chạy hoặc hết ngân sách thời gian, tuỳ
 * cái nào tới trước, rồi báo còn bao nhiêu người. Lô chỉ được đánh dấu xong khi
 * thật sự không còn ai.
 *
 * Một bức thư hỏng KHÔNG dừng cả lô: nó được đếm, được nêu tên, và lô đi tiếp.
 * Những người đã nhận thì đã nhận — nói đúng điều đó có ích hơn là dừng lại và
 * để phần còn lại không bao giờ đi.
 */
export async function runEmailBatch(input: {
  batch: EmailBatchRow;
  seasonCode: string;
  subject: string;
  body: string;
  /** HTML đã lưu của mẫu thiết kế (VAM00038). null / thiếu = thư chữ thuần, đi y như trước. */
  bodyHtml?: string | null;
  now?: () => number;
  /**
   * Mốc lệnh bắt đầu (cùng thước với `now`). Lệnh mở lô đã tốn thời gian dựng danh sách và chốt
   * lô TRƯỚC khi gọi tới đây; ngân sách phải tính cả quãng đó, không thì lần chạy đầu vượt
   * `maxDuration` của trang. Thiếu thì tính từ lúc vào hàm.
   */
  startedAt?: number;
}): Promise<BulkRunResult> {
  const client = getSupabaseServiceRoleClient();
  if (!client) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, remaining: 0, problems: [], error: VI_ERROR };
  }

  // Lô không nhớ mình gửi cho ai thì không đi tiếp được. Đoán bằng một giá
  // trị mặc định là gửi thư cho những người chưa từng nằm trong lô ấy.
  const audience = input.batch.audience;
  if (!audience) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      remaining: 0,
      problems: [],
      error: "Lô này không ghi lại đối tượng nhận thư. Vui lòng mở lô mới."
    };
  }

  const now = input.now ?? (() => Date.now());
  const startedAt = typeof input.startedAt === "number" && Number.isFinite(input.startedAt) ? input.startedAt : now();

  // Nhóm `event` mà lô không nhớ sự kiện nào thì cũng như lô không nhớ gửi cho
  // ai: dựng lại danh sách bằng một giá trị đoán là gửi nhầm người.
  if (audience === "event" && !input.batch.audienceEventId) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      remaining: 0,
      problems: [],
      error: "Lô này không ghi lại sự kiện của nhóm người nhận. Vui lòng mở lô mới."
    };
  }

  if (audience === RECAP_AUDIENCE && !input.batch.audienceMonth) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      remaining: 0,
      problems: [],
      error: "Lô này không ghi lại tháng của nhóm mentee chưa có recap. Vui lòng mở lô mới."
    };
  }

  // Khoá lô (migration 20261120190000): một lô chỉ có MỘT lần chạy tại một thời điểm. Hai lần chạy
  // chồng nhau (hai tab, hai admin, "Gửi tiếp tới hết" ở tab này và "Gửi tiếp" ở tab kia) cùng đọc
  // một danh sách còn lại và cùng gửi — mỗi người nhận hai lá. Không xin được khoá thì không gửi;
  // không đọc được khoá cũng không gửi (fail-closed).
  const token = randomUUID();
  const claim = await client.rpc("email_batch_claim_run", {
    p_batch_id: input.batch.id,
    p_token: token,
    p_seconds: BULK_RUN_LEASE_SECONDS
  });
  if (claim.error) {
    log("runEmailBatch:claim", claim.error);
    return { ok: false, sent: 0, failed: 0, skipped: 0, remaining: 0, problems: [], error: VI_ERROR };
  }
  if (claim.data !== true) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      remaining: 0,
      problems: [],
      busy: true,
      error:
        "Lô này đang có một lần gửi khác chạy (ở cửa sổ khác, do người khác bấm, hoặc lần trước chưa kịp nhả). Chờ khoảng 1–2 phút rồi bấm lại."
    };
  }

  try {
    return await runClaimedBatch(client, input, audience, now, startedAt);
  } finally {
    // Nhả khoá kể cả khi lần chạy hỏng giữa chừng. Nhả hỏng thì khoá tự hết hạn sau
    // BULK_RUN_LEASE_SECONDS — lô chỉ bị chặn thêm chừng đó, không bị khoá mãi.
    try {
      const release = await client.rpc("email_batch_release_run", { p_batch_id: input.batch.id, p_token: token });
      if (release.error) log("runEmailBatch:release", release.error);
    } catch (error) {
      log("runEmailBatch:release", error);
    }
  }
}

/** Số đếm hiện tại của lô, đọc thẳng từ database; đọc hỏng hoặc không thấy thì dùng bản đã có. */
async function readBatchCounts(
  client: any,
  batch: EmailBatchRow
): Promise<{ sentCount: number; failedCount: number; skippedCount: number }> {
  const fallback = { sentCount: batch.sentCount, failedCount: batch.failedCount, skippedCount: batch.skippedCount };
  try {
    const { data, error } = await client
      .from("email_batches")
      .select("id, sent_count, failed_count, skipped_count")
      .eq("id", batch.id)
      .limit(1);
    const row = Array.isArray(data) ? data.find((item: { id?: unknown }) => String(item?.id) === batch.id) : null;
    if (error || !row) return fallback;
    const read = (value: unknown, old: number) => (Number.isFinite(Number(value)) ? Number(value) : old);
    return {
      sentCount: read(row.sent_count, batch.sentCount),
      failedCount: read(row.failed_count, batch.failedCount),
      skippedCount: read(row.skipped_count, batch.skippedCount)
    };
  } catch (error) {
    log("runEmailBatch:counts", error);
    return fallback;
  }
}

/** Phần thân của một lần chạy, sau khi đã giữ khoá lô. */
async function runClaimedBatch(
  client: any,
  input: Parameters<typeof runEmailBatch>[0],
  audience: BulkAudience,
  now: () => number,
  startedAt: number
): Promise<BulkRunResult> {
  // Số đếm của lô đọc lại SAU khi giữ khoá: `input.batch` được đọc trước lúc xin khoá, và lần chạy
  // vừa xong ngay trước đó có thể đã cộng thêm — cộng vào bản cũ là xoá mất phần của lần đó. Đọc hỏng
  // thì dùng bản cũ: số đếm chỉ để hiển thị, không quyết định ai nhận thư.
  const base = await readBatchCounts(client, input.batch);

  // Lô `custom` (và lô "chưa có recap") đọc ĐÚNG danh sách đã chốt lúc mở lô, không dựng lại gì:
  // người không nằm trong bản xem trước thì không nhận thư, kể cả khi dữ liệu nguồn đã đổi.
  const recipients =
    audience === "custom" || audience === RECAP_AUDIENCE || audience === RECAP_NOTICE_AUDIENCE
      ? await readFrozenRecipients(client, input.batch)
      : await listBulkRecipients({
          seasonId: input.batch.seasonId,
          audience,
          eventId: input.batch.audienceEventId,
          coversSeries: input.batch.audienceCoversSeries
        });
  if (recipients.error) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      remaining: 0,
      problems: [],
      error: recipients.error
    };
  }

  const handled = await alreadyHandled(input.batch.id);
  if (handled.error) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, remaining: 0, problems: [], error: handled.error };
  }

  const pending = remainingRecipients(recipients.partition.sendable, handled.emails);

  // Lô Danh sách tùy chỉnh (có thể mang email ngoài VAM, VAM00027) đi trong hạn mức chung 24 giờ
  // như các bộ gửi khác. Các nhóm cố định giữ nguyên cách chạy cũ. Không đếm được thì không gửi.
  let runCap = BULK_SEND_CHUNK;
  if ((audience === "custom" || audience === RECAP_NOTICE_AUDIENCE) && pending.length) {
    const sentInWindow = await countSentInWindow(client, now());
    if (sentInWindow === null) {
      return {
        ok: false, sent: 0, failed: 0, skipped: 0, remaining: pending.length, problems: [],
        error: "Không đếm được số thư đã gửi trong 24 giờ qua, nên chưa gửi. Thử lại sau ít phút."
      };
    }
    runCap = customRunAllowance(sentInWindow);
    if (runCap === 0) {
      return {
        ok: false, sent: 0, failed: 0, skipped: 0, remaining: pending.length, problems: [],
        error: `Đã chạm hạn mức chung: cả hệ thống đã gửi ${sentInWindow}/${DAILY_EMAIL_LIMIT} thư trong 24 giờ qua. Danh sách vẫn nằm trong lô; bấm “Gửi tiếp” sau vài giờ.`
      };
    }
  }

  // Tệp đính kèm đã chốt vào lô (VAM00037), đọc lại ở MỖI lần chạy kèm link mới cho nhà cung cấp:
  // mọi người nhận — lần đầu hay "Gửi tiếp" — nhận đủ cùng một bộ tệp. Lô không có tệp → mảng rỗng,
  // thư đi y như trước. Không đọc được tệp của một lô CÓ tệp thì dừng, không gửi thư thiếu tệp.
  const dinhKem = pending.length ? await tepCuaLo(input.batch.id) : { attachments: [], error: null };
  if (dinhKem.error) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, remaining: pending.length, problems: [], error: dinhKem.error };
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let rateLimited = false;
  let fillFailed = 0;
  let providerStreak = 0;
  let providerTrouble = false;
  let configBlocked = false;
  const problems: string[] = [];

  // Lọc lại HTML đã lưu MỘT lần cho cả lượt chạy, trước khi điền ô: cột trong database là thứ một
  // đường ghi khác (hay một tay sửa SQL) cũng chạm được, không chỉ server action đã lọc nó.
  const richHtml = laMauThietKe(input.bodyHtml) ? locHtmlThu(input.bodyHtml) : null;

  for (const recipient of pending) {
    // Trần đếm lá ĐÃ GHI SỔ: lá lỗi điền ô không tốn lời gọi nhà cung cấp, không tốn hạn mức, và
    // quay lại ở đầu danh sách mỗi lần — để nó chiếm trần thì người hợp lệ phía sau không bao giờ tới lượt.
    if (sent + (failed - fillFailed) + skipped >= runCap) break;
    if (now() - startedAt >= BULK_TIME_BUDGET_MS) break;

    const values = buildRecipientValues({
      kind: input.batch.kind,
      recipient,
      seasonCode: input.seasonCode
    });
    const text = renderTemplate({
      kind: input.batch.kind,
      subject: input.subject,
      body: input.body,
      values
    });
    // Phần HTML điền cùng bộ giá trị của chính người nhận này; thiếu ô thì chặn y như phần chữ.
    const html = richHtml ? renderTemplateHtml({ kind: input.batch.kind, html: richHtml, values }) : null;
    const filled = !text.ok ? text : html && !html.ok ? html : text;

    if (!filled.ok) {
      // Thiếu dữ liệu cho một ô: bức thư này không đi, và không có dòng nào ghi
      // vào sổ cho nó — nên lần chạy sau sẽ gặp lại đúng người này. Đó là chủ
      // ý: sửa dữ liệu của họ rồi chạy tiếp là xong, không phải làm lô mới.
      failed += 1;
      fillFailed += 1;
      if (problems.length < 10) problems.push(`${recipient.fullName || recipient.email}: ${filled.message}`);
      continue;
    }

    const result = await sendTemplatedEmail({
      kind: input.batch.kind,
      toEmail: recipient.email,
      subject: filled.subject,
      body: filled.body,
      ...(html?.ok ? { html: html.html } : {}),
      relation: outboundRelationFor(recipient),
      batchId: input.batch.id,
      ...(recipient.ccEmails?.length ? { cc: recipient.ccEmails } : {}),
      ...(dinhKem.attachments.length ? { attachments: dinhKem.attachments } : {})
    });

    // 429: lá này CHƯA đi và mọi lá sau cũng sẽ bị từ chối. Dừng ở đây; không đếm lá này là lỗi —
    // alreadyHandled bỏ qua dòng sổ 429, nên lần sau người này được gửi lại.
    if (!result.ok && !result.skipped && result.providerStatus === 429) {
      rateLimited = true;
      break;
    }
    if (result.skipped) {
      skipped += 1;
      configBlocked = true;
      break;
    } else if (result.ok) {
      sent += 1;
      providerStreak = 0;
    } else {
      failed += 1;
      providerStreak += 1;
      if (problems.length < 10) problems.push(`${recipient.fullName || recipient.email}: ${result.reason ?? "lỗi gửi"}`);
      if (providerStreak >= PROVIDER_FAILURE_STREAK_STOP) {
        providerTrouble = true;
        break;
      }
    }
  }

  // Lá lỗi điền ô KHÔNG ghi sổ nên vẫn còn phải gửi: không trừ khỏi số còn lại (lô không được
  // đánh dấu xong khi họ chưa nhận), và không cộng vào failed_count của lô (họ quay lại mỗi lần chạy,
  // cộng mãi là số lỗi phồng lên). Đúng ý "sửa dữ liệu của họ rồi chạy tiếp là xong".
  // Lá bị cấu hình chặn cũng CHƯA đi (alreadyHandled cho nó quay lại khi cổng mở): không trừ.
  const ledgeredFailed = failed - fillFailed;
  const remaining = Math.max(0, pending.length - (sent + ledgeredFailed));
  const done = remaining === 0;

  const { error: updateError } = await client
    .from("email_batches")
    .update({
      sent_count: base.sentCount + sent,
      // Lá bị cấu hình chặn quay lại ở lần sau (alreadyHandled bỏ qua dòng "skipped"): cộng vào lô
      // là đếm cùng một người mỗi lần bấm. Số lá bị chặn của lần chạy vẫn nói trong câu báo.
      skipped_count: base.skippedCount,
      failed_count: base.failedCount + ledgeredFailed,
      status: done ? "completed" : "running",
      completed_at: done ? new Date().toISOString() : null
    })
    .eq("id", input.batch.id);

  if (updateError) {
    // Thư đã đi rồi. Con số trên lô sai là chuyện phải sửa, nhưng nói "lượt gửi
    // thất bại" lúc này là nói dối — và tệ hơn, nó mời người ta bấm gửi lại.
    log("runEmailBatch:update", updateError);
  }

  return {
    ok: true,
    sent,
    failed,
    skipped,
    remaining,
    problems,
    error: null,
    ...(rateLimited ? { rateLimited } : {}),
    ...(fillFailed ? { fillFailed } : {}),
    ...(providerTrouble ? { providerTrouble } : {}),
    ...(configBlocked ? { configBlocked } : {})
  };
}

export type AudienceCount = { sendable: number; unreachable: number };

/**
 * Số người nhận của từng nhóm cố định, và danh sách sự kiện chọn được.
 *
 * Mỗi nhóm một lượt đọc riêng chứ không suy ra từ nhau: người vừa là mentor vừa là
 * mentee của cùng một mùa chỉ nhận một lá, nên "mentor + mentee" không bằng
 * "cả hai", và số hiện trên màn hình phải bằng ĐÚNG số mà lệnh gửi tự đếm lại —
 * lệch một người là người bấm không xác nhận nổi con số nào.
 */
export async function countBulkRecipients(
  seasonId: string
): Promise<{
  counts: Record<FixedBulkAudience, AudienceCount>;
  events: BulkEventOption[];
  recapMonths: RecapMonthOption[];
  error: string | null;
}> {
  const counts = {} as Record<FixedBulkAudience, AudienceCount>;
  for (const audience of FIXED_BULK_AUDIENCES) counts[audience] = { sendable: 0, unreachable: 0 };

  for (const audience of FIXED_BULK_AUDIENCES) {
    const result = await listBulkRecipients({ seasonId, audience });
    if (result.error) return { counts, events: [], recapMonths: [], error: result.error };
    counts[audience] = {
      sendable: result.partition.sendable.length,
      unreachable: result.partition.unreachable.length
    };
  }

  const events = await listEventOptions(seasonId);
  if (events.error) return { counts, events: [], recapMonths: [], error: events.error };

  const recapMonths = await listRecapMonthOptions(seasonId);
  if (recapMonths.error) return { counts, events: events.options, recapMonths: [], error: recapMonths.error };

  return { counts, events: events.options, recapMonths: recapMonths.options, error: null };
}

/**
 * Các sự kiện của mùa chọn được cho nhóm "đã đăng ký một sự kiện".
 *
 * Số người nhận của từng lựa chọn đi qua ĐÚNG `listBulkRecipients` mà lệnh gửi
 * dùng, không đếm tắt bằng số phiếu: phiếu trùng email chỉ nhận một lá, và con
 * số hiện trong ô chọn phải bằng đúng con số người bấm gõ xác nhận.
 *
 * Chỉ liệt kê sự kiện chưa huỷ và có ít nhất một người nhận — một lựa chọn
 * "0 người" chỉ làm ô chọn dài thêm.
 */
async function listEventOptions(
  seasonId: string
): Promise<{ options: BulkEventOption[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { options: [], error: VI_ERROR };

  const events = await readBounded<{
    id: string;
    event_name: string | null;
    starts_at: string | null;
    series_id: string | null;
    series_index: number | null;
    series_total: number | null;
    status: string | null;
  }>(
    "bulk mail season events",
    client
      .from("events")
      .select("id, event_name, starts_at, series_id, series_index, series_total, status")
      .eq("season_id", seasonId)
  );
  if (events.error) {
    log("listEventOptions", events.error);
    return { options: [], error: VI_ERROR };
  }

  const collected: Array<{ option: BulkEventOption; startsAt: string }> = [];
  for (const event of events.data) {
    if (String(event.status ?? "") === "cancelled") continue;

    const eventId = String(event.id);
    const single = await listBulkRecipients({ seasonId, audience: "event", eventId, coversSeries: false });
    if (single.error) return { options: [], error: single.error };

    const seriesId = String(event.series_id ?? "").trim() || null;
    const inSeries = Boolean(seriesId) && Number(event.series_total ?? 0) > 1;
    const series = inSeries
      ? await listBulkRecipients({ seasonId, audience: "event", eventId, coversSeries: true })
      : null;
    if (series?.error) return { options: [], error: series.error };

    const sendable = single.partition.sendable.length;
    const seriesSendable = series ? series.partition.sendable.length : null;
    if (sendable === 0 && !seriesSendable) continue;

    const name = String(event.event_name ?? "").trim() || "Sự kiện";
    const when = event.starts_at ? formatDate(event.starts_at) : "";
    const part = inSeries && event.series_index ? ` (buổi ${event.series_index}/${event.series_total})` : "";

    collected.push({
      startsAt: String(event.starts_at ?? ""),
      option: {
        id: eventId,
        label: `${name}${when ? ` · ${when}` : ""}${part}`,
        seriesId,
        sendable,
        unreachable: single.partition.unreachable.length,
        seriesSendable,
        seriesUnreachable: series ? series.partition.unreachable.length : null
      }
    });
  }

  // Mới nhất trước: sự kiện người ta cần gửi thư thường là sự kiện sắp tới.
  collected.sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return { options: collected.map((row) => row.option), error: null };
}
