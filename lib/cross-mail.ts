import "server-only";

/**
 * Gửi mail kết quả ghép nhóm Cross Mentoring (VAM00061 giai đoạn 4): đọc bản xem trước, gửi một nhóm, sửa mẫu.
 *
 * Màn hình gọi sendCrossGroupMails một lần cho MỖI nhóm, lần lượt: hai mail của một nhóm đi cùng lúc, và nhiều nhóm
 * không dồn vào một request dài. Từng thư phải xin chỗ ở database (vam_cross_mail_claim) ngay trước khi gửi; luật chống
 * gửi trùng nằm ở đó. Trình duyệt chỉ gửi lên chữ của mẫu và danh sách người nhận, thư dựng lại từ dữ liệu ở đây.
 */
import { mintBearerToken } from "@/lib/bearer-token";
import type { CrossActionResult, CrossMailDraft, CrossMailSendInput, CrossMailSendResult, CrossRead } from "@/lib/cross-mentoring-action-types";
import {
  CROSS_MAIL_DEFAULTS,
  CROSS_MAIL_ROLES,
  crossMailTodo,
  renderCrossMail,
  validateCrossMailText,
  type CrossMailGroup,
  type CrossMailRecipient,
  type CrossMailRole,
  type CrossMailTexts
} from "@/lib/cross-mail-core";
import { CROSS_DENIED, CROSS_SAFE_ERROR, crossFailure, crossOperatorFor, type CrossOperator } from "@/lib/cross-mentoring";
import { resolveEmailBaseUrl, sendCrossGroupMail } from "@/lib/email";
import { profileLinkUrl } from "@/lib/match-profile-core";
import { countSentInWindow } from "@/lib/mentee-invite-dispatch";
import { DAILY_EMAIL_LIMIT, DISPATCH_RESERVE, DISPATCH_TIME_BUDGET_MS } from "@/lib/mentee-invite-dispatch-core";
import { readAllPagesIn } from "@/lib/paged-read";
import { isUuid } from "@/lib/participant-invite-core";
import { getPublicOrigin } from "@/lib/public-url";
import { seasonLabel } from "@/lib/season-labels";

type Row = Record<string, any>;
type ServiceClient = CrossOperator["client"];

/** Số nhóm tối đa một lần mở bản xem trước: quá nữa thì không ai đọc hết trước khi bấm gửi. */
const MAX_GROUPS = 50;

const UNCERTAIN_REASON = "Hệ thống gửi thư không trả lời rõ ràng, không rõ thư đã đi chưa.";

const text = (value: unknown) => String(value ?? "").trim();

function must<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data;
}

/** Hạn mức còn lại cho bộ gửi hàng loạt, cùng trần và cùng phần chừa với các bộ gửi khác. null = không đếm được. */
async function mailRoom(client: ServiceClient): Promise<number | null> {
  const sent = await countSentInWindow(client, Date.now());
  return sent === null ? null : Math.max(0, DAILY_EMAIL_LIMIT - DISPATCH_RESERVE - sent);
}

async function loadTemplates(client: ServiceClient): Promise<{ texts: CrossMailTexts; versions: Record<CrossMailRole, number> }> {
  const rows = (must(await client.from("cross_mail_templates").select("role,subject,body,version").limit(2)) ?? []) as Row[];
  const texts = { ...CROSS_MAIL_DEFAULTS };
  const versions = { mentee: 0, mentor: 0 };
  for (const role of CROSS_MAIL_ROLES) {
    const row = rows.find((r) => r.role === role);
    if (!row) continue;
    texts[role] = { subject: String(row.subject), body: String(row.body) };
    versions[role] = Number(row.version);
  }
  return { texts, versions };
}

