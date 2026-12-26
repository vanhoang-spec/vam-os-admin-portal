"use client";

import { useState, useTransition } from "react";
import { saveCrossGroupAction } from "@/app/actions/cross-mentoring";
import type { CrossActionResult } from "@/lib/cross-mentoring-action-types";
import {
  CROSS_GROUP_MAX,
  crossFinalizeProblems,
  crossGroupActions,
  crossQuota,
  crossQuotaFullMessage,
  suggestCrossFields
} from "@/lib/cross-mentoring-core";
import {
  isCrossMentorFull,
  isPrimaryMentorOf,
  type CrossBoard,
  type CrossGroupRow,
  type CrossMenteeFilter,
  type CrossMenteeRow,
  type CrossMentorFilter
} from "@/lib/cross-mentoring-view-core";
import { MenteePicker, MentorPicker } from "./registrations";
import { Modal, Notice, ProfileTag, inputClass, outlineButton, primaryButton, smallButton } from "./parts";

const heading = "text-sm font-semibold uppercase text-slate-500";
const area = "mt-1 w-full rounded-md border border-vam-line px-3 py-2 text-sm outline-none focus:border-vam-green focus:ring-2 focus:ring-vam-mint";

/** Tạo nhóm (group = null) hoặc sửa nhóm. Không có gì được ghi cho tới khi bấm nút ở cuối cửa sổ. */
export function GroupDialog({ seasonId, board, group: opened, canOverride, menteeFilter, onMenteeFilter, mentorFilter, onMentorFilter, onDone, onClose }: {
  seasonId: string;
  board: CrossBoard;
  group: CrossGroupRow | null;
  canOverride: boolean;
  menteeFilter: CrossMenteeFilter;
  onMenteeFilter: (next: CrossMenteeFilter) => void;
  mentorFilter: CrossMentorFilter;
  onMentorFilter: (next: CrossMentorFilter) => void;
  /** `membersChanged`: để màn hình hỏi gửi mail cho người mới và báo lại Mentor. */
  onDone: (result: CrossActionResult, membersChanged: boolean) => void;
  onClose: () => void;
}) {
  // Bản lúc mở cửa sổ. Màn hình tự làm mới phía sau; so với bản mới sẽ tính sai "đã thêm / đã bỏ ai".
  const [group] = useState(opened);
  const [memberIds, setMemberIds] = useState<string[]>(group?.memberIds ?? []);
  const [field, setFieldValue] = useState(group?.field ?? "");
  const [mentorId, setMentorId] = useState<string | null>(group?.mentorId ?? null);
  const [confirmedOver, setConfirmedOver] = useState(false);
  const [overReason, setOverReason] = useState("");
  const [removeReason, setRemoveReason] = useState("");
  const [picking, setPicking] = useState(!group);
  const [error, setError] = useState("");
  /** Câu hỏi vượt hạn mức đang chờ Admin trả lời. Giữ TÊN việc chứ không giữ hàm: hàm cũ sẽ lưu bản trước khi sửa tiếp. */
  const [ask, setAsk] = useState<{ message: string; then: { pick: string } | { finalize: boolean } } | null>(null);
  const [pending, startTransition] = useTransition();

  const draft = !group || group.status === "draft";
  const actions = group ? crossGroupActions(group.status, group.mailStarted) : crossGroupActions("draft");
  const canField = actions.includes("edit_field");
  const canMentor = actions.includes("edit_mentor");

  const byId = new Map(board.mentees.map((m) => [m.id, m]));
  const members = memberIds.map((id) => byId.get(id)).filter((m): m is CrossMenteeRow => Boolean(m));
  const mentor = board.mentors.find((m) => m.id === mentorId) ?? null;
  const before = group?.memberIds ?? [];
  const added = memberIds.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !memberIds.includes(id));
  const over = memberIds.length > CROSS_GROUP_MAX;
  const needOverReason = over && added.length > 0;
  const dirty = added.length > 0 || removed.length > 0 || field !== (group?.field ?? "") || mentorId !== (group?.mentorId ?? null) || overReason.trim() !== "" || removeReason.trim() !== "";
  const conflicts = members.filter((m) => isPrimaryMentorOf(mentorId, m)).map((m) => m.name);
  const suggestions = suggestCrossFields(members).filter((f) => f !== field && board.fields.includes(f));
  const fieldOptions = field && !board.fields.includes(field) ? [field, ...board.fields] : board.fields;

  const setField = (next: string) => {
    setFieldValue(next);
    onMentorFilter({ ...mentorFilter, industries: next ? [next] : [] });
  };
  const toggle = (id: string, checked: boolean) => setMemberIds((now) => (checked ? [...now.filter((x) => x !== id), id] : now.filter((x) => x !== id)));

  const save = (finalize: boolean, confirmOverQuota = confirmedOver) => {
    setError("");
    setAsk(null);
    if (needOverReason && !overReason.trim()) return setError(`Nhóm sẽ có ${memberIds.length} mentee, quá mức ${CROSS_GROUP_MAX}. Vui lòng ghi lý do.`);
    if (!draft && removed.length && !removeReason.trim()) return setError("Vui lòng ghi lý do bỏ mentee khỏi nhóm đã chốt.");
    if (finalize) {
      const problems = crossFinalizeProblems({ memberCount: memberIds.length, hasMentor: mentorId !== null, field, overLimitReason: overReason.trim() || group?.overLimitReason });
      if (problems.length) return setError(`Chưa chốt được nhóm: ${problems.join("; ")}.`);
    }
    startTransition(async () => {
      let result: CrossActionResult;
      try {
        result = await saveCrossGroupAction({
          seasonId,
          groupId: group?.id ?? null,
          add: added,
          remove: removed,
          removeReason,
          overLimitReason: over ? overReason : "",
          ...(field !== (group?.field ?? "") ? { field } : {}),
          ...(mentorId !== (group?.mentorId ?? null) ? { mentorId } : {}),
          confirmOverQuota,
          finalize
        });
      } catch {
        return setError("Không gửi được yêu cầu. Kiểm tra mạng, tải lại trang xem nhóm đã được lưu chưa rồi thử lại.");
      }
      if (result.ok) onDone(result, added.length > 0 || removed.length > 0);
      else if (result.needsQuotaConfirm) setAsk({ message: result.message, then: { finalize } });
      else setError(result.message);
    });
  };

  const choose = (id: string | null, overQuota: boolean) => {
    setMentorId(id);
    setConfirmedOver(overQuota);
    setAsk(null);
  };
  const agree = () => {
    if (!ask) return;
    if ("pick" in ask.then) choose(ask.then.pick, true);
    else save(ask.then.finalize, true);
  };

  const requestClose = () => {
    if (!pending && (!dirty || window.confirm("Bỏ các thay đổi chưa lưu?"))) onClose();
  };

  return (
    <Modal
      title={!group ? "Tạo nhóm Cross Mentoring" : canMentor ? `Sửa nhóm ${group.code}` : `Sửa thành viên nhóm ${group.code}`}
      onClose={requestClose}
      alert={error || ask ? (
        <>
          {error ? <Notice tone="error">{error}</Notice> : null}
          {ask ? (
            <div role="alertdialog" aria-label="Xác nhận vượt giới hạn" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">{ask.message}</p>
              <p className="mt-1">Chỉ đồng ý khi BTC đã hỏi và Mentor nhận thêm nhóm. Lần vượt này được ghi vào lịch sử.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={agree} disabled={pending} className={primaryButton}>Đồng ý</button>
                <button type="button" onClick={() => setAsk(null)} disabled={pending} className={outlineButton}>Không</button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      footer={
        <>
          <button type="button" onClick={requestClose} disabled={pending} className={outlineButton}>Đóng</button>
          <button type="button" onClick={() => save(false)} disabled={pending || (group !== null && !dirty)} className={draft ? outlineButton : primaryButton}>
            {pending ? "Đang lưu…" : draft ? "Lưu nháp" : "Lưu thay đổi"}
          </button>
          {draft ? <button type="button" onClick={() => save(true)} disabled={pending} className={primaryButton}>Chốt nhóm</button> : null}
        </>
      }
    >
      <div className="space-y-6">
        <section aria-label="Thành viên">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className={heading}>Thành viên <span className={over ? "text-amber-700" : "text-vam-ink"}>{memberIds.length}/{CROSS_GROUP_MAX}</span></h3>
            <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking} className={outlineButton}>{picking ? "Ẩn danh sách" : "Thêm mentee"}</button>
          </div>
          {members.length ? (
            <ul className="mb-3 divide-y divide-vam-line rounded-md border border-vam-line">
              {members.map((m) => (
                <li key={m.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-vam-ink">{m.name}</span> <ProfileTag profile={m.profile} />
                    <span className="block text-slate-600">{m.industry || "Chưa chọn ngành"}</span>
                    <span className="line-clamp-2 text-slate-500">{m.problem}</span>
                  </div>
                  <button type="button" aria-label={`Bỏ ${m.name}`} onClick={() => toggle(m.id, false)} className={smallButton}>Bỏ</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-sm text-slate-500">Chưa có mentee nào.</p>
          )}
          {!draft && removed.length ? (
            <label className="mb-3 block text-sm font-medium">
              Lý do bỏ mentee (bắt buộc)
              <textarea rows={2} maxLength={1000} value={removeReason} onChange={(e) => setRemoveReason(e.target.value)} className={area} />
            </label>
          ) : null}
          {over ? (
            <label className="mb-3 block text-sm font-medium">
              Lý do nhóm quá {CROSS_GROUP_MAX} mentee {needOverReason ? "(bắt buộc)" : "(đã ghi, chỉ nhập khi muốn thay)"}
              {group?.overLimitReason ? <span className="block font-normal text-slate-500">Lý do đang lưu: {group.overLimitReason}</span> : null}
              <textarea rows={2} maxLength={1000} value={overReason} onChange={(e) => setOverReason(e.target.value)} className={area} />
            </label>
          ) : null}
          {picking ? (
            <MenteePicker rows={board.mentees} options={board.options.mentee} filter={menteeFilter} onFilter={onMenteeFilter} members={members} groupId={group?.id ?? null} onToggle={toggle} />
          ) : null}
        </section>

        <section aria-label="Lĩnh vực">
          <h3 className={`mb-2 ${heading}`}>Lĩnh vực</h3>
          {canField ? (
            <>
              <select aria-label="Lĩnh vực của nhóm" value={field} onChange={(e) => setField(e.target.value)} className={inputClass}>
                <option value="">Chưa chọn</option>
                {fieldOptions.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              {suggestions.length ? (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  Gợi ý theo ngành thành viên chọn:
                  {suggestions.map((f) => <button key={f} type="button" onClick={() => setField(f)} className={smallButton}>{f}</button>)}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm">{field}</p>
          )}
        </section>

        <section aria-label="Mentor">
          <h3 className={`mb-2 ${heading}`}>Mentor</h3>
          {mentor ? (
            <div className="mb-3 flex items-start gap-3 rounded-md border border-vam-green bg-vam-mint px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{mentor.name}</span> · {mentor.used}/{mentor.max} nhóm trong tháng
                <span className="block text-slate-600">{[mentor.jobTitle, mentor.company].filter(Boolean).join(" · ")}</span>
              </div>
              {canMentor && draft ? <button type="button" onClick={() => choose(null, false)} className={smallButton}>Bỏ chọn</button> : null}
            </div>
          ) : (
            <p className="mb-3 text-sm text-slate-500">Chưa chọn Mentor.</p>
          )}
          {conflicts.length ? <div className="mb-3"><Notice tone="warn">Mentor này đang là Mentor chính của {conflicts.join(", ")}. Vẫn chọn được nếu BTC thấy phù hợp.</Notice></div> : null}
          {canMentor ? (
            <MentorPicker
              rows={board.mentors}
              options={board.options.mentor}
              filter={mentorFilter}
              onFilter={onMentorFilter}
              field={field}
              members={members}
              selectedId={mentorId}
              originalId={group?.mentorId ?? null}
              canOverride={canOverride}
              onPick={(m) => {
                if (isCrossMentorFull(m) && m.id !== group?.mentorId) {
                  setAsk({ message: `${m.name}: ${crossQuotaFullMessage(crossQuota(m.used, m.max))} Vẫn gán?`, then: { pick: m.id } });
                } else choose(m.id, false);
              }}
            />
          ) : (
            <p className="text-sm text-slate-500">Nhóm đã gửi mail nên không đổi được Mentor và lĩnh vực. Cần đổi thì hủy nhóm, đưa đăng ký về Chờ gom rồi tạo nhóm mới.</p>
          )}
        </section>
      </div>
    </Modal>
  );
}
