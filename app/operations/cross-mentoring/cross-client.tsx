"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { deleteCrossGroupAction, setCrossFormOpenAction } from "@/app/actions/cross-mentoring";
import { EmptyState, KpiCard } from "@/components/ui";
import type { CrossActionResult } from "@/lib/cross-mentoring-action-types";
import { CROSS_GROUP_STATUSES, CROSS_GROUP_STATUS_LABELS, crossGroupActions, type CrossGroupStatus } from "@/lib/cross-mentoring-core";
import {
  DEFAULT_GROUP_FILTER,
  DEFAULT_GROUP_SORT,
  EMPTY_MENTEE_FILTER,
  EMPTY_MENTOR_FILTER,
  crossStats,
  crossThisMonth,
  filterCrossGroups,
  uniqueOptions,
  type CrossBoard,
  type CrossFormRow,
  type CrossGroupFilter,
  type CrossGroupRow,
  type CrossGroupSort,
  type CrossGroupSortKey,
  type CrossMentorFilter
} from "@/lib/cross-mentoring-view-core";
import { CUSTOM_FORMS_PATH } from "@/lib/custom-form-core";
import { cn, formatDate } from "@/lib/utils";
import { CancelDialog, FieldListDialog, GroupDetail } from "./dialogs";
import { GroupDialog } from "./group-dialog";
import { MailDialog, MailTemplateDialog } from "./mail-dialog";
import { Modal, MultiFilter, Notice, dangerButton, inputClass, outlineButton, primaryButton, smallButton } from "./parts";
import { MenteePanel, MentorPanel } from "./registrations";

/** Màn hình tự đọc lại sau chừng này, và mỗi khi quay lại tab: vài người BTC gom nhóm cùng lúc. */
const REFRESH_MS = 60_000;

type Open =
  | { kind: "create" }
  | { kind: "edit" | "detail" | "delete" | "cancel" | "askMail"; group: CrossGroupRow }
  | { kind: "mail"; groupIds: string[]; renotifyMentor: boolean }
  | { kind: "mentees" | "mentors" | "fields" | "templates" }
  | null;

const STATUS_TONE: Record<CrossGroupStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  finalized: "bg-blue-100 text-blue-800",
  sent: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-red-100 text-red-800"
};

const COLUMNS: Array<{ key: CrossGroupSortKey; label: string }> = [
  { key: "code", label: "Mã nhóm" },
  { key: "field", label: "Lĩnh vực" },
  { key: "members", label: "Số mentee" },
  { key: "mentor", label: "Mentor" },
  { key: "creator", label: "Người tạo" },
  { key: "createdAt", label: "Ngày tạo" },
  { key: "status", label: "Trạng thái" }
];