/** Nhóm gửi mail được (Đã chốt / Đã gửi mail) của đúng mùa, kèm tình trạng thư của từng người. */
async function loadGroups(client: ServiceClient, seasonId: string, groupIds: string[]): Promise<CrossMailGroup[]> {
  must(await client.rpc("vam_cross_mail_recover", { p_groups: groupIds }));
  const groups = (must(
    await client.from("cross_groups").select("id,code,field,status,mentor_registration_id,updated_at").eq("season_id", seasonId).in("id", groupIds).in("status", ["finalized", "sent"])
  ) ?? []) as Row[];
  if (!groups.length) return [];
  const ids = groups.map((g) => String(g.id));
  const [season, members, mails, mentors] = await Promise.all([
    client.from("seasons").select("code").eq("id", seasonId).maybeSingle(),
    readAllPagesIn<Row>(client, "cross_group_members", "group_id", ids, "id,group_id,registration_id,added_at,ended_at"),
    readAllPagesIn<Row>(client, "cross_group_mails", "group_id", ids, "id,group_id,role,registration_id,status,error,uncertain,created_at,finished_at"),
    readAllPagesIn<Row>(client, "cross_mentor_registrations", "id", groups.map((g) => String(g.mentor_registration_id)), "id,person_id,full_name,email,phone,gender,company,job_title,years_experience,expertise")
  ]);
  const code = text((must(season) as Row | null)?.code);
  if (!code) throw new Error("season not found");
  const active = must(members)
    .filter((m) => !m.ended_at)
    .sort((a, b) => String(a.added_at).localeCompare(String(b.added_at)) || String(a.id).localeCompare(String(b.id)));
  const mentees = new Map(
    must(
      await readAllPagesIn<Row>(client, "cross_mentee_registrations", "id", active.map((m) => String(m.registration_id)), "id,person_id,full_name,email,phone,year_of_study,industry,position,topics,topic_other,problem,goal,meeting_format")
    ).map((m) => [String(m.id), m])
  );
  const mentorById = new Map(must(mentors).map((m) => [String(m.id), m]));
  const mailRows = must(mails);

  const recipient = (groupId: string, role: CrossMailRole, row: Row): CrossMailRecipient => {
    const own = mailRows.filter((m) => m.group_id === groupId && m.role === role && m.registration_id === row.id).sort((a, b) => String(b.finished_at ?? "").localeCompare(String(a.finished_at ?? "")) || String(b.id).localeCompare(String(a.id)));
    const sent = own.find((m) => m.status === "sent");
    const latest = own.find((m) => m.status !== "sending");
    // `own` xếp mới trước: lá đầu tiên đã đi hoặc có thể đã đi, cùng cách chọn với vam_cross_mail_claim.
    const guard = own.find((m) => m.status === "sent" || m.uncertain);
    return {
      role,
      registrationId: String(row.id),
      name: text(row.full_name),
      email: text(row.email),
      lastSentId: sent ? String(sent.id) : null,
      lastSentAt: sent ? String(sent.finished_at) : null,
      lastError: latest?.status === "failed" ? text(latest.error) || "Gửi thất bại" : "",
      uncertain: Boolean(guard?.uncertain),
      guardId: guard ? String(guard.id) : null,
      sending: own.some((m) => m.status === "sending")
    };
  };

  return groups
    .sort((a, b) => String(a.code).localeCompare(String(b.code)))
    .map((g) => {
      const mentor = mentorById.get(String(g.mentor_registration_id));
      const people = active.filter((m) => m.group_id === g.id).map((m) => mentees.get(String(m.registration_id)));
      // Thiếu một người mà vẫn gửi là gửi thư sai danh sách nhóm: dừng hẳn.
      if (!mentor || !people.length || people.some((m) => !m)) throw new Error(`group ${g.code} incomplete`);
      const list = people as Row[];
      return {
        id: String(g.id),
        code: String(g.code),
        field: text(g.field),
        status: g.status,
        version: String(g.updated_at),
        seasonLabel: seasonLabel(code),
        mentor: {
          id: String(mentor.id), name: text(mentor.full_name), email: text(mentor.email), phone: text(mentor.phone), hasProfile: Boolean(mentor.person_id),
          gender: mentor.gender === "male" || mentor.gender === "female" ? mentor.gender : null,
          company: text(mentor.company), jobTitle: text(mentor.job_title), years: text(mentor.years_experience), expertise: text(mentor.expertise)
        },
        mentees: list.map((m) => ({
          id: String(m.id), name: text(m.full_name), email: text(m.email), phone: text(m.phone), hasProfile: Boolean(m.person_id),
          year: text(m.year_of_study), industry: text(m.industry), position: text(m.position),
          topics: [...(Array.isArray(m.topics) ? m.topics.map(String) : []), text(m.topic_other)].filter(Boolean),
          problem: text(m.problem), goal: text(m.goal), format: text(m.meeting_format)
        })),
        recipients: [...list.map((m) => recipient(String(g.id), "mentee", m)), recipient(String(g.id), "mentor", mentor)]
      };
    });
}

