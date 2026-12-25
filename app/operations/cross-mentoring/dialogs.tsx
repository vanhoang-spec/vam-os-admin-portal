"use client";

import { useEffect, useState, useTransition } from "react";
import { cancelCrossGroupAction, loadCrossHistoryAction, saveCrossFieldsAction } from "@/app/actions/cross-mentoring";
import { DetailGrid } from "@/components/ui";
import type { CrossActionResult } from "@/lib/cross-mentoring-action-types";
import { CROSS_GROUP_STATUS_LABELS } from "@/lib/cross-mentoring-core";
import { isPrimaryMentorOf, type CrossBoard, type CrossGroupRow, type CrossLogEntry } from "@/lib/cross-mentoring-view-core";
import { formatDateTime } from "@/lib/utils";
import { Modal, Notice, ProfileTag, dangerButton, inputClass, outlineButton, primaryButton, smallButton } from "./parts";

const NETWORK_ERROR = "Không gửi được yêu cầu. Vui lòng thử lại.";
const heading = "mb-2 text-sm font-semibold uppercase text-slate-500";

export function GroupDetail({ seasonId, board, group, actions, onClose }: {
  seasonId: string;
  board: CrossBoard;
  group: CrossGroupRow;
  actions: React.ReactNode;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<CrossLogEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    loadCrossHistoryAction(seasonId, group.id)
      .then((result) => {
        if (!active) return;
        if (result.ok) setHistory(result.data);
        else setError(result.message);
      })
      .catch(() => active && setError("Không tải được lịch sử. Vui lòng thử lại."));
    return () => {
      active = false;
    };
  }, [seasonId, group.id]);

  const mentor = board.mentors.find((m) => m.id === group.mentorId);
  const members = group.memberIds.map((id) => board.mentees.find((m) => m.id === id)).filter((m) => m !== undefined);
  const rows: Array<[string, unknown]> = [
    ["Trạng thái", CROSS_GROUP_STATUS_LABELS[group.status]],
    ["Lĩnh vực", group.field],
    ["Người tạo", group.createdByName],
    ["Ngày tạo", formatDateTime(group.createdAt)]
  ];
  if (group.finalizedAt) rows.push(["Chốt lúc", formatDateTime(group.finalizedAt)]);
  if (group.sentAt) rows.push(["Gửi mail lúc", formatDateTime(group.sentAt)]);
  if (group.overLimitReason) rows.push(["Lý do quá 4 mentee", group.overLimitReason]);
  if (group.cancelledAt) rows.push(["Hủy lúc", formatDateTime(group.cancelledAt)], ["Lý do hủy", group.cancelReason]);

  return (
    <Modal title={`Nhóm ${group.code}`} onClose={onClose} footer={actions}>
      <div className="space-y-6">
        <DetailGrid rows={rows} />
        <section aria-label="Mentor">
          <h3 className={heading}>Mentor</h3>
          {mentor ? (
            <div className="text-sm">
              <span className="font-medium">{mentor.name}</span> <ProfileTag profile={mentor.profile} />
              <div className="text-slate-600">{[mentor.jobTitle, mentor.company].filter(Boolean).join(" · ")}</div>
              <div className="break-words text-slate-600">{[mentor.email, mentor.phone].filter(Boolean).join(" · ")}</div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Chưa chọn Mentor.</p>
          )}
        </section>
        <section aria-label="Mentee">
          <h3 className={heading}>Mentee ({members.length})</h3>
          {members.length ? (
            <ul className="divide-y divide-vam-line rounded-md border border-vam-line">
              {members.map((m) => (
                <li key={m.id} className="px-3 py-2 text-sm">
                  <span className="font-medium">{m.name}</span>{m.code ? ` · ${m.code}` : ""} <ProfileTag profile={m.profile} />
                  <div className="break-words text-slate-600">{[m.email, m.phone].filter(Boolean).join(" · ")}</div>
                  <div className="text-slate-600">{[m.industry, m.topics.join(", "), m.format].filter(Boolean).join(" · ")}</div>
                  <div className="whitespace-pre-wrap text-slate-500">{m.problem}</div>
                  {isPrimaryMentorOf(group.mentorId, m) ? <div className="font-medium text-amber-800">⚠ Mentor của nhóm đang là Mentor chính của bạn này</div> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Chưa có mentee nào.</p>
          )}
        </section>
        <section aria-label="Lịch sử">
          <h3 className={heading}>Lịch sử</h3>
          {error ? <Notice tone="error">{error}</Notice> : history === null ? <p className="text-sm text-slate-500">Đang tải…</p> : null}
          <ol className="space-y-3 border-l-2 border-vam-line pl-4">
            {(history ?? []).map((entry) => (
              <li key={entry.id} className="text-sm">
                <span className="font-medium">{entry.title}</span>
                <span className="text-slate-500"> · {entry.actor} · {formatDateTime(entry.at)}</span>
                {entry.details.map((line) => <div key={line} className="text-slate-600">{line}</div>)}
                {entry.note ? <div className="text-slate-600">Ghi chú: {entry.note}</div> : null}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Modal>
  );
}

export function CancelDialog({ seasonId, group, onDone, onClose }: {
  seasonId: string;
  group: CrossGroupRow;
  onDone: (result: CrossActionResult) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  // Không chọn sẵn: chọn nhầm "giữ lại" thì mentee không bao giờ được gom lại mà không ai hay.
  const [release, setRelease] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const submit = () => {
    if (!reason.trim()) return setError("Vui lòng nhập lý do hủy nhóm.");
    if (release === null) return setError("Vui lòng chọn có đưa các đăng ký về Chờ gom hay không.");
    startTransition(async () => {
      try {
        const result = await cancelCrossGroupAction(seasonId, group.id, reason, release);
        if (result.ok) onDone(result);
        else setError(result.message);
      } catch {
        setError(NETWORK_ERROR);
      }
    });
  };
  return (
    <Modal
      size="sm"
      title={`Hủy nhóm ${group.code}`}
      onClose={() => !pending && onClose()}
      alert={error ? <Notice tone="error">{error}</Notice> : null}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={pending} className={outlineButton}>Không hủy</button>
          <button type="button" onClick={submit} disabled={pending} className={dangerButton}>{pending ? "Đang hủy…" : "Hủy nhóm"}</button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p>Chỉ hủy khi Mentor và Mentee đã thống nhất không gặp, hoặc cần đổi Mentor. Mã nhóm không cấp lại, hệ thống không gửi mail báo hủy. Mentor được trả lại chỗ của tháng đã tính.</p>
        <label className="block font-medium">
          Lý do hủy (bắt buộc)
          <textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-md border border-vam-line px-3 py-2 font-normal" />
        </label>
        <fieldset className="space-y-1">
          <legend className="font-medium">Đưa {group.memberIds.length} đăng ký của Mentee về Chờ gom?</legend>
          <label className="flex items-center gap-2"><input type="radio" name="release" checked={release === true} onChange={() => setRelease(true)} /> Có, để gom vào nhóm khác</label>
          <label className="flex items-center gap-2"><input type="radio" name="release" checked={release === false} onChange={() => setRelease(false)} /> Không, coi như đã xong</label>
        </fieldset>
      </div>
    </Modal>
  );
}

export function FieldListDialog({ seasonId, fields, onDone, onClose }: {
  seasonId: string;
  fields: string[];
  onDone: (result: CrossActionResult) => void;
  onClose: () => void;
}) {
  // Danh sách lúc mở: database so với nó để biết có ai vừa sửa trước không.
  const [expected] = useState(fields);
  const [items, setItems] = useState(() => fields.map((name, id) => ({ id, name })));
  const [nextId, setNextId] = useState(fields.length);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const submit = () => {
    setError("");
    startTransition(async () => {
      try {
        const result = await saveCrossFieldsAction(seasonId, items.map((i) => i.name), expected);
        if (result.ok) onDone(result);
        else setError(result.message);
      } catch {
        setError(NETWORK_ERROR);
      }
    });
  };
  return (
    <Modal
      size="sm"
      title="Danh mục lĩnh vực"
      onClose={() => !pending && onClose()}
      alert={error ? <Notice tone="error">{error}</Notice> : null}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={pending} className={outlineButton}>Đóng</button>
          <button type="button" onClick={submit} disabled={pending} className={primaryButton}>{pending ? "Đang lưu…" : "Lưu danh mục"}</button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">Áp dụng cho mùa đang chọn. Sửa hoặc xóa một lĩnh vực không đổi các nhóm đã chọn tên đó. Danh sách ngành trên hai form sửa riêng trong Form tùy chỉnh.</p>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li key={item.id} className="flex gap-2">
            <input aria-label={`Lĩnh vực ${index + 1}`} maxLength={200} value={item.name} onChange={(e) => setItems((now) => now.map((i) => (i.id === item.id ? { ...i, name: e.target.value } : i)))} className={inputClass} />
            <button type="button" aria-label={`Xóa lĩnh vực ${item.name || index + 1}`} onClick={() => setItems((now) => now.filter((i) => i.id !== item.id))} className={smallButton}>Xóa</button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => { setItems((now) => [...now, { id: nextId, name: "" }]); setNextId((n) => n + 1); }} className={`${outlineButton} mt-3`}>Thêm lĩnh vực</button>
    </Modal>
  );
}
