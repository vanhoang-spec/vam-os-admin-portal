#!/usr/bin/env node
/**
 * Nạp recap tuần: file quét Facebook → VAM OS (RPC nap_recap_facebook) → bản xuất ẩn danh.
 *
 *   node nap-recap.mjs                 chạy thử (RPC tự huỷ mọi ghi), in số liệu
 *   node nap-recap.mjs --ghi           ghi thật
 *   node nap-recap.mjs --xuat          chỉ xuất bản ẩn danh
 *   node nap-recap.mjs --ghi --xuat    việc của lịch thứ Bảy 15:00
 *   --file <đường dẫn.json>            chỉ định file quét, bỏ kiểm tuổi file
 *
 * Cấu hình: ~/vam-recap/.env (chủ tự tạo, chmod 600) — xem env.example cạnh file này.
 * Log chỉ có số đếm và mã lỗi, không có tên hay nội dung bài.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildKb, parseScan, vnDate } from "./nap-recap-core.mjs";

const GROUP_ID = "210657489350109";
// Quét 10:00, nạp 15:00; chừa chỗ cho máy ngủ dậy muộn, nhưng không nạp lại file của tuần trước.
const MAX_AGE_H = 30;
const HOME = process.env.VAM_RECAP_HOME || join(homedir(), "vam-recap");
const today = vnDate(Date.now());
const args = process.argv.slice(2);
const write = args.includes("--ghi");
const doExport = args.includes("--xuat");
const doLoad = write || !doExport;

mkdirSync(join(HOME, "logs"), { recursive: true });
function log(line) {
  console.log(line);
  appendFileSync(join(HOME, "logs", `recap-${today}.txt`), line + "\n");
}

class StepError extends Error {
  constructor(code, detail, retry = false) {
    super(`${code}${detail ? `: ${detail}` : ""}`);
    this.code = code;
    this.retry = retry;
  }
}

function loadEnv() {
  const env = {};
  const path = join(HOME, ".env");
  if (!existsSync(path)) throw new StepError("thieu_env", path);
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "BOT_EMAIL", "BOT_PASSWORD"]) {
    if (!env[k]) throw new StepError("thieu_env", k);
  }
  return env;
}

function findScan() {
  const i = args.indexOf("--file");
  if (i >= 0) {
    if (!args[i + 1]) throw new StepError("thieu_file_quet");
    return args[i + 1];
  }
  // Extension Chrome chỉ lưu được vào Downloads; HOME giữ cho file đặt tay.
  const found = [];
  for (const root of [HOME, join(homedir(), "Downloads", "vam-recap")]) {
    if (!existsSync(root)) continue;
    for (const d of readdirSync(root).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) {
      const f = join(root, d, `recap-${GROUP_ID}.json`);
      if (existsSync(f)) found.push({ d, f });
    }
  }
  found.sort((a, b) => b.d.localeCompare(a.d));
  for (const { d, f } of found) {
    if (Date.now() - statSync(f).mtimeMs > MAX_AGE_H * 3600_000) throw new StepError("file_quet_cu", d);
    return f;
  }
  throw new StepError("khong_co_file_quet");
}

async function call(url, init) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(120_000) });
  } catch {
    throw new StepError("mat_mang", "", true);
  }
  const text = await res.text();
  if (!res.ok) throw new StepError(`http_${res.status}`, text.slice(0, 300), res.status >= 500 || res.status === 429);
  return text ? JSON.parse(text) : null;
}

let session = null;
async function rpc(env, name, body) {
  if (!session) {
    const auth = await call(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, "content-type": "application/json" },
      body: JSON.stringify({ email: env.BOT_EMAIL, password: env.BOT_PASSWORD })
    });
    session = auth.access_token;
  }
  return call(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${session}`, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function load(env) {
  const file = findScan();
  let scan;
  try {
    scan = parseScan(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    throw new StepError("file_quet_hong");
  }
  log(`[${new Date().toISOString()}] ${write ? "GHI THẬT" : "CHẠY THỬ"}`);
  log(`Bài trong file: ${scan.read} · không phải recap: ${scan.notRecap} · không đọc được: ${scan.unreadable} · cùng link khác nội dung (bỏ, cần xem tay): ${scan.conflicts}`);
  if (!scan.rows.length) throw new StepError("khong_co_bai");
  const newest = scan.rows.reduce((a, r) => (BigInt(r.fb_post_id) > BigInt(a) ? r.fb_post_id : a), "0");
  log(`Post id mới nhất: ${newest}`);
  if (scan.rows.length > 300) throw new StepError("qua_300_bai");
  const r = await rpc(env, "nap_recap_facebook", { p_rows: scan.rows, p_dry_run: !write });
  log(`Thêm submitted: ${r.inserted} · cần duyệt: ${r.needs_review} · chờ ghép: ${r.pending}`);
  log(`Trùng nhập tay: ${r.duplicate} · đã có: ${r.skipped_existing} · đã xoá: ${r.skipped_deleted}`);
  log(`Có recap mới: ${r.mentees} mentee, ${r.mentors} mentor`);
  const pct = r.active_pairs ? Math.round((r.month_mentees / r.active_pairs) * 100) : 0;
  log(`Luỹ kế ${r.month}: ${r.month_mentees} mentee / ${r.active_pairs} cặp active (${pct}%)`);
}

async function exportKb(env) {
  if (!env.VAM_KB_SALT) throw new StepError("thieu_env", "VAM_KB_SALT");
  // Mặc định chỉ ghi ra máy này. Lên Drive khi chủ tự trỏ VAM_KB_DIR vào thư mục Google Drive for desktop.
  const dir = env.VAM_KB_DIR || join(HOME, "kb-out", "VAM-Recap-KB", "S12");
  mkdirSync(dir, { recursive: true });
  const manifest = join(dir, "manifest.json");
  const previousIds = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).id ?? [] : [];
  const data = await rpc(env, "xuat_recap_kb", {});
  if (!data.rows.length && previousIds.length) throw new StepError("xuat_rong");
  const kb = buildKb(data, { salt: env.VAM_KB_SALT, previousIds, now: new Date().toISOString() });
  for (const old of readdirSync(dir)) {
    if (/^recap-\d{4}-\d{2}\.jsonl$/.test(old) && !kb.files[old]) rmSync(join(dir, old));
  }
  for (const [name, body] of Object.entries(kb.files)) {
    writeFileSync(join(dir, `.${name}.tmp`), body);
    renameSync(join(dir, `.${name}.tmp`), join(dir, name));
  }
  log(`Xuất ẩn danh: thêm ${kb.added}, gỡ ${kb.removed} → ${dir}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!e.retry || attempt > 3) throw e;
      log(`Lỗi tạm thời (${e.code}), thử lại sau 10 phút (${attempt}/3)`);
      session = null;
      await sleep(600_000);
    }
  }
}

let env = null;
try {
  env = loadEnv();
  if (doLoad) await withRetry(() => load(env));
  if (doExport) await withRetry(() => exportKb(env));
} catch (e) {
  const code = e instanceof StepError ? e.code : "loi_khong_ro";
  log(`LỖI ${e instanceof StepError ? e.message : code}`);
  if (env && write) {
    try {
      await rpc(env, "ghi_loi_nap_recap", { p_code: code });
    } catch {
      log("Không ghi được lỗi lên VAM OS");
    }
  }
  process.exitCode = 1;
}