/** Bản xem trước của các nhóm đã chọn. `groupIds` rỗng: chỉ đọc mẫu (màn sửa mẫu). */
export async function loadCrossMailDraft(seasonId: string, groupIds: string[]): Promise<CrossRead<CrossMailDraft>> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!Array.isArray(groupIds) || !groupIds.every(isUuid)) return { ok: false, message: "Không tìm thấy nhóm." };
  if (groupIds.length > MAX_GROUPS) return { ok: false, message: `Mỗi lần gửi tối đa ${MAX_GROUPS} nhóm.` };
  try {
    const [templates, groups, room] = await Promise.all([
      loadTemplates(op.client),
      groupIds.length ? loadGroups(op.client, seasonId, groupIds) : [],
      groupIds.length ? mailRoom(op.client) : 0
    ]);
    if (groups.length < new Set(groupIds).size) return { ok: false, message: "Có nhóm không còn gửi mail được (đã hủy, đã xóa hoặc chưa chốt). Vui lòng tải lại trang." };
    return { ok: true, data: { ...templates, groups, room } };
  } catch (error) {
    console.error("[cross-mail] draft failed", (error as { message?: string })?.message ?? error);
    return { ok: false, message: CROSS_SAFE_ERROR };
  }
}

export async function saveCrossMailTemplate(seasonId: string, role: CrossMailRole, input: { subject: string; body: string }, expectedVersion: number): Promise<CrossActionResult> {
  const op = await crossOperatorFor(seasonId);
  if (!op) return { ok: false, message: CROSS_DENIED };
  if (!op.canEditFields) return { ok: false, message: "Chỉ Admin được sửa mẫu mail." };
  if (!CROSS_MAIL_ROLES.includes(role) || !Number.isInteger(expectedVersion)) return { ok: false, message: "Mẫu mail không hợp lệ." };
  const valid = validateCrossMailText(role, input);
  if (!valid.ok) return valid;
  const { error } = await op.client.rpc("vam_cross_set_mail_template", {
    p_actor: op.adminId, p_role: role, p_subject: valid.text.subject, p_body: valid.text.body, p_expected_version: expectedVersion
  });
  if (error) return crossFailure("template failed", error);
  return { ok: true, message: `Đã lưu mẫu mail ${role === "mentor" ? "Mentor" : "Mentee"}.` };
}

