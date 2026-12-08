import Link from "next/link";
import { ErrorBox, KpiCard, PageHeader, SimpleTable } from "@/components/ui";
import { CUSTOM_FORMS_PATH } from "@/lib/custom-form-core";
import { describeCandidate, MATCHED_BY_LABELS, reviewDecisionLabel, ROSTER_CHECK_ROLES, ROSTER_CHECK_ROLE_LABELS } from "@/lib/form-roster-check-core";
import { checkFormRoster, parseRosterRole } from "@/lib/form-roster-check";
import { formatDateTime } from "@/lib/utils";
import { RosterDecisionForm } from "./decision-form";

/**
 * /forms/[id]/doi-chieu — câu trả lời của form so với danh sách mentee/mentor chính thức của mùa
 * (Support team 25/10/2026): gửi form đi rồi tự xem ai đã nộp, ai chưa, không phải nhờ lọc tay.
 */
export const dynamic = "force-dynamic";

export default async function CustomFormRosterCheckPage(props: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ doi_tuong?: string; season?: string | string[] }>;
}) {
  const { id } = await props.params;
  const search = (await props.searchParams) ?? {};
  const role = parseRosterRole(search.doi_tuong);
  const check = await checkFormRoster(id, { role, season: search.season });
  if (!check.ok) {
    return (
      <div className="grid gap-4">
        <PageHeader title="Đối chiếu với danh sách" />
        <ErrorBox message={check.message} />
      </div>
    );
  }
  const { form, seasonCode, result } = check.data;
  const roleLabel = ROSTER_CHECK_ROLE_LABELS[role];
  const roleLower = roleLabel.toLowerCase();
  const seasonQuery = typeof search.season === "string" ? `&season=${encodeURIComponent(search.season)}` : "";
  const pct = result.rosterSize ? Math.round((result.submitted.length / result.rosterSize) * 100) : 0;

  const notSubmittedRows = result.notSubmitted.map((p) => ({ name: p.name, email: p.emails[0] ?? "", phone: p.phones[0] ?? "" }));
  const submittedRows = result.submitted.map((e) => ({
    name: e.person.name,
    email: e.person.emails[0] ?? "",
    matchedBy: MATCHED_BY_LABELS[e.matchedBy],
    count: String(e.submissions.length),
    at: formatDateTime(e.submissions[0]?.createdAt)
  }));
  const outsiderRows = result.outsiders.map((o) => ({
    name: o.submission.name,
    email: o.submission.emails.join(", "),
    phone: o.submission.phones.join(", "),
    at: formatDateTime(o.submission.createdAt),
    note: o.note
  }));
  const reviewRows = result.review.map((r) => ({
    name: r.submission.name,
    email: r.submission.emails.join(", "),
    phone: r.submission.phones.join(", "),
    at: formatDateTime(r.submission.createdAt),
    candidates: r.candidates.map(describeCandidate),
    responseId: r.submission.responseId,
    options: [
      ...r.candidates.map((c) => ({ value: `nguoi:${c.person.personId}`, label: `Là ${c.person.name || "(không tên)"}` })),
      { value: "vai_khac", label: reviewDecisionLabel("vai_khac", role) },
      { value: "ngoai", label: reviewDecisionLabel("ngoai", role) }
    ]
  }));
  const seasonValue = typeof search.season === "string" ? search.season : "";
  const decidedRows = result.decided.map((d) => ({
    name: d.submission.name,
    email: d.submission.emails.join(", "),
    decision: d.person ? `Là ${d.person.name || "(không tên)"}` : reviewDecisionLabel(d.decision.kind, role),
    at: formatDateTime(d.decision.decidedAt),
    responseId: d.submission.responseId
  }));

  return (
    <div className="grid gap-4">
      <Link href={`${CUSTOM_FORMS_PATH}/${form.id}/tra-loi`} className="text-sm text-vam-green underline">
        ← Về câu trả lời của form “{form.title}”
      </Link>
      <PageHeader
        title={`Đối chiếu — ${form.title}`}
        description={`So câu trả lời với danh sách ${roleLower} chính thức mùa ${seasonCode} (cùng danh sách ở trang ${roleLabel}).`}
      />

      <div className="flex flex-wrap items-center gap-2" data-testid="roster-role-switch">
        <span className="text-sm text-slate-600">Đối chiếu với:</span>
        {ROSTER_CHECK_ROLES.map((r) => (
          <Link
            key={r}
            href={`${CUSTOM_FORMS_PATH}/${form.id}/doi-chieu?doi_tuong=${r}${seasonQuery}`}
            aria-current={r === role ? "page" : undefined}
            className={
              r === role
                ? "rounded-md bg-vam-green px-3 py-1.5 text-sm font-semibold text-white"
                : "rounded-md border border-vam-line px-3 py-1.5 text-sm text-vam-ink hover:bg-vam-mint/40"
            }
          >
            {ROSTER_CHECK_ROLE_LABELS[r]}
          </Link>
        ))}
        <a
          href={`/api/exports/custom-form/${form.id}/doi-chieu?doi_tuong=${role}${seasonQuery}`}
          data-testid="download-roster-check"
          className="ml-auto rounded-md bg-vam-green px-4 py-2 text-sm font-semibold text-white hover:bg-vam-green/90"
        >
          Tải CSV đối chiếu
        </a>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" data-testid="roster-check-kpis">
        <KpiCard label={`${roleLabel} chính thức`} value={result.rosterSize} helper={`Mùa ${seasonCode}`} />
        <KpiCard label="Đã nộp" value={result.submitted.length} tone="success" helper={`${pct}% danh sách`} />
        <KpiCard label="Chưa nộp" value={result.notSubmitted.length} tone={result.notSubmitted.length ? "warning" : "default"} />
        <KpiCard
          label="Cần xem xét"
          value={result.review.length}
          tone={result.review.length ? "warning" : "default"}
          helper="Trùng một phần thông tin"
        />
        <KpiCard
          label="Người nộp ngoài danh sách"
          value={result.outsiders.length}
          tone={result.outsiders.length ? "danger" : "default"}
          helper="Không khớp ai trong danh sách"
        />
      </div>

      <section className="grid gap-2" data-testid="roster-not-submitted">
        <h2 className="text-base font-semibold text-vam-ink">Chưa nộp ({result.notSubmitted.length})</h2>
        <SimpleTable
          rows={notSubmittedRows}
          search="Tìm người chưa nộp theo tên, email…"
          columns={[
            { key: "name", label: "Họ và tên" },
            { key: "email", label: "Email" },
            { key: "phone", label: "Số điện thoại", nowrap: true }
          ]}
        />
      </section>

      <section className="grid gap-2" data-testid="roster-review">
        <h2 className="text-base font-semibold text-vam-ink">Cần xem xét ({result.review.length})</h2>
        <p className="text-xs text-slate-600">
          Người nộp trùng một phần thông tin với {roleLower} trong danh sách (chỉ trùng họ tên, hoặc email/SĐT trùng nhiều người). Chưa
          tính là đã nộp; mọi ứng viên nghi trùng được liệt kê để người xem tự đối chiếu.
        </p>
        <SimpleTable
          rows={reviewRows}
          columns={[
            { key: "name", label: "Họ tên trên form" },
            { key: "email", label: "Email trên form" },
            { key: "phone", label: "SĐT trên form", nowrap: true },
            { key: "at", label: "Gửi lúc", nowrap: true },
            {
              key: "candidates",
              label: "Ứng viên nghi trùng (trường khớp / khác / thiếu)",
              render: (row) => (
                <ul className="grid gap-1">
                  {row.candidates.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )
            },
            {
              key: "responseId",
              label: "Duyệt",
              render: (row) => (
                <RosterDecisionForm formId={form.id} role={role} season={seasonValue} responseId={row.responseId} options={row.options} />
              )
            }
          ]}
        />
      </section>

      <section className="grid gap-2" data-testid="roster-decided">
        <h2 className="text-base font-semibold text-vam-ink">Đã duyệt tay ({result.decided.length})</h2>
        <p className="text-xs text-slate-600">
          Dòng “Cần xem xét” đã có quyết định: chọn một {roleLower} thì tính là đã nộp; chọn vai kia hoặc người ngoài hệ thống thì vào
          “ngoài danh sách”. Bỏ duyệt để đưa dòng về “Cần xem xét”.
        </p>
        <SimpleTable
          rows={decidedRows}
          columns={[
            { key: "name", label: "Họ tên trên form" },
            { key: "email", label: "Email trên form" },
            { key: "decision", label: "Quyết định" },
            { key: "at", label: "Duyệt lúc", nowrap: true },
            {
              key: "responseId",
              label: "",
              render: (row) => <RosterDecisionForm formId={form.id} role={role} season={seasonValue} responseId={row.responseId} options={[]} />
            }
          ]}
        />
      </section>

      <section className="grid gap-2" data-testid="roster-outsiders">
        <h2 className="text-base font-semibold text-vam-ink">Người nộp không có trong danh sách ({result.outsiders.length})</h2>
        <SimpleTable
          rows={outsiderRows}
          columns={[
            { key: "name", label: "Họ tên trên form" },
            { key: "email", label: "Email trên form" },
            { key: "phone", label: "SĐT trên form", nowrap: true },
            { key: "at", label: "Gửi lúc", nowrap: true },
            { key: "note", label: "Ghi chú" }
          ]}
        />
      </section>

      <section className="grid gap-2" data-testid="roster-submitted">
        <h2 className="text-base font-semibold text-vam-ink">Đã nộp ({result.submitted.length})</h2>
        <SimpleTable
          rows={submittedRows}
          search="Tìm người đã nộp theo tên, email…"
          columns={[
            { key: "name", label: "Họ và tên" },
            { key: "email", label: "Email" },
            { key: "matchedBy", label: "Khớp theo" },
            { key: "count", label: "Số lần nộp", nowrap: true },
            { key: "at", label: "Gửi lần cuối", nowrap: true }
          ]}
        />
      </section>

      <p className="text-xs text-slate-600">
        Cách khớp: email (email trong hồ sơ hoặc email trên đơn mùa {seasonCode}) → số điện thoại (mỗi thứ phải trỏ đúng một người). Chỉ trùng họ tên,
        hoặc email/SĐT trùng nhiều người, thì vào “Cần xem xét” cho tới khi admin duyệt tay. Người nộp dùng email/SĐT của một{" "}
        {role === "mentee" ? "mentor" : "mentee"} nằm ở “ngoài danh sách”, không tính là đã nộp.
      </p>
    </div>
  );
}
