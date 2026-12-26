"use client";

import { useEffect, useState, useTransition } from "react";
import { loadCrossMailDraftAction, saveCrossMailTemplateAction, sendCrossGroupMailsAction } from "@/app/actions/cross-mentoring";
import type { CrossActionResult, CrossMailDraft, CrossMailSendResult } from "@/lib/cross-mentoring-action-types";
import {
  CROSS_MAIL_DEFAULTS,
  CROSS_MAIL_ROLES,
  CROSS_MAIL_ROLE_LABELS,
  CROSS_MAIL_SLOTS,
  crossMailKey,
  crossMailTodo,
  defaultCrossMailPicks,
  renderCrossMail,
  validateCrossMailText,
  type CrossMailRole,
  type CrossMailText,
  type CrossMailTexts
} from "@/lib/cross-mail-core";
import { MAX_BODY_LENGTH, MAX_SUBJECT_LENGTH } from "@/lib/email-templates-core";
import { formatDateTime } from "@/lib/utils";
import { Modal, Notice, inputClass, outlineButton, primaryButton, smallButton } from "./parts";

const NETWORK_ERROR = "Không gửi được yêu cầu. Vui lòng thử lại.";
const heading = "mb-2 text-sm font-semibold uppercase text-slate-500";

function useDraft(seasonId: string, groupIds: string[]) {
  const [draft, setDraft] = useState<CrossMailDraft | null>(null);
  const [error, setError] = useState("");
  // Danh sách lúc mở. Màn hình phía sau tự làm mới; đọc lại theo nó sẽ xoá nội dung đang sửa.
  const [ids] = useState(groupIds);
  useEffect(() => {
    let active = true;
    loadCrossMailDraftAction(seasonId, ids)
      .then((result) => {
        if (!active) return;
        if (result.ok) setDraft(result.data);
        else setError(result.message);
      })
      .catch(() => active && setError(NETWORK_ERROR));
    return () => {
      active = false;
    };
  }, [seasonId, ids]);
  return { draft, setDraft, error };
}

function TextEditor({ role, value, onChange }: { role: CrossMailRole; value: CrossMailText; onChange: (next: CrossMailText) => void }) {
  const label = CROSS_MAIL_ROLE_LABELS[role];
  return (
    <div className="space-y-3 text-sm">
      <label className="block font-medium">
        Tiêu đề mail {label}
        <input maxLength={MAX_SUBJECT_LENGTH} value={value.subject} onChange={(e) => onChange({ ...value, subject: e.target.value })} className={`${inputClass} mt-1 font-normal`} />
      </label>
      <label className="block font-medium">
        Nội dung mail {label}
        <textarea rows={16} maxLength={MAX_BODY_LENGTH} value={value.body} onChange={(e) => onChange({ ...value, body: e.target.value })} className="mt-1 w-full rounded-md border border-vam-line px-3 py-2 font-normal" />
      </label>
      <details>
        <summary className="cursor-pointer text-vam-green">Các ô tự điền và cách in đậm</summary>
        <ul className="mt-2 space-y-1 text-slate-600">
          {Object.entries(CROSS_MAIL_SLOTS[role]).map(([key, hint]) => <li key={key}><code>{`{{${key}}}`}</code>: {hint}</li>)}
          <li>Đặt chữ giữa hai cặp dấu sao để in đậm, ví dụ <code>**Mã nhóm**</code>.</li>
        </ul>
      </details>
    </div>
  );
}

function RoleTabs({ role, onRole }: { role: CrossMailRole; onRole: (role: CrossMailRole) => void }) {
  return (
    <div className="flex gap-2" role="group" aria-label="Loại mail">
      {CROSS_MAIL_ROLES.map((r) => (
        <button key={r} type="button" aria-pressed={role === r} onClick={() => onRole(r)} className={role === r ? primaryButton : outlineButton}>Mail {CROSS_MAIL_ROLE_LABELS[r]}</button>
      ))}
    </div>
  );
}

// ── Gửi mail ────────────────────────────────────────────────────────────────