/** Gửi mail của MỘT nhóm tới những người được tick. Không ném: thư đã đi thì kết quả luôn nói đã đi bao nhiêu. */
export async function sendCrossGroupMails(input: CrossMailSendInput): Promise<CrossMailSendResult> {
  const none = (message: string, stop = false): CrossMailSendResult => ({ ok: false, message, sent: 0, failed: [], stop });
  const op = await crossOperatorFor(input?.seasonId);
  if (!op) return none(CROSS_DENIED, true);
  const wanted = Array.isArray(input.recipients) ? input.recipients : [];
  if (!isUuid(input.groupId) || !wanted.length || wanted.length > 200) return none("Chưa chọn người nhận.");

  const { client } = op;
  let group: CrossMailGroup | undefined;
  let room: number | null;
  try {
    [[group], room] = await Promise.all([loadGroups(client, input.seasonId, [input.groupId]), mailRoom(client)]);
  } catch (error) {
    console.error("[cross-mail] load failed", (error as { message?: string })?.message ?? error);
    return none(CROSS_SAFE_ERROR, true);
  }
  if (!group) return none("Nhóm không còn gửi mail được (đã hủy, đã xóa hoặc chưa chốt).");
  const { code } = group;
  if (group.version !== input.version) return none(`${code}: nhóm vừa được sửa sau khi mở bản xem trước. Vui lòng mở lại để xem nội dung mới.`);

  const texts = {} as CrossMailTexts;
  for (const role of CROSS_MAIL_ROLES) {
    if (!wanted.some((w) => w.role === role)) continue;
    const valid = validateCrossMailText(role, input.texts?.[role]);
    if (!valid.ok) return none(valid.message, true);
    const todo = crossMailTodo(valid.text);
    if (todo) return none(todo, true);
    texts[role] = valid.text;
  }
  const picked = group.recipients.flatMap((r) => {
    const want = wanted.find((w) => w.role === r.role && w.registrationId === r.registrationId);
    return want ? [{ ...r, expectedSent: want.expectedSent && isUuid(want.expectedSent) ? want.expectedSent : null }] : [];
  });
  if (picked.length !== wanted.length) return none(`${code}: có người nhận không còn trong nhóm. Vui lòng mở lại bản xem trước.`);

  if (room === null) return none("Không đếm được số thư đã gửi trong 24 giờ qua, nên chưa gửi.", true);
  if (room < picked.length) return none(`Hạn mức gửi mail trong 24 giờ chỉ còn ${room} thư, không đủ cho trọn nhóm ${code}. Thử lại sau vài giờ.`, true);
  const base = resolveEmailBaseUrl(await getPublicOrigin());
  if (!base) return none("Chưa cấu hình địa chỉ web nên không tạo được link hồ sơ.", true);

  const startedMs = Date.now();
  const failed: CrossMailSendResult["failed"] = [];
  let sent = 0;
  let stop = false;
  let note = "";
  for (const r of picked) {
    if (Date.now() - startedMs > DISPATCH_TIME_BUDGET_MS) {
      note = "Hết thời gian của lượt này, mở lại để gửi cho người còn lại.";
      break;
    }
    const subjects = r.role === "mentee" ? [group.mentor] : group.mentees;
    const tokens = new Map(subjects.filter((s) => s.hasProfile).map((s) => [s.id, mintBearerToken()]));
    const mail = renderCrossMail({
      text: texts[r.role],
      group,
      recipient: r,
      profileUrl: (id) => {
        const minted = tokens.get(id);
        return minted ? profileLinkUrl(base, minted.token) : null;
      }
    });
    const claim = await client.rpc("vam_cross_mail_claim", {
      p_actor: op.adminId, p_group: group.id, p_version: group.version, p_role: r.role, p_registration: r.registrationId, p_expected_sent: r.expectedSent, p_subject: mail.subject.slice(0, 500)
    });
    const claimed = claim.data as { id: string; email: string } | null;
    if (claim.error || !claimed) {
      failed.push({ role: r.role, name: r.name, reason: crossFailure("claim failed", claim.error ?? {}).message, uncertain: false });
      continue;
    }

    let reason: string | null = null;
    // Thư có thể đã đi dù không có kết quả: không được mời gửi lại như một lỗi thường.
    let uncertain = false;
    let handedOver = false;
    try {
      if (tokens.size) {
        // Ghi mã TRƯỚC khi gửi: người nhận bấm ngay vẫn mở được. Link của thư trước vẫn dùng được, cổng xét theo nhóm.
        const { error } = await client.from("cross_profile_links").insert(
          Array.from(tokens, ([id, minted]) => ({
            group_id: group!.id, subject_role: r.role === "mentee" ? "mentor" : "mentee", viewer_registration_id: r.registrationId, subject_registration_id: id, token_hash: minted.tokenHash
          }))
        );
        if (error) throw error;
      }
      handedOver = true;
      const outcome = await sendCrossGroupMail({ role: r.role, toEmail: claimed.email, mail, mailId: claimed.id });
      if (outcome.skipped) {
        reason = "Môi trường này đang tắt gửi thư.";
        stop = true;
      } else if (!outcome.ok) {
        reason = outcome.reason ?? "Gửi thất bại";
        if (outcome.providerStatus === 429) {
          reason = "Nhà cung cấp báo chạm trần gửi thư, thử lại sau vài giờ.";
          stop = true;
        } else if (outcome.uncertain) {
          uncertain = true;
          reason = UNCERTAIN_REASON;
        }
      }
    } catch (error) {
      console.error("[cross-mail] send crashed", (error as { message?: string })?.message ?? error);
      uncertain = handedOver;
      reason = handedOver ? UNCERTAIN_REASON : "Không tạo được link hồ sơ.";
    }
    const { error: finishError } = await client.rpc("vam_cross_mail_finish", { p_mail: claimed.id, p_sent: reason === null, p_error: reason, p_uncertain: uncertain });
    // Thư đã có kết quả nhưng chưa ghi được: dòng còn "đang gửi" nên không ai gửi trùng, vam_cross_mail_recover chốt sau.
    if (finishError) console.error("[cross-mail] finish failed", finishError.message);
    if (reason === null) sent += 1;
    else failed.push({ role: r.role, name: r.name, reason, uncertain });
    if (stop) break;
  }

  const left = picked.length - sent - failed.length;
  const parts = [`${code}: đã gửi ${sent}/${picked.length} mail.`];
  if (left > 0) parts.push(`Còn ${left} người chưa gửi.`);
  if (note) parts.push(note);
  return { ok: sent === picked.length, message: parts.join(" "), sent, failed, stop };
}
