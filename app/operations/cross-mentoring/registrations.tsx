"use client";

import { useEffect, useState } from "react";
import { loadCrossAnswersAction } from "@/app/actions/cross-mentoring";
import type { CrossAnswer } from "@/lib/cross-mentoring-action-types";
import { CROSS_REGISTRATION_STATE_LABELS, type CrossRegistrationState } from "@/lib/cross-mentoring-core";
import {
  EMPTY_MENTEE_FILTER,
  EMPTY_MENTOR_FILTER,
  crossPickProblem,
  filterCrossMentees,
  filterCrossMentors,
  isCrossMentorFull,
  isPrimaryMentorOf,
  type CrossFilterOptions,
  type CrossMenteeFilter,
  type CrossMenteeRow,
  type CrossMentorFilter,
  type CrossMentorRow
} from "@/lib/cross-mentoring-view-core";
import { cn, formatDateTime } from "@/lib/utils";
import { Modal, MultiFilter, Notice, ProfileTag, StateTag, inputClass, outlineButton, smallButton } from "./parts";

const th = "whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase text-slate-500";
const td = "px-3 py-2 align-top text-sm";

// ── Mentee ──────────────────────────────────────────────────────────────────

const STATES: CrossRegistrationState[] = ["waiting", "long_waiting", "grouped"];

export function MenteeFilters({ value, onChange, options, count, lockState }: {
  value: CrossMenteeFilter;
  onChange: (next: CrossMenteeFilter) => void;
  options: CrossFilterOptions["mentee"];
  count: number;
  /** Cửa sổ Thêm mentee luôn chỉ có Chờ gom và Chờ lâu. */
  lockState?: boolean;
}) {
  const set = (patch: Partial<CrossMenteeFilter>) => onChange({ ...value, ...patch });
  return (
    <div className="mb-3 space-y-2">
      <input type="search" aria-label="Tìm mentee" placeholder="Tìm họ tên, mã Mentee, email" value={value.search} onChange={(e) => set({ search: e.target.value })} className={inputClass} />
      <div className="flex flex-wrap items-center gap-2">
        <MultiFilter label="Nhóm ngành" options={options.industry} value={value.industry} onChange={(industry) => set({ industry })} />
        <MultiFilter label="Chủ đề" options={options.topics} value={value.topics} onChange={(topics) => set({ topics })} />
        <MultiFilter label="Mức độ" options={options.level} value={value.level} onChange={(level) => set({ level })} />
        <MultiFilter label="Hình thức" options={options.format} value={value.format} onChange={(format) => set({ format })} />
        <MultiFilter label="Sinh viên năm" options={options.year} value={value.year} onChange={(year) => set({ year })} />
        <MultiFilter label="Trao đổi với Mentor chính" options={options.talked} value={value.talked} onChange={(talked) => set({ talked })} />
        {lockState ? null : (
          <MultiFilter label="Trạng thái" options={STATES} labels={CROSS_REGISTRATION_STATE_LABELS} value={value.state} onChange={(state) => set({ state })} />
        )}
        <button type="button" onClick={() => onChange(EMPTY_MENTEE_FILTER)} className={smallButton}>Xóa lọc</button>
        <span className="text-sm font-medium text-vam-ink" aria-live="polite">{count} đăng ký</span>
      </div>
    </div>
  );
}