/** Xem trước, sửa cho riêng lần gửi này, chọn người nhận, xác nhận rồi gửi lần lượt từng nhóm. */
export function MailDialog({ seasonId, groupIds, renotifyMentor, onSent, onClose }: {
  seasonId: string;
  groupIds: string[];
  renotifyMentor: boolean;
  onSent: () => void;
  onClose: () => void;
}) {
  const { draft, error: loadError } = useDraft(seasonId, groupIds);
  const [edited, setEdited] = useState<Partial<CrossMailTexts>>({});
  const [picks, setPicks] = useState<string[] | null>(null);
  const [previewKey, setPreviewKey] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<CrossMailSendResult[] | null>(null);

  const groups = draft?.groups ?? [];
  const chosen = picks ?? defaultCrossMailPicks(groups, renotifyMentor);
  const all = groups.flatMap((group) => group.recipients.map((recipient) => ({ key: crossMailKey(group.id, recipient), group, recipient })));
  const shown = all.find((r) => r.key === previewKey) ?? all.find((r) => chosen.includes(r.key)) ?? all[0];
  const texts: CrossMailTexts | null = draft && { ...draft.texts, ...edited };
  const preview = shown && texts ? renderCrossMail({ text: texts[shown.recipient.role], group: shown.group, recipient: shown.recipient }) : null;
  const sending = progress !== "";
  const resending = all.filter((r) => chosen.includes(r.key) && r.recipient.lastSentId).length;
  const doubtful = all.filter((r) => chosen.includes(r.key) && r.recipient.uncertain).length;

  const problem = (): string | null => {
    if (!texts || !chosen.length) return "Chưa chọn người nhận nào.";
    for (const role of CROSS_MAIL_ROLES) {
      if (!all.some((r) => chosen.includes(r.key) && r.recipient.role === role)) continue;
      const valid = validateCrossMailText(role, texts[role]);
      if (!valid.ok) return valid.message;
      const todo = crossMailTodo(valid.text);
      if (todo) return `Mail ${CROSS_MAIL_ROLE_LABELS[role]}: ${todo}`;
    }
    return null;
  };
  const ask = () => {
    const found = problem();
    setError(found ?? "");
    setConfirming(!found);
  };

  const send = async () => {
    if (!texts) return;
    setConfirming(false);
    const queue = groups.filter((g) => g.recipients.some((r) => chosen.includes(crossMailKey(g.id, r))));
    const done: CrossMailSendResult[] = [];
    for (const [index, group] of Array.from(queue.entries())) {
      setProgress(`Đang gửi nhóm ${group.code} (${index + 1}/${queue.length}). Đừng đóng trang.`);
      let result: CrossMailSendResult;
      try {
        result = await sendCrossGroupMailsAction({
          seasonId,
          groupId: group.id,
          version: group.version,
          texts,
          recipients: group.recipients
            .filter((r) => chosen.includes(crossMailKey(group.id, r)))
            .map((r) => ({ role: r.role, registrationId: r.registrationId, expectedSent: r.guardId }))
        });
      } catch {
        result = { ok: false, message: `${group.code}: mất kết nối giữa chừng, không rõ mail đã đi chưa. Mở lại “Gửi mail” của nhóm để xem ai đã nhận.`, sent: 0, failed: [], stop: true };
      }
      done.push(result);
      if (result.stop) {
        const left = queue.length - index - 1;
        if (left) done.push({ ok: false, message: `Đã dừng, còn ${left} nhóm chưa gửi.`, sent: 0, failed: [], stop: true });
        break;
      }
    }
    setProgress("");
    setResults(done);
    onSent();
  };

  const requestClose = () => {
    if (sending) return;
    if (!results && Object.keys(edited).length && !window.confirm("Bỏ nội dung mail vừa sửa?")) return;
    onClose();
  };

  if (results) {
    return (
      <Modal size="sm" title="Kết quả gửi mail" onClose={onClose} footer={<button type="button" onClick={onClose} className={primaryButton}>Xong</button>}>
        <ul className="space-y-3">
          {results.map((r) => (
            <li key={r.message}>
              <Notice tone={r.ok ? "ok" : "error"}>
                {r.message}
                {r.failed.map((f) => <span key={`${f.role}${f.name}`} className="block">{f.uncertain ? "Không rõ kết quả" : "Lỗi"}: {CROSS_MAIL_ROLE_LABELS[f.role]} {f.name}. {f.reason}</span>)}
              </Notice>
            </li>
          ))}
        </ul>
        {results.some((r) => !r.ok) ? <p className="mt-3 text-sm text-slate-600">Bấm “Gửi mail” hoặc “Gửi lại mail” của nhóm để gửi riêng cho người chưa nhận được.</p> : null}
        {results.some((r) => r.failed.some((f) => f.uncertain)) ? <p className="mt-3 text-sm text-amber-800">Người “Không rõ kết quả” có thể đã nhận mail. Hỏi lại họ trước khi gửi thêm.</p> : null}
      </Modal>
    );
  }

  return (
    <Modal
      title={groups.length === 1 ? `Gửi mail nhóm ${groups[0].code}` : `Gửi mail ${groupIds.length} nhóm`}
      onClose={requestClose}
      alert={
        error || confirming || sending ? (
          <>
            {error ? <Notice tone="error">{error}</Notice> : null}
            {sending ? <Notice tone="warn">{progress}</Notice> : null}
            {confirming ? (
              <div role="alertdialog" aria-label="Xác nhận gửi mail" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Gửi {chosen.length} mail thật tới Mentor và Mentee? Mail đã gửi không thu hồi được.</p>
                {resending ? <p className="mt-1">Trong đó {resending} người đã nhận mail trước đây và sẽ nhận thêm một mail nữa.</p> : null}
                {doubtful ? <p className="mt-1">Có {doubtful} người mà lần gửi trước không rõ kết quả, có thể sẽ nhận hai mail giống nhau. Chỉ gửi khi đã hỏi và họ chưa nhận được.</p> : null}
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={send} className={primaryButton}>Xác nhận gửi</button>
                  <button type="button" onClick={() => setConfirming(false)} className={outlineButton}>Xem lại</button>
                </div>
              </div>
            ) : null}
          </>
        ) : null
      }
      footer={
        <>
          <button type="button" onClick={requestClose} disabled={sending} className={outlineButton}>Đóng</button>
          <button type="button" onClick={ask} disabled={!draft || sending || confirming || !chosen.length} className={primaryButton}>Gửi {chosen.length} mail</button>
        </>
      }
    >
      {loadError ? <Notice tone="error">{loadError}</Notice> : !draft ? <p className="text-sm text-slate-500">Đang tải bản xem trước…</p> : null}
      {draft && shown && texts && preview ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-label="Người nhận">
            <h3 className={heading}>Người nhận ({chosen.length}/{all.length})</h3>
            {draft.room !== null && draft.room < chosen.length ? <div className="mb-2"><Notice tone="warn">Hạn mức gửi mail trong 24 giờ chỉ còn {draft.room} thư.</Notice></div> : null}
            {groups.map((group) => (
              <fieldset key={group.id} disabled={sending || confirming} className="mb-3 rounded-md border border-vam-line">
                <legend className="ml-2 px-1 text-sm font-medium">{group.code} · {group.field}</legend>
                <ul className="divide-y divide-vam-line">
                  {group.recipients.map((r) => {
                    const key = crossMailKey(group.id, r);
                    return (
                      <li key={key} className={`flex items-start gap-2 px-3 py-2 text-sm ${key === shown.key ? "bg-vam-mint" : ""}`}>
                        <input
                          type="checkbox"
                          className="mt-1"
                          aria-label={`Gửi cho ${CROSS_MAIL_ROLE_LABELS[r.role]} ${r.name}`}
                          checked={chosen.includes(key)}
                          disabled={r.sending}
                          onChange={(e) => setPicks(e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key))}
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{r.name}</span> · {CROSS_MAIL_ROLE_LABELS[r.role]}
                          <span className="block break-words text-slate-600">{r.email}</span>
                          {r.sending ? <span className="block text-amber-800">Đang gửi ở một lượt khác</span> : null}
                          {r.lastSentAt ? <span className="block text-slate-500">Đã gửi {formatDateTime(r.lastSentAt)}</span> : null}
                          {r.uncertain ? <span className="block text-amber-800">Lần gửi trước không rõ kết quả, mail có thể đã tới. Hỏi người nhận trước khi tick gửi lại.</span> : null}
                          {r.lastError ? <span className="block text-red-700">Lần trước lỗi: {r.lastError}</span> : null}
                        </div>
                        <button type="button" aria-label={`Xem mail của ${r.name}`} onClick={() => setPreviewKey(key)} className={smallButton}>Xem</button>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            ))}
          </section>
          <section aria-label="Bản xem trước" className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold uppercase text-slate-500">Mail gửi {CROSS_MAIL_ROLE_LABELS[shown.recipient.role]} {shown.recipient.name}</h3>
              <button type="button" disabled={sending || confirming} aria-expanded={editing} onClick={() => setEditing((v) => !v)} className={smallButton}>{editing ? "Ẩn phần sửa" : "Sửa nội dung"}</button>
            </div>
            {editing ? (
              <fieldset disabled={sending || confirming} className="mb-4 rounded-md border border-vam-line p-3">
                <p className="mb-2 text-sm text-slate-600">Áp dụng cho mọi mail {CROSS_MAIL_ROLE_LABELS[shown.recipient.role]} của lần gửi này, không đổi mẫu đã lưu. Bản xem trước bên dưới đổi theo ngay.</p>
                <TextEditor role={shown.recipient.role} value={texts[shown.recipient.role]} onChange={(next) => setEdited((now) => ({ ...now, [shown.recipient.role]: next }))} />
              </fieldset>
            ) : null}
            <p className="mb-2 text-sm"><span className="text-slate-500">Tiêu đề:</span> <span className="font-medium">{preview.subject}</span></p>
            <iframe title="Nội dung mail" sandbox="" srcDoc={preview.html} className="h-[55vh] w-full rounded-md border border-vam-line bg-white" />
            <p className="mt-2 text-xs text-slate-500">Link “Xem hồ sơ” được tạo riêng cho từng người lúc gửi, nên chưa bấm được ở bản xem trước.</p>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}

// ── Mẫu mail (Admin) ────────────────────────────────────────────────────────

export function MailTemplateDialog({ seasonId, onDone, onClose }: { seasonId: string; onDone: (result: CrossActionResult) => void; onClose: () => void }) {
  const { draft, setDraft, error: loadError } = useDraft(seasonId, []);
  const [role, setRole] = useState<CrossMailRole>("mentee");
  const [edited, setEdited] = useState<Partial<CrossMailTexts>>({});
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const texts: CrossMailTexts | null = draft && { ...draft.texts, ...edited };
  const change = (next: CrossMailText) => setEdited((now) => ({ ...now, [role]: next }));

  const submit = () => {
    if (!draft || !texts) return;
    const changed = CROSS_MAIL_ROLES.filter((r) => edited[r]);
    for (const r of changed) {
      const valid = validateCrossMailText(r, texts[r]);
      if (!valid.ok) {
        setRole(r);
        return setError(valid.message);
      }
    }
    setError("");
    startTransition(async () => {
      const saved: string[] = [];
      try {
        for (const r of changed) {
          const result = await saveCrossMailTemplateAction(seasonId, r, texts[r], draft.versions[r]);
          if (!result.ok) return setError([...saved, result.message].join(" "));
          saved.push(result.message);
          // Mẫu kia có thể lỗi ngay sau đó: mẫu này đã lưu thì không lưu lại lần nữa với phiên bản cũ.
          setDraft((now) => now && { ...now, texts: { ...now.texts, [r]: texts[r] }, versions: { ...now.versions, [r]: now.versions[r] + 1 } });
          setEdited(({ [r]: _saved, ...rest }) => rest);
        }
        onDone({ ok: true, message: saved.join(" ") });
      } catch {
        setError(NETWORK_ERROR);
      }
    });
  };
  const requestClose = () => {
    if (!pending && (!Object.keys(edited).length || window.confirm("Bỏ các thay đổi chưa lưu?"))) onClose();
  };

  return (
    <Modal
      title="Mẫu mail Cross Mentoring"
      onClose={requestClose}
      alert={error ? <Notice tone="error">{error}</Notice> : null}
      footer={
        <>
          <button type="button" onClick={requestClose} disabled={pending} className={outlineButton}>Đóng</button>
          <button type="button" onClick={submit} disabled={pending || !Object.keys(edited).length} className={primaryButton}>{pending ? "Đang lưu…" : "Lưu mẫu"}</button>
        </>
      }
    >
      {loadError ? <Notice tone="error">{loadError}</Notice> : !texts ? <p className="text-sm text-slate-500">Đang tải mẫu…</p> : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Hai mẫu dùng chung cho mọi mùa, tên mùa tự điền theo nhóm.</p>
          <RoleTabs role={role} onRole={setRole} />
          {crossMailTodo(texts[role]) ? <Notice tone="warn">Mẫu này còn chỗ “[BTC điền …]”. Điền xong mới gửi mail được.</Notice> : null}
          <TextEditor key={role} role={role} value={texts[role]} onChange={change} />
          <button type="button" onClick={() => change(CROSS_MAIL_DEFAULTS[role])} className={smallButton}>Lấy lại mẫu mặc định</button>
        </div>
      )}
    </Modal>
  );
}
