import "server-only";

import { BUILTIN_FIELDS } from "@/lib/application-form-catalog";
import { optionEditPolicy } from "@/lib/application-form-option-edits-core";
import type { FormQuestion } from "@/lib/application-form-questions-core";
import { readActiveRows } from "@/lib/application-form-questions-read";
import { writeAdminAudit } from "@/lib/events";
import { readVariantState, type Baseline } from "@/lib/supplementary-form-variant-read";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import {
  computeSyncPlan,
  optionsValue,
  questionValue,
  selectOverwrites,
  SUPPLEMENTARY_FORM_ROLE,
  wordingValue,
  type SyncItem,
  type SyncPlanEntry,
  type SyncValue
} from "@/lib/supplementary-form-sync-core";

/**
 * VAM00054 đợt 2 — đọc / ghi form bổ sung riêng và đồng bộ một chiều. Phần thuần ở
 * lib/supplementary-form-sync-core.ts. Không bao giờ chạm bảng applications.
 *
 * Chạy được khi CHƯA áp migration 20261217200000: bảng mốc đọc hỏng = "chưa tách riêng",
 * link bổ sung dùng chung câu hỏi form chính như đợt 1.
 */

type Client = NonNullable<ReturnType<typeof getSupabaseServiceRoleClient>>;

const SYNC_TABLE = "application_form_variant_sync";
const MAIN_ROLE = "mentee" as const;
const VARIANT = SUPPLEMENTARY_FORM_ROLE;
const AUDIT_ACTION = "update_application_form_text";

function log(scope: string, error: unknown) {
  const err = error as { code?: string; message?: string };
  console.error("[supplementary-form-sync]", scope, { code: err?.code, message: err?.message ?? String(error) });
}

const EDITABLE_FIELDS = BUILTIN_FIELDS.mentee.filter((field) => !field.locked);
const OPTION_FIELDS = EDITABLE_FIELDS.filter((field) => optionEditPolicy(MAIN_ROLE, field.key) !== null);

type RawForm = {
  wording: Map<string, SyncValue>;
  options: Map<string, SyncValue>;
  questions: FormQuestion[];
};

async function readRawForm(client: Client, intakeBatchId: string, role: string): Promise<RawForm | null> {
  const [w, o, q] = await Promise.all([
    client.from("application_form_field_wording").select("field_key, label, description").eq("intake_batch_id", intakeBatchId).eq("role", role),
    client.from("application_form_field_options").select("field_key, options").eq("intake_batch_id", intakeBatchId).eq("role", role),
    readActiveRows(client, intakeBatchId, role as "mentee")
  ]);
  if (w.error || o.error || !q.ok) {
    log("readRawForm", w.error ?? o.error ?? (q.ok ? null : q.error));
    return null;
  }
  const wording = new Map<string, SyncValue>();
  for (const row of (w.data ?? []) as Array<Record<string, unknown>>) wording.set(String(row.field_key), wordingValue(row));
  const options = new Map<string, SyncValue>();
  for (const row of (o.data ?? []) as Array<Record<string, unknown>>) options.set(String(row.field_key), optionsValue(row.options));
  return { wording, options, questions: q.questions };
}

