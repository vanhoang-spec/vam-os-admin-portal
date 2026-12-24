"use client";

import type { CustomFormField } from "@/lib/custom-form-core";
import {
  CROSS_FORM_ROLES,
  CROSS_FORM_ROLE_LABELS,
  CROSS_NO_MATCH_MESSAGE,
  CROSS_SLOTS,
  crossFormProblem,
  crossRoleOf,
  crossSlotOptions,
  resolveCrossMap,
  type CrossFormRole
} from "@/lib/cross-form-core";

const BOX = "w-full rounded-md border border-vam-line bg-white px-3 py-2 text-sm text-vam-ink outline-none focus:border-vam-green focus:ring-2 focus:ring-vam-mint";

type Value = { role: CrossFormRole | null; seasonId: string; matchProfile: boolean; map: Record<string, string> };

/** Phần "Đăng ký Cross Mentoring" của trình tạo form (VAM00061). Máy chủ kiểm lại toàn bộ khi lưu. */
export function CrossSettings({
  fields,
  seasons,
  locked,
  value,
  onChange
}: {
  fields: CustomFormField[];
  seasons: Array<{ id: string; name: string }>;
  locked: boolean;
  value: Value;
  onChange: (patch: Partial<Value>) => void;
}) {
  const { role } = value;
  const map = role ? resolveCrossMap(fields, role, value.map) : {};
  const problem = role ? crossFormProblem(fields, { role, map: value.map }) : null;
  return (
    <div className="grid gap-2 rounded-md border border-vam-line p-3" data-testid="cross-settings">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Đăng ký Cross Mentoring</span>
          <select className={BOX} data-testid="cross-role" value={role ?? ""} disabled={locked} onChange={(e) => onChange({ role: crossRoleOf(e.target.value), map: {} })}>
            <option value="">— Không dùng cho Cross Mentoring —</option>
            {CROSS_FORM_ROLES.map((r) => (
              <option key={r} value={r}>
                {CROSS_FORM_ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        {role ? (
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Mùa *</span>
            <select className={BOX} data-testid="cross-season" value={value.seasonId} disabled={locked} onChange={(e) => onChange({ seasonId: e.target.value })}>
              <option value="">— Chọn mùa —</option>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {role ? (
        <>
          <p className="text-xs text-slate-600">
            {role === "mentor"
              ? "Mentor gửi lại bằng cùng email thì cập nhật đăng ký cũ."
              : "Mentee gửi được nhiều lần, mỗi lần là một đăng ký."}
            {locked ? " Form đã có câu trả lời nên không đổi vai hay mùa được nữa." : ""}
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" data-testid="cross-match" className="mt-0.5 h-4 w-4" checked={value.matchProfile} onChange={(e) => onChange({ matchProfile: e.target.checked })} />
            <span>
              <span className="font-medium">Chỉ nhận đăng ký khớp thông tin trong VAM</span>
              <span className="block text-xs text-slate-600">
                Tích: email và số điện thoại phải cùng khớp một hồ sơ, không khớp thì báo “{CROSS_NO_MATCH_MESSAGE}” Không tích: nhận mọi đăng ký,
                không khớp thì ghi “Chưa có hồ sơ”.
              </span>
            </span>
          </label>
          {problem ? (
            <p className="text-xs text-red-700" data-testid="cross-problem">
              {problem}
            </p>
          ) : null}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">Câu hỏi dùng cho từng mục</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {CROSS_SLOTS[role].map((slot) => (
                <label key={slot.key} className="grid gap-1 text-xs text-slate-600">
                  <span>
                    {slot.label}
                    {slot.required ? " *" : ""}
                  </span>
                  <select className={BOX} data-slot={slot.key} value={map[slot.key] ?? ""} onChange={(e) => onChange({ map: { ...map, [slot.key]: e.target.value } })}>
                    <option value="">— Không có câu hỏi —</option>
                    {crossSlotOptions(fields, slot).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label || "(chưa đặt tên)"}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>
        </>
      ) : null}
    </div>
  );
}
