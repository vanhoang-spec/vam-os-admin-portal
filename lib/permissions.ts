type AdminLike = {
  role?: string | null;
} | null | undefined;

export function canAccessAdminUser(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

export function canManageUsers(role?: string | null) {
  return role === "super_admin";
}

/** Mã đã cấp không đổi trừ khi admin chỉnh (BTC 26/10/2026), nên chỉ admin trở lên được cấp và sửa. */
export function canManageMemberCode(role?: string | null) {
  return role === "super_admin" || role === "admin";
}

/**
 * VAM00048: xoá recap hàng loạt. Chỉ admin trở lên (hẹp hơn sửa từng recap): một lần bấm chạm hàng trăm dòng.
 * Nơi gọi còn phải kiểm quyền vận hành theo mùa của từng recap.
 */
export function canBulkDeleteRecap(role?: string | null) {
  return role === "super_admin" || role === "admin";
}

export function canEditRecap(adminUser: AdminLike) {
  return ["super_admin", "admin", "core_team"].includes(adminUser?.role || "");
}

/** Can assign review tasks to reviewers and see all reviews. */
export function canAssignReview(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can VIEW the mentee interview session dashboard on /interviews/ca-mentee —
 * invite funnel counts and seat/venue status per ca. Owner decision
 * 01/10/2026: Support team needs to self-check progress without asking Core
 * Team every time.
 *
 * Deliberately NOT canAssignReview widened: editing seats/venue, closing a
 * ca, and sending invite batches stay on canAssignReview — those are
 * operational decisions, not status-checking. The page itself hides the
 * edit controls when this is true but canAssignReview is false.
 */
export function canViewMenteeSessionStatus(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can edit a season's mentee interview rubric and upload its Handbook on
 * /interviews/phieu-cham-mentee. Owner decision 02/10/2026. The phiếu decides
 * how hundreds of mentees are scored, so it stays with the tier that owns
 * recruitment decisions; support_team reads it on the interview screen but does
 * not change it. This is only the role half — the caller must also prove
 * canOperateSeason, and vam106_save_* re-check vam084_operator_for_season.
 */
export function canEditInterviewRubric(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can access /reviews and submit scoring.
 * Includes reviewer role in addition to admin tiers.
 */
export function canReview(role?: string | null) {
  return ["super_admin", "admin", "core_team", "reviewer"].includes(role || "");
}

/** True only for pure reviewer role — used to scope list to own assignments. */
export function isReviewerOnly(role?: string | null) {
  return role === "reviewer";
}

/**
 * Can make and record an application decision (status transition + audit row).
 * Intentionally excludes reviewer, support_team, and viewer.
 */
export function canDecide(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can change the RESULT of ONE application — every decision status and the
 * official approval that turns an applicant into a member of the season.
 *
 * Owner decision 18/09/2026: support_team decides MENTEE results, up to and
 * including the official approval. Mentor results stay with core_team and above,
 * which is what `canDecide` already says, and this predicate keeps saying.
 *
 * `roleApplied` must come from the stored application, never from the form: a
 * request claiming "mentee" about a mentor application is exactly how the split
 * would be walked around. The database re-checks the same split per application
 * (vam096_decision_operator_for_application) and still requires an operations
 * scope on that season.
 */
export function canDecideApplicationResult(role: string | null | undefined, roleApplied: unknown) {
  const applied = String(roleApplied ?? "").trim().toLowerCase();
  if (applied === "mentee") return canDecide(role) || role === "support_team";
  return canDecide(role);
}

/**
 * Can decide SOME application — the gate for a screen or a bulk route that has
 * not yet resolved which applications are involved.
 *
 * Never a substitute for `canDecideApplicationResult`: every write path must
 * still ask that question for the exact applications it is about to change.
 */
export function canDecideAnyApplicationResult(role?: string | null) {
  return canDecide(role) || role === "support_team";
}

/**
 * Can change the CONTENT of a review — scores, recommendation, reviewer note —
 * on somebody else's review, and after it was submitted.
 *
 * Owner decision 18/09/2026: Core Team edits review content for both roles;
 * support_team for mentee applications. Same split as the result, deliberately
 * named separately: these are two different questions, and the day one of them
 * moves the other must not follow by accident.
 *
 * This never touches the reviewer's own path. `vam084_submit_application_review`
 * still requires the actor to BE the assignee and the review to be unsubmitted;
 * an edit by the organising team goes through its own database function, which
 * records who changed what.
 *
 * Role half only: the database re-checks the same split per application and
 * still requires an operations scope on the season.
 */
export function canEditReviewContent(role: string | null | undefined, roleApplied: unknown) {
  const applied = String(roleApplied ?? "").trim().toLowerCase();
  if (applied === "mentee") return canDecide(role) || role === "support_team";
  return canDecide(role);
}

/**
 * Can edit SOME review content — the gate for a screen or a route that has not
 * yet resolved which application is involved.
 *
 * Never a substitute for canEditReviewContent: the write path must still ask that
 * question for the exact application it is about to change.
 */
export function canEditReviewContentAnyApplication(role?: string | null) {
  return canDecide(role) || role === "support_team";
}

/**
 * Can bulk-assign applications to reviewers.
 * Same role set as canAssignReview — reviewer role cannot bulk-assign.
 */
export function canBulkAssignReviews(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can grant and revoke recruitment participation (score applications,
 * interview) on "Danh sách nhân sự tuyển sinh" — which creates the account and
 * sends the invitation for someone who has none.
 *
 * support_team is here by the programme owner's decision of 11/09/2026: they are
 * the group that actually invites reviewers. It carries nothing else — reading
 * scores, exporting results, deciding, configuring review rounds all stay on
 * canAssignReview / canBulkAssignReviews / canDecide. The database re-checks the
 * same thing through vam084_staffing_operator_for_season, which still requires
 * an operations scope on the exact season.
 */
export function canManageReviewers(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can hand one lot of applications to one reviewer, and hand assignments back,
 * on /reviews/assign-bulk.
 *
 * Deliberately NOT canBulkAssignReviews widened: that predicate also opens the
 * review-count settings and interview assignment. Same 11/09 decision and same
 * limits as canManageReviewers.
 */
export function canAssignReviewLots(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can invite mentors and mentees to create a VAM OS login — one person, or a
 * season's worth in runs — on /participant-accounts.
 *
 * support_team is here by the programme owner's decision of 11/09/2026, for the
 * same reason as canManageReviewers: they are the group that does this work.
 * This is only the role half. The caller must ALSO prove canOperateSeason for
 * the exact season, which is what keeps a support account with no operations
 * scope out.
 *
 * Deliberately NOT canSendBulkEmail widened. That gate sends words an operator
 * wrote; this one sends one fixed letter, written in code, to people the season
 * cohort already decides.
 */
export function canInviteParticipants(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can self-claim an interview review from /interviews.
 * Includes reviewer role in addition to all admin tiers.
 * Viewer and support_team cannot self-claim.
 */
export function canSelfClaimInterview(role?: string | null) {
  return ["super_admin", "admin", "core_team", "reviewer"].includes(role || "");
}

/**
 * Can create, view, and cancel mentor–mentee matches.
 * Reviewer role is excluded — only core_team and above.
 * Phase 046A: manual matching foundation.
 */
export function canManageMatches(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Sửa số mentee tối đa một mentor nhận trong mùa, trên hồ sơ người (BTC 10/10/2026).
 *
 * Cùng bậc với canManageMatches và không rộng hơn: con số này CHÍNH LÀ trần mà ghép
 * cặp cưỡng chế, nên ai không được tạo cặp thì cũng không được nới trần để người khác
 * tạo. Support team xem được số, không sửa.
 *
 * Đây mới là nửa vai trò. Nơi gọi còn phải có quyền vận hành mùa (canOperateSeason),
 * và vam084_operator_for_season trong database kiểm lại cả hai.
 */
export function canEditMentorCapacity(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Đổi hoặc xác nhận nhóm ngành của MỘT người ở Vòng 2 (/matches/vong-2).
 *
 * Rộng hơn canManageMatches đúng một bậc: support_team có mặt theo quyết định của
 * chủ dự án ngày 08/10/2026 — Support team rà nhóm Claude xếp chưa đúng trước khi gửi
 * link cho mentor. Phân loại hàng loạt, mở vòng, gửi thư vẫn chỉ core_team trở lên.
 * Hàm vam114_round2_group_editor_for_season trong database giữ đúng danh sách này.
 */
export function canEditRound2Group(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can OPEN or CLOSE a public application form (M069).
 *
 * Deliberately narrower than every other admin-tier permission in this file.
 * Changing this state changes what the public internet can do: opening the
 * mentor form publishes a live intake to anyone with the link, and closing it
 * mid-recruitment silently drops applicants who are part-way through.
 *
 * core_team is NOT granted. It holds `canDecide` and `canManageMatches`, but
 * those act on records already inside the system; none of them is an
 * externally-visible publication event, so neither is evidence that core_team
 * was ever intended to control public recruitment. No existing permission
 * safely maps to this action, so core_team stays read-only here until the
 * owner decides otherwise. reviewer, support_team and viewer are excluded for
 * the same reason.
 *
 * This is only the global-role half of the check. The caller must ALSO prove
 * season scope via `canOperateSeason` — a scoped admin with no UEHM-S12 grant
 * must not be able to toggle UEHM-S12.
 */
export function canToggleApplicationForm(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/** Can view the season/form control screen without being able to change it. */
export function canViewApplicationFormControls(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can edit the COPY of the public application forms — intro, deadline note,
 * support contacts — but never their fields, options or commitments.
 *
 * Owner decision 15/09/2026: admin and core team fix wording such as a moved
 * deadline themselves, without waiting for a deploy. Wider than
 * `canToggleApplicationForm` on purpose: changing a sentence on a form that is
 * already open is not a publication event, whereas opening or closing the form
 * is. The caller must ALSO prove operations scope on the season.
 */
export function canEditApplicationFormTexts(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can set the "submitted by date X → +N points" windows of an application form.
 *
 * support_team is here by the programme owner's decision of 16/09/2026: they are
 * the group asked to set these. Deliberately NOT canEditApplicationFormTexts
 * widened — that one changes words the public reads, this one changes the score
 * Core Team ranks by, and the day one of them moves the other must not follow.
 *
 * This is only the role half. The caller must ALSO prove canOperateSeason for the
 * season of the intake batch.
 */
export function canManageSubmissionBonus(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can browse general admin-tier operational surfaces: /operations,
 * /operations/tasks, /matches/[id].
 *
 * H2 fix: these routes previously gated only on season *scope* (e.g.
 * canReadSeason, which is true for any scope level including "review"),
 * never on global role. A reviewer holding a valid season review grant
 * could therefore reach operational dashboards and match detail pages
 * that have nothing to do with reviewing applications. reviewer is
 * deliberately excluded here even though it is included in canReview —
 * this predicate answers a different question (general operations
 * browsing) than review-workflow access.
 */
export function canBrowseOperations(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can switch a MENTOR between "Tham dự" and "Không tham dự" for a season on the
 * CRM profile, or make any other lifecycle move on a mentor membership. New and
 * returning mentors alike: both end up as the same person_season_memberships row.
 *
 * Owner decision 17/09/2026: core team edits the mentor result. support_team is
 * deliberately NOT here even though it holds operations scope on the season —
 * the same decision gives it mentees only. Until then scope was the only gate,
 * so support_team could change mentors too.
 *
 * This is only the role half. The caller must ALSO prove canOperateSeason for the
 * membership's season, and the database re-checks that scope.
 */
export function canChangeMentorParticipation(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/** Mentee counterpart of canChangeMentorParticipation; support_team is here by the same 17/09/2026 decision. */
export function canChangeMenteeParticipation(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Tích "Support team" trên hồ sơ: người được tích thành MENTEE của mùa hiện tại ngay, không qua
 * phỏng vấn (BTC 13/10/2026). Vì kết quả chỉ là tư cách mentee nên cùng bậc với đổi trạng thái
 * mentee: Support team, Core team, Admin, Super admin — không mở thêm quyền nào cho vai trò khác.
 *
 * Đây CHỈ là nửa vai trò. Nơi gọi còn phải chứng minh phạm vi vận hành mùa, và hàm
 * vam121_set_support_team trong database kiểm lại cả hai lần nữa.
 */
export function canMarkSupportTeam(role?: string | null) {
  return canChangeMenteeParticipation(role);
}

/**
 * One door for every write on a season membership: the server actions and the
 * CRM controls both ask this, so a button is never offered that the server
 * refuses.
 *
 * `membershipRole` must come from the stored row, never from the form — a form
 * saying "mentee" about a mentor row is exactly how support_team would get
 * around the split. Speaker, reviewer and interviewer keep the tiers that held
 * operations scope before the split; that set now also shuts out a reviewer or
 * viewer who is ever granted operations scope by mistake.
 *
 * BTC 13/10/2026: bổ nhiệm một mentor làm trainer hoặc cross mentor là việc của
 * Core team trở lên — cùng bậc với mọi thay đổi khác trên mentor. Support team
 * chỉ đổi trạng thái mentee. Trước đó trainer đi theo nhánh cuối, tức Support
 * team cũng bổ nhiệm được.
 */
export function canChangeSeasonMembership(role: string | null | undefined, membershipRole: unknown) {
  const kind = String(membershipRole ?? "").trim().toLowerCase();
  if (kind === "mentor") return canChangeMentorParticipation(role);
  if (kind === "mentee") return canChangeMenteeParticipation(role);
  if (kind === "trainer" || kind === "cross_mentor") return canAppointMentorRole(role);
  return canBrowseOperations(role);
}

/**
 * Bổ nhiệm (hoặc gỡ) vai trò trainer / cross mentor của một người trong mùa.
 * Hàm vam063_add_membership_role kiểm lại đúng bậc này.
 */
export function canAppointMentorRole(role?: string | null) {
  return canChangeMentorParticipation(role);
}

/**
 * XOÁ HẲN MỘT NGƯỜI KHỎI HỆ THỐNG — nửa vai trò.
 *
 * Chủ dự án chốt 20/09/2026: admin và core team xoá được mentor; support team
 * xoá được mentee. Cùng một cách chia với việc đổi trạng thái tham dự
 * (17/09/2026), và cố ý như vậy — support team chỉ đụng tới mentee, ở mọi cửa.
 *
 * Đây CHỈ là nửa vai trò. Nơi gọi còn phải chứng minh phạm vi mùa, và hàm
 * vam097_delete_person trong database kiểm lại cả hai lần nữa — cùng với danh
 * sách những thứ khiến một hồ sơ không được phép xoá.
 */
export function canDeleteMentor(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/** Mentee: support team có mặt ở đây, mentor thì không. */
export function canDeleteMentee(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Một cửa cho mọi nút "Xoá khỏi hệ thống".
 *
 * Vai trò của người bị xoá phải đọc từ DỮ LIỆU ĐÃ LƯU, không đọc từ form: một
 * form khai "mentee" về một hồ sơ mentor chính là cách support team đi vòng qua
 * phép chia này.
 *
 * Người vừa là mentor vừa là mentee, hoặc mang thêm vai trò khác (trainer,
 * speaker, reviewer…), thì tính theo mức CHẶT hơn. Xoá một người là xoá mọi vai
 * trò của họ cùng lúc, nên quyền phải đủ cho vai trò khó nhất, không phải vai
 * trò dễ nhất.
 */
export function canDeletePerson(
  role: string | null | undefined,
  person: { isMentor?: boolean; isMentee?: boolean; hasOtherRole?: boolean } | null | undefined
) {
  const isMentee = person?.isMentee === true;
  const isMentor = person?.isMentor === true;
  const hasOther = person?.hasOtherRole === true;
  if (isMentee && !isMentor && !hasOther) return canDeleteMentee(role);
  return canDeleteMentor(role);
}

/**
 * TÀI KHOẢN BAN TỔ CHỨC: mỗi cấp sửa và xoá được những cấp nào.
 *
 * Chủ dự án chốt 20/09/2026: admin quản core team, core team quản support team.
 * Bảng dưới đây nói đủ cả bậc, và quy tắc chỉ có một: **chỉ cấp thấp hơn
 * mình**. Không ngang cấp, không cấp trên, không chính mình.
 *
 * Reviewer và viewer nằm trong tầm của admin và core team vì hai cấp đó vốn đã
 * cấp và thu hồi quyền đánh giá cho mentor hằng ngày (canManageReviewers). Một
 * tài khoản reviewer cấp nhầm mà phải chờ super admin mới xoá được là lý do
 * khiến người ta để nguyên đó.
 *
 * Bảng này là nửa vai trò. Hàm vam097_delete_admin_account trong database giữ
 * đúng bậc này một lần nữa, và còn từ chối khi tài khoản đã để lại dấu vết công
 * việc — lúc đó đường đúng là Tạm khoá, không phải xoá.
 */
export const MANAGEABLE_ADMIN_ROLES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  super_admin: Object.freeze(["admin", "core_team", "support_team", "reviewer", "viewer"]),
  admin: Object.freeze(["core_team", "support_team", "reviewer", "viewer"]),
  core_team: Object.freeze(["support_team", "reviewer", "viewer"])
});

/** Những cấp mà vai trò này được sửa/xoá. Vai trò lạ trả về danh sách rỗng. */
export function manageableAdminRoles(role?: string | null): readonly string[] {
  return MANAGEABLE_ADMIN_ROLES[String(role ?? "")] ?? [];
}

/**
 * Người này có được sửa/xoá tài khoản kia không.
 *
 * Fail-closed ở mọi nhánh: thiếu vai trò của một trong hai bên là KHÔNG.
 */
export function canManageAdminAccount(actorRole?: string | null, targetRole?: string | null) {
  const target = String(targetRole ?? "").trim();
  if (!target) return false;
  return manageableAdminRoles(actorRole).includes(target);
}

/**
 * Ai mở được trang Quản lý người dùng.
 *
 * Rộng hơn canManageUsers (chỉ super admin) có chủ ý: admin và core team giờ
 * quản được cấp dưới của mình. Nhưng mở được trang KHÔNG phải là sửa được mọi
 * dòng trên đó — từng dòng vẫn đi qua canManageAdminAccount, và danh sách chỉ
 * hiện những tài khoản người mở thật sự quản được.
 */
export function canOpenAdminUsers(role?: string | null) {
  return manageableAdminRoles(role).length > 0;
}

/**
 * Ai tạo được tài khoản ban tổ chức mới.
 *
 * BTC 13/10/2026: admin đổi được thành viên Core team — thêm một người vào Core
 * team là tạo tài khoản cho họ, nên admin phải tạo được. Trước đó chỉ super
 * admin tạo, và mỗi lần Core team có người mới là một lần chờ super admin.
 *
 * Core team KHÔNG ở đây: họ quản (sửa, tạm khoá, xoá) cấp dưới nhưng chưa ai
 * yêu cầu cho họ tạo tài khoản. Hàm vam062_admin_mutation_atomic giữ đúng điều
 * này một lần nữa.
 */
export function canCreateAdminAccount(role?: string | null) {
  return role === "super_admin" || role === "admin";
}

const ALL_ADMIN_ROLES: readonly string[] = Object.freeze([
  "viewer", "reviewer", "support_team", "core_team", "admin", "super_admin"
]);

/**
 * Những cấp người này được ĐẶT cho một tài khoản khi tạo mới.
 *
 * Super admin giữ nguyên như trước (mọi cấp). Người khác chỉ đặt được cấp mình
 * quản được: admin tạo một tài khoản admin là tự nhân bản cấp của mình.
 *
 * Một cửa cho cả ô chọn lẫn phép kiểm của máy chủ — ô chọn mời một cấp mà máy
 * chủ từ chối là một nút bấm chỉ để nhận lỗi.
 */
export function creatableAdminRoles(role?: string | null): readonly string[] {
  if (role === "super_admin") return ALL_ADMIN_ROLES;
  return canCreateAdminAccount(role) ? manageableAdminRoles(role) : [];
}

const SCOPE_RANK: Readonly<Record<string, number>> = Object.freeze({ read: 1, review: 2, operations: 3, full_access: 4 });
const MAX_SCOPE_BY_ADMIN_ROLE: Readonly<Record<string, string>> = Object.freeze({
  core_team: "operations",
  support_team: "operations",
  reviewer: "review",
  viewer: "read"
});

/**
 * Phạm vi mùa cấp kèm có vượt CẤP của tài khoản không — hỏi khi người cấp không
 * phải super admin.
 *
 * Không có phép kiểm này thì bậc quản lý có một cửa sau: Core team không đặt
 * được ai thành admin, nhưng đặt được cho một tài khoản reviewer phạm vi
 * "operations" — và nhiều hàm trong database chỉ hỏi phạm vi.
 *
 * Cấp không có trong bảng (admin, super_admin, cấp lạ) trả false: người dưới
 * super admin vốn không được đặt các cấp đó.
 */
export function scopeRoleWithinAdminRole(targetRole?: string | null, scopeRole?: string | null) {
  const max = SCOPE_RANK[MAX_SCOPE_BY_ADMIN_ROLE[String(targetRole ?? "")] ?? ""];
  const asked = SCOPE_RANK[String(scopeRole ?? "")];
  if (!max || !asked) return false;
  return asked <= max;
}

/**
 * Can read the SAMPLES of the letters the system sends by itself.
 *
 * Owner decision 18/09/2026, asked for by support team: they answer the people
 * who received these letters, and until now nothing in the app showed what a
 * letter actually says.
 *
 * Wider than `canViewOutboundEmails` on purpose, and safely so: a sample is
 * built from invented data — no recipient, no real name, no working link — while
 * the log is a list of real people and their addresses.
 */
export function canViewEmailSamples(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/** Can read the outbound email log without being able to send anything. */
export function canViewOutboundEmails(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Can send the confirmation-email backfill to applicants who applied before the
 * email layer existed.
 *
 * As narrow as `canToggleApplicationForm`, and for the same reason: pressing
 * this writes to people outside the system. A mistake here is not a wrong row
 * that can be corrected — it is mail already in somebody's inbox, and a second
 * press is a second letter to the same applicant. core_team is excluded on the
 * same argument used there: nothing it already holds is an outward-facing
 * publication event, so nothing maps to this.
 *
 * This is only the global-role half. The caller must ALSO prove season scope
 * via `canOperateSeason`.
 */
export function canRunConfirmationBackfill(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/**
 * Can write and edit a DRAFT bulk-email template.
 *
 * Deliberately wider than `canViewOutboundEmails`: support_team is the group
 * that actually writes to participants, and the whole point of the Mail module
 * is that they stop filing a ticket to get a sentence changed. Writing a draft
 * sends nothing — the draft sits in the app until somebody who can approve it
 * reads it.
 */
export function canComposeEmailTemplate(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Form tùy chỉnh (BTC 15/10/2026): tạo/sửa form, bật công khai, xem câu trả lời và tải CSV.
 *
 * Support team là nhóm thật sự làm form tuyển người cho từng chương trình — cả lý do có tính năng
 * này là để họ khỏi phải nhờ lập trình. BTC chốt cả bốn vai trò dùng chung một cổng, kể cả tải
 * CSV (khác thường lệ "cổng tải hẹp hơn cổng xem"): người tạo form là người cần dữ liệu của nó.
 * Viewer và reviewer không thấy gì.
 */
export function canManageCustomForms(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can approve a template, which is what makes it eligible for a bulk send.
 *
 * As narrow as `canRunConfirmationBackfill`, and for the same reason: approval
 * is the last human read before mail reaches hundreds of inboxes, and a mistake
 * is not a wrong row that can be corrected — it is mail already delivered.
 *
 * Editing an approved template drops it back to draft, so this predicate is the
 * only way text reaches a recipient: nobody can send words an approver did not
 * read.
 */
export function canApproveEmailTemplate(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/**
 * Can press the button that sends mail to hundreds of participants.
 *
 * The narrowest gate in the Mail module, and the same allowlist as
 * `canRunConfirmationBackfill` for the same reason: a mistake here is not a
 * wrong row that can be corrected — it is mail already in somebody's inbox, and
 * there is no recall.
 *
 * Named separately from `canApproveEmailTemplate` even though the two currently
 * hold the same roles: they answer different questions, and the day one of them
 * widens, the other must not follow by accident.
 */
export function canSendBulkEmail(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/**
 * Can use the AI tools on /ai: activity ideas, content, Canva brief, industry
 * trends, document drafting.
 *
 * support_team is here by the programme owner's decision of 14/09/2026. Every
 * press sends what the user typed to DeepSeek abroad and costs API money, which
 * is why reviewer and viewer stay out. None of these tools reads programme data:
 * they work only on what the user types or uploads.
 */
export function canUseAiTools(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Can run the AI executive report, the one AI tool that reads programme data
 * (season-wide counts, never names) and sends it to DeepSeek.
 *
 * Narrower than canUseAiTools by the same 14/09/2026 decision. The caller must
 * ALSO prove canReadSeason for the season being reported.
 */
export function canRunAiExecutiveReport(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/**
 * Can open /ai/status, which says whether the DeepSeek and Tavily keys are set.
 * It never shows a key, but which paid integrations exist is an admin concern.
 */
/** VAM00053: phân tích nhu cầu mentee bằng AI — chỉ Admin (đọc hồ sơ mọi mùa, tốn phí). */
export function canRunAiMenteeNeeds(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

export function canViewAiStatus(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/**
 * Báo lỗi / góp ý cải thiện (chủ chương trình 27/10/2026): mọi tài khoản ban tổ chức đang active đều
 * GỬI được (nút ở góc màn hình). Xem hết, đổi trạng thái, trả lời và hỏi lại người gửi là việc của
 * người duyệt sửa lỗi — super_admin và admin. Người khác chỉ thấy báo lỗi của chính mình.
 */
export function canManageBaoLoi(role?: string | null) {
  return ["super_admin", "admin"].includes(role || "");
}

/**
 * Báo ban tổ chức — Mentoring issue (anh Hoàng 16/12/2026): xem danh sách, chi tiết, nghe bản thu, đổi
 * trạng thái và ghi chú nội bộ. Core team + Support team là người xử lý, admin tier đi kèm. Reviewer và
 * Viewer không: báo cáo mang tên người thật và lời kể về một người khác.
 */
export function canHandleMentoringIssues(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Drop Case (VAM00066, chủ chốt 02/01/2027): tạo, phân công, cập nhật và đóng case của một cặp đã dừng, và nhận
 * case. Support team làm được như Core team. Người gọi còn phải vận hành được mùa của cặp — kiểm ở lib/drop-cases.ts.
 */
export function canHandleDropCase(role?: string | null) {
  return ["super_admin", "admin", "core_team", "support_team"].includes(role || "");
}

/**
 * Xuất Excel hồ sơ + phiếu đánh giá của mentee phỏng vấn trực tiếp (VAM00023). Một file chứa họ tên, email,
 * SĐT, MSSV, câu trả lời đơn và nhận xét của nhiều người, nên HẸP hơn quyền xem màn hình phỏng vấn (Support
 * và mentor xem được màn hình nhưng không tải được): chỉ nhóm được xem mọi phiếu, cùng canAssignReview. Người
 * gọi còn phải có quyền vận hành mùa (canOperateSeason) — kiểm riêng ở máy chủ.
 */
export function canExportMenteeOffline(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Xuất Excel toàn bộ hồ sơ Mentor / Mentee của mùa (VAM00025, nút trên /mentors và /mentees). Một file chứa họ tên,
 * email, SĐT, MSSV, ngày sinh của hàng trăm người, nên HẸP hơn quyền xem danh sách (canBrowseParticipants mở cả
 * Support team): cùng nhóm với các file xuất hồ sơ khác (canAssignReview, canExportMenteeOffline). Người gọi còn phải
 * có quyền vận hành đúng mùa đang xuất (canOperateSeason) — kiểm riêng ở máy chủ.
 */
export function canExportParticipantProfiles(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/**
 * Cross Mentoring (VAM00061): xem đăng ký, tạo / sửa / xóa / hủy nhóm, gán mentor, gửi mail. Người gọi còn phải có
 * quyền vận hành đúng mùa — các hàm vam_cross_* trong database kiểm lại cả hai.
 */
export function canManageCrossMentoring(role?: string | null) {
  return ["super_admin", "admin", "core_team"].includes(role || "");
}

/** Gán mentor đã đủ số nhóm trong tháng (sau khi xác nhận). BTC 22/12/2026: chỉ Admin, Core Team không có quyền này. */
export function canOverrideCrossQuota(role?: string | null) {
  return role === "super_admin" || role === "admin";
}

/** Thêm / sửa / xóa danh mục lĩnh vực Cross Mentoring: chỉ Admin. */
export function canManageCrossFields(role?: string | null) {
  return role === "super_admin" || role === "admin";
}