export function MenteePanel({ seasonId, rows, options, filter, onFilter, onClose }: {
  seasonId: string;
  rows: CrossMenteeRow[];
  options: CrossFilterOptions["mentee"];
  filter: CrossMenteeFilter;
  onFilter: (next: CrossMenteeFilter) => void;
  onClose: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId);
  const shown = filterCrossMentees(rows, filter);
  return (
    <Modal title={open ? `Đăng ký của ${open.name}` : "Đăng ký Mentee"} onClose={open ? () => setOpenId(null) : onClose}>
      {open ? (
        <AnswerView seasonId={seasonId} kind="mentee" id={open.id} submittedAt={open.submittedAt} onBack={() => setOpenId(null)}>
          <StateTag state={open.state} /> <ProfileTag profile={open.profile} />
          {open.groupCode ? <span className="text-sm">Nhóm {open.groupCode}</span> : null}
        </AnswerView>
      ) : (
        <>
          <MenteeFilters value={filter} onChange={onFilter} options={options} count={shown.length} />
          <div className="overflow-x-auto rounded-md border border-vam-line">
            <table className="w-full min-w-[900px] divide-y divide-vam-line">
              <thead className="bg-slate-50">
                <tr>{["Mã", "Họ tên", "Ngành", "Vấn đề", "Mức độ", "Hình thức", "Trạng thái", "Số nhóm"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-vam-line">
                {shown.map((r) => (
                  <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer hover:bg-slate-50">
                    <td className={cn(td, "whitespace-nowrap")}>{r.code || "-"}</td>
                    <td className={td}>
                      <button type="button" className="text-left font-medium text-vam-green hover:underline">{r.name}</button>
                      <div className="text-xs text-slate-500">{r.email}</div>
                    </td>
                    <td className={td}>{r.industry || "-"}</td>
                    <td className={td}>
                      <div className="text-xs text-slate-500">{r.topics.join(" · ")}</div>
                      <div className="line-clamp-2 max-w-xs">{r.problem || "-"}</div>
                    </td>
                    <td className={td}>{r.level || "-"}</td>
                    <td className={td}>{r.format || "-"}</td>
                    <td className={td}><div className="flex flex-col items-start gap-1"><StateTag state={r.state} /><ProfileTag profile={r.profile} /></div></td>
                    <td className={td}>{r.groupCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length ? null : <p className="px-4 py-8 text-center text-sm text-slate-500">Không có đăng ký nào.</p>}
          </div>
        </>
      )}
    </Modal>
  );
}

/** Danh sách tick trong cửa sổ nhóm. Tick là vào nhóm ngay, nên đổi bộ lọc không làm mất người đã chọn. */
export function MenteePicker({ rows, options, filter, onFilter, members, groupId, onToggle }: {
  rows: CrossMenteeRow[];
  options: CrossFilterOptions["mentee"];
  filter: CrossMenteeFilter;
  onFilter: (next: CrossMenteeFilter) => void;
  members: CrossMenteeRow[];
  groupId: string | null;
  onToggle: (id: string, checked: boolean) => void;
}) {
  const chosen = new Set(members.map((m) => m.id));
  // Người vừa bị bỏ khỏi chính nhóm này vẫn phải tìm lại được.
  const available = rows.filter((r) => chosen.has(r.id) || r.groupId === groupId || (r.groupId === null && r.state !== "grouped"));
  const shown = filterCrossMentees(available, { ...filter, state: [] });
  return (
    <div className="rounded-md border border-vam-line p-3">
      <MenteeFilters value={filter} onChange={onFilter} options={options} count={shown.length} lockState />
      <ul className="max-h-80 divide-y divide-vam-line overflow-y-auto">
        {shown.map((r) => {
          const checked = chosen.has(r.id);
          const problem = checked ? null : crossPickProblem(r, members, groupId);
          return (
            <li key={r.id}>
              <label className={cn("flex items-start gap-3 px-1 py-2 text-sm", problem ? "opacity-60" : "cursor-pointer hover:bg-slate-50")}>
                <input type="checkbox" className="mt-1" aria-label={`Chọn ${r.name}`} checked={checked} disabled={Boolean(problem)} onChange={(e) => onToggle(r.id, e.target.checked)} />
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-vam-ink">{r.name}</span>{r.code ? ` · ${r.code}` : ""} <StateTag state={r.state} /> <ProfileTag profile={r.profile} />
                  <span className="block text-slate-600">{[r.industry, r.topics.join(", "), r.format].filter(Boolean).join(" · ")}</span>
                  <span className="line-clamp-2 text-slate-500">{r.problem}</span>
                  {problem ? <span className="block text-amber-800">{problem}</span> : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {shown.length ? null : <p className="py-4 text-center text-sm text-slate-500">Không có đăng ký nào đang chờ gom.</p>}
    </div>
  );
}

// ── Mentor ──────────────────────────────────────────────────────────────────

export function MentorFilters({ value, onChange, options, count }: {
  value: CrossMentorFilter;
  onChange: (next: CrossMentorFilter) => void;
  options: CrossFilterOptions["mentor"];
  count: number;
}) {
  const set = (patch: Partial<CrossMentorFilter>) => onChange({ ...value, ...patch });
  const select = "h-10 rounded-md border border-vam-line bg-white px-2 text-sm text-vam-ink";
  return (
    <div className="mb-3 space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <input type="search" aria-label="Tìm mentor" placeholder="Tìm họ tên, đơn vị công tác, chức danh" value={value.search} onChange={(e) => set({ search: e.target.value })} className={inputClass} />
        <input type="search" aria-label="Từ khóa chủ đề" placeholder="Từ khóa trong chuyên sâu, chủ đề" value={value.topic} onChange={(e) => set({ topic: e.target.value })} className={inputClass} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <MultiFilter label="Nhóm ngành" options={options.industries} value={value.industries} onChange={(industries) => set({ industries })} />
        <MultiFilter label="Hình thức" options={options.format} value={value.format} onChange={(format) => set({ format })} />
        <select aria-label="Số nhóm tối đa" value={value.max} onChange={(e) => set({ max: e.target.value as CrossMentorFilter["max"] })} className={select}>
          <option value="">Số nhóm tối đa: tất cả</option>
          <option value="1">1 nhóm/tháng</option>
          <option value="2">2 nhóm/tháng</option>
        </select>
        <select aria-label="Tình trạng" value={value.room} onChange={(e) => set({ room: e.target.value as CrossMentorFilter["room"] })} className={select}>
          <option value="">Tình trạng: tất cả</option>
          <option value="open">Còn chỗ trong tháng</option>
          <option value="full">Đã đủ</option>
        </select>
        <button type="button" onClick={() => onChange(EMPTY_MENTOR_FILTER)} className={smallButton}>Xóa lọc</button>
        <span className="text-sm font-medium text-vam-ink" aria-live="polite">{count} mentor</span>
      </div>
    </div>
  );
}

const quotaText = (r: CrossMentorRow) => `${r.used}/${r.max}`;
const industriesText = (r: CrossMentorRow) => [...r.industries, ...(r.industryOther ? [r.industryOther] : [])].join(" · ");

export function MentorPanel({ seasonId, rows, options, filter, onFilter, onClose }: {
  seasonId: string;
  rows: CrossMentorRow[];
  options: CrossFilterOptions["mentor"];
  filter: CrossMentorFilter;
  onFilter: (next: CrossMentorFilter) => void;
  onClose: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId);
  const shown = filterCrossMentors(rows, filter);
  return (
    <Modal title={open ? `Đăng ký của ${open.name}` : "Đăng ký Mentor"} onClose={open ? () => setOpenId(null) : onClose}>
      {open ? (
        <AnswerView seasonId={seasonId} kind="mentor" id={open.id} submittedAt={open.submittedAt} onBack={() => setOpenId(null)}>
          <ProfileTag profile={open.profile} /> <span className="text-sm">Đã nhận {quotaText(open)} nhóm trong tháng</span>
        </AnswerView>
      ) : (
        <>
          <MentorFilters value={filter} onChange={onFilter} options={options} count={shown.length} />
          <div className="overflow-x-auto rounded-md border border-vam-line">
            <table className="w-full min-w-[900px] divide-y divide-vam-line">
              <thead className="bg-slate-50">
                <tr>{["Họ tên", "Công ty", "Chức danh", "Nhóm ngành", "Chủ đề", "Hình thức", "Nhóm trong tháng"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-vam-line">
                {shown.map((r) => (
                  <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer hover:bg-slate-50">
                    <td className={td}>
                      <button type="button" className="text-left font-medium text-vam-green hover:underline">{r.name}</button>
                      <div><ProfileTag profile={r.profile} /></div>
                    </td>
                    <td className={td}>{r.company || "-"}</td>
                    <td className={td}>{r.jobTitle || "-"}</td>
                    <td className={td}>{industriesText(r) || "-"}</td>
                    <td className={td}><div className="line-clamp-3 max-w-xs">{[r.expertise, r.topics].filter(Boolean).join(" · ") || "-"}</div></td>
                    <td className={td}>{r.format || "-"}</td>
                    <td className={cn(td, "whitespace-nowrap", isCrossMentorFull(r) && "font-semibold text-amber-800")}>{quotaText(r)}{isCrossMentorFull(r) ? " · Đã đủ" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length ? null : <p className="px-4 py-8 text-center text-sm text-slate-500">Không có đăng ký nào.</p>}
          </div>
        </>
      )}
    </Modal>
  );
}

export function MentorPicker({ rows, options, filter, onFilter, field, members, selectedId, originalId, canOverride, onPick }: {
  rows: CrossMentorRow[];
  options: CrossFilterOptions["mentor"];
  filter: CrossMentorFilter;
  onFilter: (next: CrossMentorFilter) => void;
  field: string;
  members: CrossMenteeRow[];
  selectedId: string | null;
  /** Mentor đang gán trong database: chọn lại chính người đó không phải là nhận thêm nhóm. */
  originalId: string | null;
  canOverride: boolean;
  onPick: (mentor: CrossMentorRow) => void;
}) {
  const shown = filterCrossMentors(rows, filter, field);
  // Lĩnh vực Admin tự thêm có thể chưa có trên form: vẫn phải hiện trong bộ lọc để bỏ chọn được.
  const industries = Array.from(new Set([...options.industries, ...filter.industries]));
  return (
    <div className="rounded-md border border-vam-line p-3">
      <MentorFilters value={filter} onChange={onFilter} options={{ ...options, industries }} count={shown.length} />
      <ul className="max-h-80 divide-y divide-vam-line overflow-y-auto">
        {shown.map((r) => {
          const full = isCrossMentorFull(r) && r.id !== originalId;
          const deleted = r.profile === "deleted";
          const conflicts = members.filter((m) => isPrimaryMentorOf(r.id, m)).map((m) => m.name);
          const selected = r.id === selectedId;
          const disabled = deleted || (full && !canOverride && !selected);
          return (
            <li key={r.id} className={cn("flex items-start gap-3 px-1 py-2 text-sm", (full || deleted) && !selected && "opacity-60", selected && "bg-vam-mint")}>
              <div className="min-w-0 flex-1">
                <span className="font-medium text-vam-ink">{r.name}</span> <span className="whitespace-nowrap font-medium">· {quotaText(r)}{full ? " · Đã đủ" : ""}</span> <ProfileTag profile={r.profile} />
                <span className="block text-slate-600">{[r.jobTitle, r.company, r.format].filter(Boolean).join(" · ")}</span>
                <span className="block text-slate-600">{industriesText(r)}</span>
                <span className="line-clamp-2 text-slate-500">{[r.expertise, r.topics].filter(Boolean).join(" · ")}</span>
                {conflicts.length ? <span className="block font-medium text-amber-800">⚠ Đang là Mentor chính của {conflicts.join(", ")}</span> : null}
              </div>
              <button type="button" aria-label={`Chọn Mentor ${r.name}`} aria-pressed={selected} disabled={disabled || selected} onClick={() => onPick(r)} className={smallButton}>
                {selected ? "Đang chọn" : "Chọn"}
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length ? null : <p className="py-4 text-center text-sm text-slate-500">Không có Mentor nào khớp bộ lọc. Thử bỏ lọc nhóm ngành hoặc tình trạng.</p>}
    </div>
  );
}

// ── Nguyên câu trả lời ──────────────────────────────────────────────────────

function AnswerView({ seasonId, kind, id, submittedAt, onBack, children }: {
  seasonId: string;
  kind: "mentee" | "mentor";
  id: string;
  submittedAt: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  const [answers, setAnswers] = useState<CrossAnswer[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    loadCrossAnswersAction(seasonId, kind, id)
      .then((result) => {
        if (!active) return;
        if (result.ok) setAnswers(result.data);
        else setError(result.message);
      })
      .catch(() => active && setError("Không tải được câu trả lời. Vui lòng thử lại."));
    return () => {
      active = false;
    };
  }, [seasonId, kind, id]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className={outlineButton}>← Danh sách</button>
        {children}
        <span className="text-sm text-slate-500">Gửi lúc {formatDateTime(submittedAt)}</span>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : answers === null ? <p className="text-sm text-slate-500">Đang tải…</p> : null}
      <dl className="space-y-3">
        {(answers ?? []).map((a, index) => (
          <div key={index} className="rounded-md border border-vam-line px-3 py-2">
            <dt className="text-xs font-medium text-slate-500">{a.label}</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-vam-ink">{a.value || "-"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