export function CrossMentoringClient({ seasonId, board, access, nowMs }: {
  seasonId: string;
  board: CrossBoard;
  access: { canOverrideQuota: boolean; canEditFields: boolean };
  nowMs: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<CrossActionResult | null>(null);
  const [filter, setFilter] = useState<CrossGroupFilter>(DEFAULT_GROUP_FILTER);
  const [sort, setSort] = useState<CrossGroupSort>(DEFAULT_GROUP_SORT);
  // Bộ lọc nằm ở đây chứ không trong từng cửa sổ: đóng mở lại vẫn giữ nguyên.
  const [menteeFilter, setMenteeFilter] = useState(EMPTY_MENTEE_FILTER);
  const [pickMenteeFilter, setPickMenteeFilter] = useState(EMPTY_MENTEE_FILTER);
  const [mentorFilter, setMentorFilter] = useState(EMPTY_MENTOR_FILTER);
  const [pickMentorFilter, setPickMentorFilter] = useState<CrossMentorFilter>({ ...EMPTY_MENTOR_FILTER, room: "open" });
  /** Nhóm Đã chốt được tick để gửi mail cùng lúc. Giữ cả nhóm đang bị bộ lọc ẩn. */
  const [ticked, setTicked] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const stats = crossStats(board, nowMs);
  const shown = useMemo(() => filterCrossGroups(board.groups, filter, sort), [board.groups, filter, sort]);
  const creators = useMemo(
    () => Array.from(new Map(board.groups.filter((g) => g.createdById).map((g) => [g.createdById as string, g.createdByName])).entries()),
    [board.groups]
  );
  const mailable = board.groups.filter((g) => g.status === "finalized");
  const picked = mailable.filter((g) => ticked.includes(g.id)).map((g) => g.id);
  const shownMailable = shown.filter((g) => g.status === "finalized").map((g) => g.id);
  const allTicked = shownMailable.length > 0 && shownMailable.every((id) => picked.includes(id));
  const openMail = (groupIds: string[], renotifyMentor = false) => {
    setNotice(null);
    setOpen({ kind: "mail", groupIds, renotifyMentor });
  };
  const set = (patch: Partial<CrossGroupFilter>) => setFilter((now) => ({ ...now, ...patch }));

  const done = (result: CrossActionResult) => {
    setNotice(result);
    if (result.ok) setOpen(null);
    router.refresh();
  };
  const openGroup = (kind: "create" | "edit", group?: CrossGroupRow) => {
    setNotice(null);
    // Lọc ngành điền sẵn theo lĩnh vực của nhóm; các bộ lọc khác giữ như lần trước.
    setPickMentorFilter((now) => ({ ...now, industries: group?.field ? [group.field] : [] }));
    setOpen(kind === "create" || !group ? { kind: "create" } : { kind: "edit", group });
  };

  const exportExcel = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/exports/cross-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seasonId, ids: shown.map((g) => g.id) })
      });
      if (!response.ok) throw new Error(await response.text());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "nhom-cross-mentoring.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice({ ok: false, message: "Không xuất được file Excel. Vui lòng thử lại." });
    } finally {
      setExporting(false);
    }
  };

  const rowActions = (group: CrossGroupRow) => {
    const actions = crossGroupActions(group.status, group.mailStarted);
    return (
      <div className="flex flex-wrap gap-1.5">
        {actions.includes("edit_members") ? (
          <button type="button" onClick={() => openGroup("edit", group)} className={smallButton}>{actions.includes("edit_mentor") ? "Sửa" : "Sửa thành viên"}</button>
        ) : null}
        {actions.includes("send_mail") ? <button type="button" onClick={() => openMail([group.id])} className={smallButton}>{group.mailStarted ? "Gửi lại mail" : "Gửi mail"}</button> : null}
        {actions.includes("delete") ? <button type="button" onClick={() => { setNotice(null); setOpen({ kind: "delete", group }); }} className={cn(smallButton, "text-red-700")}>Xóa</button> : null}
        {actions.includes("cancel") ? <button type="button" onClick={() => { setNotice(null); setOpen({ kind: "cancel", group }); }} className={cn(smallButton, "text-red-700")}>Hủy</button> : null}
        {actions.length ? null : <span className="text-xs text-slate-500">Chỉ xem</span>}
      </div>
    );
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openGroup("create")} className={primaryButton}>Tạo nhóm</button>
          <button type="button" onClick={() => setOpen({ kind: "mentees" })} className={outlineButton}>Xem đăng ký Mentee</button>
          <button type="button" onClick={() => setOpen({ kind: "mentors" })} className={outlineButton}>Xem đăng ký Mentor</button>
          {access.canEditFields ? <button type="button" onClick={() => setOpen({ kind: "fields" })} className={outlineButton}>Danh mục lĩnh vực</button> : null}
          {access.canEditFields ? <button type="button" onClick={() => setOpen({ kind: "templates" })} className={outlineButton}>Mẫu mail</button> : null}
        </div>

        {notice ? <Notice tone={notice.ok ? "ok" : "error"}>{notice.message}</Notice> : null}

        <FormSwitches seasonId={seasonId} forms={board.forms} onDone={done} />

        <div className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="Nhóm tạo trong tháng" value={stats.groupsThisMonth} />
          <KpiCard label="Đăng ký đang chờ gom" value={stats.waiting} helper={stats.longWaiting ? `${stats.longWaiting} đăng ký chờ quá 14 ngày` : undefined} />
          <KpiCard label="Mentor còn chỗ trong tháng" value={stats.openMentors} />
        </div>

        <section aria-label="Danh sách nhóm" className="rounded-lg border border-vam-line bg-white p-4 shadow-soft">
          <div className="mb-3 space-y-2">
            <input type="search" aria-label="Tìm nhóm" placeholder="Tìm mã nhóm, tên Mentee, tên Mentor" value={filter.search} onChange={(e) => set({ search: e.target.value })} className={inputClass} />
            <div className="flex flex-wrap items-center gap-2">
              <MultiFilter label="Trạng thái" options={CROSS_GROUP_STATUSES} labels={CROSS_GROUP_STATUS_LABELS} value={filter.status} onChange={(status) => set({ status })} />
              <MultiFilter label="Lĩnh vực" options={uniqueOptions(board.fields, board.groups.map((g) => g.field))} value={filter.field} onChange={(field) => set({ field })} />
              <select aria-label="Người tạo" value={filter.creator} onChange={(e) => set({ creator: e.target.value })} className="h-10 max-w-full rounded-md border border-vam-line bg-white px-2 text-sm">
                <option value="">Người tạo: tất cả</option>
                {creators.map(([id, name]) => <option key={id} value={id}>{name || "Không rõ"}</option>)}
              </select>
              <label className="flex items-center gap-1 text-sm text-slate-600">Từ <input type="date" aria-label="Tạo từ ngày" value={filter.from} onChange={(e) => set({ from: e.target.value })} className="h-10 rounded-md border border-vam-line px-2" /></label>
              <label className="flex items-center gap-1 text-sm text-slate-600">đến <input type="date" aria-label="Tạo đến ngày" value={filter.to} onChange={(e) => set({ to: e.target.value })} className="h-10 rounded-md border border-vam-line px-2" /></label>
              <button type="button" onClick={() => set(crossThisMonth(nowMs))} className={smallButton}>Tháng này</button>
              <button type="button" onClick={() => setFilter(DEFAULT_GROUP_FILTER)} className={smallButton}>Xóa lọc</button>
              <span className="text-sm font-medium" aria-live="polite">{shown.length} nhóm</span>
              <button type="button" onClick={exportExcel} disabled={exporting || !shown.length} className={cn(outlineButton, "sm:ml-auto")}>{exporting ? "Đang xuất…" : "Xuất Excel"}</button>
              <button type="button" onClick={() => openMail(picked)} disabled={!picked.length} className={primaryButton}>Gửi mail các nhóm đã chọn ({picked.length})</button>
            </div>
          </div>
          {shown.length ? (
            <div className="vam-table-frame">
              <table className="w-full min-w-[900px] divide-y divide-vam-line text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label="Chọn mọi nhóm Đã chốt đang hiện"
                        checked={allTicked}
                        disabled={!shownMailable.length}
                        onChange={(e) => setTicked((now) => (e.target.checked ? uniqueOptions(now, shownMailable) : now.filter((id) => !shownMailable.includes(id))))}
                      />
                    </th>
                    {COLUMNS.map((c) => (
                      <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"} className="px-3 py-2 text-left">
                        <button type="button" onClick={() => setSort((now) => ({ key: c.key, desc: now.key === c.key ? !now.desc : false }))} className="whitespace-nowrap text-xs font-semibold uppercase text-slate-500 hover:text-vam-ink">
                          {c.label}{sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                        </button>
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2 text-left text-xs font-semibold uppercase text-slate-500">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vam-line">
                  {shown.map((g) => (
                    <tr key={g.id} onClick={() => setOpen({ kind: "detail", group: g })} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        {g.status === "finalized" ? (
                          <input type="checkbox" aria-label={`Chọn nhóm ${g.code} để gửi mail`} checked={ticked.includes(g.id)} onChange={(e) => setTicked((now) => (e.target.checked ? [...now, g.id] : now.filter((id) => id !== g.id)))} />
                        ) : null}
                      </td>
                      <td className="px-3 py-2"><button type="button" className="whitespace-nowrap font-medium text-vam-green hover:underline">{g.code}</button></td>
                      <td className="px-3 py-2">{g.field || "-"}</td>
                      <td className="px-3 py-2">{g.memberIds.length}</td>
                      <td className="px-3 py-2">{g.mentorName || "-"}</td>
                      <td className="px-3 py-2">{g.createdByName || "-"}</td>
                      <td className="whitespace-nowrap px-3 py-2">{formatDate(g.createdAt)}</td>
                      <td className="px-3 py-2"><span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[g.status])}>{CROSS_GROUP_STATUS_LABELS[g.status]}</span>{g.status === "finalized" && g.mailStarted ? <span className="mt-1 block text-xs text-amber-800">Còn người chưa có mail</span> : null}</td>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>{rowActions(g)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState message={board.groups.length ? "Không có nhóm nào khớp bộ lọc." : "Mùa này chưa có nhóm nào. Bấm “Tạo nhóm” để bắt đầu."} />
          )}
        </section>
      </div>

      {open?.kind === "create" || open?.kind === "edit" ? (
        <GroupDialog
          seasonId={seasonId}
          board={board}
          group={open.kind === "edit" ? open.group : null}
          canOverride={access.canOverrideQuota}
          menteeFilter={pickMenteeFilter}
          onMenteeFilter={setPickMenteeFilter}
          mentorFilter={pickMentorFilter}
          onMentorFilter={setPickMentorFilter}
          onDone={(result, membersChanged) => {
            done(result);
            if (membersChanged && open.kind === "edit" && open.group.mailStarted) setOpen({ kind: "askMail", group: open.group });
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "askMail" ? (
        <Modal
          size="sm"
          title={`Gửi mail báo thay đổi của nhóm ${open.group.code}?`}
          onClose={() => setOpen(null)}
          footer={
            <>
              <button type="button" onClick={() => setOpen(null)} className={outlineButton}>Không gửi</button>
              <button type="button" onClick={() => openMail([open.group.id], true)} className={primaryButton}>Xem trước và gửi</button>
            </>
          }
        >
          <p className="text-sm">Đã lưu thành viên mới. Nhóm này đã có mail gửi đi trước đó: gửi mail cho người mới và báo lại cho Mentor danh sách hiện tại? Bạn vẫn chọn lại người nhận được ở bước sau.</p>
        </Modal>
      ) : null}
      {open?.kind === "mail" ? (
        <MailDialog
          key={open.groupIds.join()}
          seasonId={seasonId}
          groupIds={open.groupIds}
          renotifyMentor={open.renotifyMentor}
          onSent={() => {
            setTicked([]);
            router.refresh();
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "templates" ? <MailTemplateDialog seasonId={seasonId} onDone={done} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "detail" ? (
        <GroupDetail
          seasonId={seasonId}
          board={board}
          group={board.groups.find((g) => g.id === open.group.id) ?? open.group}
          actions={rowActions(board.groups.find((g) => g.id === open.group.id) ?? open.group)}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "delete" ? <DeleteDialog seasonId={seasonId} group={open.group} onDone={done} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "cancel" ? <CancelDialog seasonId={seasonId} group={open.group} onDone={done} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "fields" ? <FieldListDialog seasonId={seasonId} fields={board.fields} onDone={done} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "mentees" ? (
        <MenteePanel seasonId={seasonId} rows={board.mentees} options={board.options.mentee} filter={menteeFilter} onFilter={setMenteeFilter} onClose={() => setOpen(null)} />
      ) : null}
      {open?.kind === "mentors" ? (
        <MentorPanel seasonId={seasonId} rows={board.mentors} options={board.options.mentor} filter={mentorFilter} onFilter={setMentorFilter} onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}

function DeleteDialog({ seasonId, group, onDone, onClose }: { seasonId: string; group: CrossGroupRow; onDone: (r: CrossActionResult) => void; onClose: () => void }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const submit = () =>
    startTransition(async () => {
      try {
        const result = await deleteCrossGroupAction(seasonId, group.id);
        if (result.ok) onDone(result);
        else setError(result.message);
      } catch {
        setError("Không gửi được yêu cầu. Vui lòng thử lại.");
      }
    });
  return (
    <Modal
      size="sm"
      title={`Xóa nhóm ${group.code}?`}
      onClose={() => !pending && onClose()}
      alert={error ? <Notice tone="error">{error}</Notice> : null}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={pending} className={outlineButton}>Không xóa</button>
          <button type="button" onClick={submit} disabled={pending} className={dangerButton}>{pending ? "Đang xóa…" : "Xóa nhóm"}</button>
        </>
      }
    >
      <p className="text-sm">
        {group.memberIds.length} đăng ký trong nhóm sẽ về Chờ gom{group.status === "finalized" ? ", Mentor được trả lại chỗ" : ""}, và mã {group.code} được cấp lại cho nhóm tạo sau. Không khôi phục được nhóm đã xóa.
      </p>
    </Modal>
  );
}

// ── Công tắc form ───────────────────────────────────────────────────────────

const ROLE_LABEL = { mentee: "Form Mentee", mentor: "Form Mentor" } as const;

function formNote(form: CrossFormRow): string {
  if (form.status === "published" && form.availability === "not_open") return "Đã bật, chưa tới giờ mở";
  if (form.status === "published" && form.availability === "closed") return "Đã bật nhưng quá hạn đóng, sửa giờ trong form";
  if (form.status === "published") return "Đang mở";
  return form.status === "draft" ? "Nháp, chưa mở" : "Đang đóng";
}

function FormSwitches({ seasonId, forms, onDone }: { seasonId: string; forms: CrossFormRow[]; onDone: (r: CrossActionResult) => void }) {
  const [pending, startTransition] = useTransition();
  const toggle = (form: CrossFormRow) =>
    startTransition(async () => {
      try {
        onDone(await setCrossFormOpenAction(seasonId, form.id, form.status !== "published"));
      } catch {
        onDone({ ok: false, message: "Không đổi được trạng thái form. Vui lòng thử lại." });
      }
    });
  if (!forms.length) {
    return (
      <p className="rounded-md border border-dashed border-vam-line bg-white px-3 py-2 text-sm text-slate-600">
        Mùa này chưa có form đăng ký Cross Mentoring. Vào <Link href={CUSTOM_FORMS_PATH} className="font-medium text-vam-green underline">Form tùy chỉnh</Link> để gắn form cho mùa.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {forms.map((form) => {
        const on = form.status === "published";
        return (
          <div key={form.id} className="flex items-center justify-between gap-3 rounded-lg border border-vam-line bg-white px-3 py-2">
            <div className="min-w-0 text-sm">
              <div className="font-medium text-vam-ink">{ROLE_LABEL[form.role]} · <span className={on && form.availability === "open" ? "text-green-700" : "text-slate-500"}>{formNote(form)}</span></div>
              <Link href={`${CUSTOM_FORMS_PATH}/${form.id}`} className="block truncate text-xs text-vam-green hover:underline">{form.title || "Sửa form"}</Link>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={`Mở nhận đăng ký: ${ROLE_LABEL[form.role]}${form.title ? ` (${form.title})` : ""}`}
              disabled={pending}
              onClick={() => toggle(form)}
              className={cn("relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50", on ? "bg-vam-green" : "bg-slate-300")}
            >
              <span aria-hidden="true" className={cn("absolute top-1 h-5 w-5 rounded-full bg-white transition-all", on ? "left-6" : "left-1")} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