function buildItems(main: RawForm, variant: RawForm, baseline: Baseline): SyncItem[] {
  const items: SyncItem[] = [];
  const base = (key: string) => (baseline.has(key) ? baseline.get(key)!.main : undefined);
  for (const field of EDITABLE_FIELDS) {
    const key = `w:${field.key}`;
    items.push({ key, title: field.label, main: main.wording.get(field.key) ?? null, variant: variant.wording.get(field.key) ?? null, base: base(key) });
  }
  for (const field of OPTION_FIELDS) {
    const key = `o:${field.key}`;
    items.push({ key, title: field.label, main: main.options.get(field.key) ?? null, variant: variant.options.get(field.key) ?? null, base: base(key) });
  }
  const variantById = new Map(variant.questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  for (const q of main.questions) {
    const key = `q:${q.id}`;
    seen.add(key);
    const ref = baseline.get(key)?.ref ?? null;
    const v = ref ? variantById.get(ref) : undefined;
    items.push({ key, title: q.label, main: questionValue(q), variant: v ? questionValue(v) : null, base: base(key) });
  }
  // Câu đã xoá ở form chính nhưng còn mốc.
  for (const [key, entry] of Array.from(baseline.entries())) {
    if (!key.startsWith("q:") || seen.has(key)) continue;
    const v = entry.ref ? variantById.get(entry.ref) : undefined;
    const title = (entry.main as { label?: string } | null)?.label ?? "Câu hỏi đã xoá";
    items.push({ key, title, main: null, variant: v ? questionValue(v) : null, base: entry.main });
  }
  return items;
}

export type SupplementarySyncView =
  | { ok: false; message: string }
  | { ok: true; available: false }
  | { ok: true; available: true; initialized: false }
  | { ok: true; available: true; initialized: true; plan: SyncPlanEntry[] };

export async function readSupplementarySync(client: Client, intakeBatchId: string): Promise<SupplementarySyncView> {
  const state = await readVariantState(client, intakeBatchId);
  if (!state.available) return { ok: true, available: false };
  if (!state.initialized) return { ok: true, available: true, initialized: false };
  const [main, variant] = await Promise.all([
    readRawForm(client, intakeBatchId, MAIN_ROLE),
    readRawForm(client, intakeBatchId, VARIANT)
  ]);
  if (!main || !variant) return { ok: false, message: "Không đọc được câu hỏi của form chính / bổ sung." };
  return { ok: true, available: true, initialized: true, plan: computeSyncPlan(buildItems(main, variant, state.baseline)) };
}

type Writer = { client: Client; intakeBatchId: string; adminId: string };

async function writeWording(w: Writer, fieldKey: string, value: SyncValue) {
  const table = w.client.from("application_form_field_wording");
  if (value === null || Array.isArray(value)) {
    return table.delete().eq("intake_batch_id", w.intakeBatchId).eq("role", VARIANT).eq("field_key", fieldKey);
  }
  return table.upsert(
    {
      intake_batch_id: w.intakeBatchId,
      role: VARIANT,
      field_key: fieldKey,
      label: (value.label as string | null) ?? null,
      description: (value.description as string | null) ?? null,
      updated_at: new Date().toISOString(),
      updated_by: w.adminId
    },
    { onConflict: "intake_batch_id,role,field_key" }
  );
}

async function writeOptions(w: Writer, fieldKey: string, value: SyncValue) {
  const table = w.client.from("application_form_field_options");
  if (!Array.isArray(value)) {
    return table.delete().eq("intake_batch_id", w.intakeBatchId).eq("role", VARIANT).eq("field_key", fieldKey);
  }
  return table.upsert(
    { intake_batch_id: w.intakeBatchId, role: VARIANT, field_key: fieldKey, options: value, updated_at: new Date().toISOString(), updated_by: w.adminId },
    { onConflict: "intake_batch_id,role,field_key" }
  );
}

/** Ghi một câu hỏi sang form bổ sung. Trả về id câu bên bổ sung (null nếu đã xoá). */
async function writeQuestion(w: Writer, ref: string | null, value: SyncValue): Promise<{ ok: boolean; ref: string | null }> {
  const now = new Date().toISOString();
  const table = () => w.client.from("application_form_questions");
  if (value === null || Array.isArray(value)) {
    if (!ref) return { ok: true, ref: null };
    const { error } = await table()
      .update({ archived_at: now, updated_at: now, updated_by: w.adminId })
      .eq("id", ref)
      .eq("intake_batch_id", w.intakeBatchId)
      .eq("role", VARIANT);
    if (error) log("writeQuestion.archive", error);
    return { ok: !error, ref: null };
  }
  const columns = {
    label: value.label,
    description: value.description,
    field_type: value.fieldType,
    options: value.options,
    required: value.required,
    sort_order: value.sortOrder,
    anchor_field: value.anchorField,
    updated_at: now,
    updated_by: w.adminId
  };
  if (ref) {
    const { data, error } = await table()
      .update(columns)
      .eq("id", ref)
      .eq("intake_batch_id", w.intakeBatchId)
      .eq("role", VARIANT)
      .is("archived_at", null)
      .select("id");
    if (error) {
      log("writeQuestion.update", error);
      return { ok: false, ref };
    }
    if ((data ?? []).length > 0) return { ok: true, ref };
    // Câu bên bổ sung đã bị xoá riêng: tạo lại.
  }
  const { data, error } = await table()
    .insert({ intake_batch_id: w.intakeBatchId, role: VARIANT, ...columns, created_at: now, created_by: w.adminId })
    .select("id")
    .maybeSingle();
  if (error || !data) {
    log("writeQuestion.insert", error);
    return { ok: false, ref };
  }
  return { ok: true, ref: String((data as { id: string }).id) };
}

async function writeItem(w: Writer, key: string, value: SyncValue, ref: string | null) {
  if (key.startsWith("w:")) {
    const { error } = await writeWording(w, key.slice(2), value);
    if (error) log("writeItem.wording", error);
    return { ok: !error, ref: null };
  }
  if (key.startsWith("o:")) {
    const { error } = await writeOptions(w, key.slice(2), value);
    if (error) log("writeItem.options", error);
    return { ok: !error, ref: null };
  }
  return writeQuestion(w, ref, value);
}

async function writeBaseline(w: Writer, rows: Array<{ key: string; main: SyncValue; ref: string | null }>) {
  if (rows.length === 0) return true;
  const now = new Date().toISOString();
  const { error } = await w.client.from(SYNC_TABLE).upsert(
    rows.map((row) => ({
      intake_batch_id: w.intakeBatchId,
      variant: VARIANT,
      item_key: row.key,
      main_value: row.main,
      variant_ref: row.ref,
      synced_at: now,
      synced_by: w.adminId
    })),
    { onConflict: "intake_batch_id,variant,item_key" }
  );
  if (error) log("writeBaseline", error);
  return !error;
}

const NOT_MIGRATED =
  "Chưa tách được form bổ sung: bảng đồng bộ chưa có (migration 20261217200000 chưa được chạy). Link bổ sung đang dùng chung câu hỏi form chính.";

/**
 * Sao toàn bộ form chính sang form bổ sung (tạo mới hoặc làm lại từ đầu). Câu hỏi thêm riêng
 * ở form bổ sung bị gỡ khỏi form (xoá mềm); đơn đã nộp giữ bản chụp.
 */
export async function copyMainToSupplementary(w: Writer): Promise<{ ok: boolean; message: string }> {
  const state = await readVariantState(w.client, w.intakeBatchId);
  if (!state.available) return { ok: false, message: NOT_MIGRATED };
  const [main, variant] = await Promise.all([
    readRawForm(w.client, w.intakeBatchId, MAIN_ROLE),
    readRawForm(w.client, w.intakeBatchId, VARIANT)
  ]);
  if (!main || !variant) return { ok: false, message: "Không đọc được câu hỏi của form chính / bổ sung." };

  for (const q of variant.questions) {
    const res = await writeQuestion(w, q.id, null);
    if (!res.ok) return { ok: false, message: "Không gỡ được câu hỏi cũ của form bổ sung. Thử lại." };
  }
  const baseline: Array<{ key: string; main: SyncValue; ref: string | null }> = [];
  for (const item of buildItems(main, { wording: new Map(), options: new Map(), questions: [] }, new Map())) {
    const res = await writeItem(w, item.key, item.main, null);
    if (!res.ok) {
      return {
        ok: false,
        message: "Không ghi được form bổ sung (có thể migration 20261217200000 chưa được chạy). Thử lại sau."
      };
    }
    baseline.push({ key: item.key, main: item.main, ref: res.ref });
  }
  const { error: clearErr } = await w.client
    .from(SYNC_TABLE)
    .delete()
    .eq("intake_batch_id", w.intakeBatchId)
    .eq("variant", VARIANT);
  if (clearErr || !(await writeBaseline(w, baseline))) {
    log("copy.baseline", clearErr);
    return { ok: false, message: "Đã sao câu hỏi nhưng chưa lưu được mốc đồng bộ. Bấm sao lại." };
  }
  await writeAdminAudit(w.client, {
    actionType: AUDIT_ACTION,
    afterData: { supplementary_form: { op: "copy_from_main", items: baseline.length } }
  });
  return { ok: true, message: "Đã sao form chính sang form bổ sung. Từ giờ form bổ sung sửa độc lập." };
}

/**
 * Áp đồng bộ một chiều. `ticked` = các mục XUNG ĐỘT admin chọn ghi đè; mục chưa tuỳ chỉnh luôn được áp.
 * `expected` = các khoá trong danh sách admin đã xem: nếu form chính đổi thêm từ lúc mở trang thì
 * từ chối, bắt xem lại (không áp thứ admin chưa thấy).
 */
export async function applySupplementarySync(
  w: Writer,
  ticked: ReadonlySet<string>,
  expected: ReadonlySet<string>
): Promise<{ ok: boolean; message: string }> {
  const view = await readSupplementarySync(w.client, w.intakeBatchId);
  if (!view.ok) return view;
  if (!view.available) return { ok: false, message: NOT_MIGRATED };
  if (!view.initialized) return { ok: false, message: "Form bổ sung chưa được tách riêng. Bấm “Sao từ form chính” trước." };
  const plan = view.plan;
  const keys = new Set(plan.map((p) => p.key));
  if (keys.size !== expected.size || Array.from(keys).some((k) => !expected.has(k))) {
    return { ok: false, message: "Form chính vừa có thay đổi khác. Tải lại trang, xem lại danh sách rồi xác nhận." };
  }
  const state = await readVariantState(w.client, w.intakeBatchId);
  const baseline = state.available ? state.baseline : new Map();
  const overwrite = selectOverwrites(plan, ticked);
  const rows: Array<{ key: string; main: SyncValue; ref: string | null }> = [];
  let written = 0;
  for (const entry of plan) {
    let ref = baseline.get(entry.key)?.ref ?? null;
    if (overwrite.has(entry.key)) {
      const res = await writeItem(w, entry.key, entry.main, ref);
      if (!res.ok) return { ok: false, message: `Không ghi được mục “${entry.title}”. Các mục trước đó đã áp; tải lại trang để xem phần còn lại.` };
      ref = res.ref;
      written += 1;
    }
    // Mục giữ bản riêng cũng dời mốc: lần sau chỉ hỏi lại khi form chính đổi tiếp.
    rows.push({ key: entry.key, main: entry.main, ref });
  }
  if (!(await writeBaseline(w, rows))) return { ok: false, message: "Đã áp thay đổi nhưng chưa lưu được mốc đồng bộ. Tải lại trang." };
  await writeAdminAudit(w.client, {
    actionType: AUDIT_ACTION,
    afterData: {
      supplementary_form: {
        op: "sync_from_main",
        overwritten: Array.from(overwrite),
        kept: plan.filter((p) => p.status === "conflict" && !overwrite.has(p.key)).map((p) => p.key)
      }
    }
  });
  const kept = plan.length - written - plan.filter((p) => p.status === "same").length;
  return { ok: true, message: `Đã đồng bộ: áp ${written} mục${kept > 0 ? `, giữ bản riêng ${kept} mục` : ""}.` };
}
