// Phần thuần (không I/O) của nap-recap.mjs: đọc file quét và che danh tính cho bản xuất knowledge base.
import { createHash, createHmac } from "node:crypto";

export const MIN_CONFIDENCE = 0.5;

/** Ngày YYYY-MM-DD theo giờ Việt Nam. */
export function vnDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  // Số giây (kiểu Facebook) hoặc mili giây.
  const d = new Date(typeof value === "number" && value < 1e12 ? value * 1000 : value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Ngày gặp từ "[RECAP BUỔI n – dd/mm/yyyy]"; không tin được thì lấy ngày đăng. */
export function meetingDate(text, posted) {
  const m = String(text).normalize("NFC").match(/RECAP[^\]\n]{0,60}?(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})/i);
  const fallback = { date: posted, fallback: true };
  if (!m) return fallback;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // (năm luôn bắt buộc: "buổi 1 - 7/11" không có năm dễ đọc nhầm số buổi thành ngày)
  const t = Date.UTC(year, month - 1, day);
  const check = new Date(t);
  if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1) return fallback;
  const [py, pm, pd] = posted.split("-").map(Number);
  if (year !== py && !(pm === 1 && month === 12 && year === py - 1)) return fallback;
  const gap = (Date.UTC(py, pm - 1, pd) - t) / 86400_000;
  if (gap < 0 || gap > 45) return fallback;
  return { date: check.toISOString().slice(0, 10), fallback: false };
}

function labelled(text, label) {
  // Không neo đầu dòng: bài lấy từ Facebook có thể bị gộp thành một dòng.
  const m = String(text).match(new RegExp(`(?<!\\p{L})${label}\\s*[:：]\\s*([^\\n#([|0-9–-]{2,60}?)(?=\\s*(?:$|[\\n#([|0-9–-]|mentor|mentee))`, "imu"));
  if (!m) return "";
  return m[1].trim();
}

/**
 * File quét của extension → các dòng cho RPC nap_recap_facebook.
 * Nhận mảng bài hoặc {posts: [...]}. Bài không đọc được id / ngày đăng được đếm riêng, không đoán.
 */
export function parseScan(json) {
  const posts = Array.isArray(json) ? json : json?.posts;
  if (!Array.isArray(posts)) throw new Error("file quét không có mảng bài");
  const rows = new Map();
  const conflicting = new Set();
  let notRecap = 0;
  let unreadable = 0;
  for (const p of posts) {
    const conf = p.recap_confidence;
    if (typeof conf === "number" && conf < MIN_CONFIDENCE) { notRecap++; continue; }
    const text = String(p.post_content ?? p.content ?? p.text ?? "");
    const url = String(p.recap_url ?? p.url ?? p.permalink ?? "");
    const id = String(p.post_id ?? url.match(/\/(?:posts|permalink)\/(\d+)/)?.[1] ?? "");
    const posted = vnDate(p.posted_at ?? p.posted_date ?? p.ngay_dang);
    if (!/^\d+$/.test(id) || !url || !posted || !text.trim()) { unreadable++; continue; }
    const tags = [text, p.ma_mentee ?? "", p.ma_mentor ?? "", ...(Array.isArray(p.hashtags) ? p.hashtags : [])].join(" ");
    const codes = [...new Set((tags.toUpperCase().match(/UEH[A-Z]\d{4}(?!\d)/g) ?? []))];
    const when = meetingDate(text, posted);
    const hash = createHash("sha256").update(text.normalize("NFC").replace(/\s+/g, " ").trim()).digest("hex");
    if (rows.has(id) && rows.get(id).content_hash !== hash) conflicting.add(id);
    rows.set(id, {
      fb_post_id: id,
      recap_url: url,
      posted_date: posted,
      meeting_date: when.date,
      date_fallback: when.fallback,
      codes,
      ten_mentee: String(p.ten_mentee || labelled(text, "mentee")).trim(),
      ten_mentor: String(p.ten_mentor || labelled(text, "mentor")).trim(),
      post_content: text,
      content_hash: hash
    });
  }
  // Cùng một link mà nội dung khác nhau: ít nhất một link sai, không đoán bài nào đúng.
  for (const id of conflicting) rows.delete(id);
  return { rows: [...rows.values()], read: posts.length, notRecap, unreadable, conflicts: conflicting.size };
}

// ---------------------------------------------------------------- che danh tính

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function fold(s) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

/**
 * Che họ tên bất kể dấu đặt thế nào ("Hoà" / "Hòa", thiếu một dấu, không dấu): so trên bản bỏ dấu,
 * rồi cắt đúng đoạn tương ứng trong bản gốc.
 */
function maskFolded(text, names) {
  let flat = "";
  const at = [];
  for (let i = 0; i < text.length; i++) {
    for (const ch of fold(text[i]).toLowerCase()) {
      if (/\s/.test(ch)) continue;
      flat += ch;
      at.push(i);
    }
  }
  const spans = [];
  for (const name of names) {
    const needle = fold(name).toLowerCase().replace(/\s+/g, "");
    for (let k = flat.indexOf(needle); needle && k >= 0; k = flat.indexOf(needle, k + needle.length)) {
      spans.push([at[k], at[k + needle.length - 1] + 1]);
    }
  }
  spans.sort((x, y) => x[0] - y[0]);
  let out = "";
  let pos = 0;
  for (const [from, to] of spans) {
    if (from < pos) { pos = Math.max(pos, to); continue; }
    out += text.slice(pos, from) + "[tên]";
    pos = to;
  }
  return out + text.slice(pos);
}

/**
 * Che danh tính trong nội dung một recap. Ưu tiên che thừa hơn che thiếu:
 * bỏ nguyên dòng có nhãn người, mọi link, hashtag, email, dãy số dài, tên trong mùa và chữ viết hoa sau từ xưng hô.
 */
export function anonymize(content, names) {
  let out = String(content ?? "").normalize("NFC");
  out = out
    .split("\n")
    // Chỉ bỏ dòng ngắn: bài gộp một dòng mà mở đầu bằng nhãn thì bỏ dòng là mất cả bài.
    .filter((line) => line.length > 160 || !/^[^\p{L}\n]*(mentor|mentee|họ( và)? tên|người (viết|tham gia|thực hiện)|thành viên|mssv|sđt|email|facebook)\b.{0,30}?[:：]/iu.test(line))
    .join("\n");
  out = out
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/(?:https?:\/\/|www\.|fb\.(?:com|me)\/|facebook\.com\/)\S+/gi, "[link]")
    .replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/@[\p{L}\p{N}_.]+/gu, "[tên]")
    .replace(/UEH[A-Z]\d{4}/gi, "[mã]")
    .replace(/(?:\+?\d[\s.()-]?){8,}\d/g, (m) => (/^\d{1,2}[.-]\d{1,2}[.-]\d{4}$/.test(m.trim()) ? m : "[số]"));

  const terms = new Set();
  const long = new Set();
  for (const raw of names ?? []) {
    const full = String(raw ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
    const words = full.split(" ");
    if (words.length < 2) continue;
    if (words.length >= 3) {
      long.add(full);
      long.add(fold(full));
    }
    for (const v of [full, words.slice(-2).join(" ")]) {
      terms.add(v);
      terms.add(fold(v));
    }
  }
  out = maskFolded(out, [...long]);
  const list = [...terms].sort((a, b) => b.length - a.length);
  for (let i = 0; i < list.length; i += 400) {
    const alt = list.slice(i, i + 400).map((t) => esc(t).replace(/ /g, "\\s+")).join("|");
    out = out.replace(new RegExp(`(?<![\\p{L}])(?:${alt})(?![\\p{L}])`, "giu"), "[tên]");
  }
  // Tên gọi ngắn ("anh Minh", "chị Lan Anh"): tối đa 4 chữ viết hoa ngay sau từ xưng hô.
  out = out.replace(
    /(?<![\p{L}])([Aa]nh|[Cc]hị|[Ee]m|[Bb]ạn|[Cc]ô|[Cc]hú|[Tt]hầy|[Mm]entor|[Mm]entee|[Mm]r\.?|[Mm]s\.?)((?:[ \t]+\p{Lu}[\p{L}]*){1,4})/gu,
    "$1 [tên]"
  );
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/** Dữ liệu từ xuat_recap_kb → các tệp của thư mục VAM-Recap-KB/S12. Không đụng đĩa. */
export function buildKb(data, { salt, previousIds = [], now }) {
  if (!salt || salt.length < 16) throw new Error("VAM_KB_SALT phải dài ít nhất 16 ký tự");
  const code = (kind, value) => createHmac("sha256", salt).update(`${kind}:${value}`).digest("hex").slice(0, 16);
  const months = new Map();
  const ids = [];
  for (const row of data.rows) {
    const text = anonymize(row.content, data.names);
    if (!text) continue;
    const id = code("recap", row.id);
    ids.push(id);
    const line = JSON.stringify({ id, cap: code("cap", row.pair), ngay_gap: row.meeting_date, noi_dung: text });
    const list = months.get(row.meeting_month) ?? [];
    list.push(line);
    months.set(row.meeting_month, list);
  }
  const current = new Set(ids);
  const before = new Set(previousIds);
  const removed = previousIds.filter((id) => !current.has(id));
  const added = ids.filter((id) => !before.has(id)).length;
  const files = {};
  const perMonth = {};
  for (const [month, lines] of [...months].sort()) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("meeting_month lạ trong dữ liệu xuất");
    files[`recap-${month}.jsonl`] = lines.join("\n") + "\n";
    perMonth[month] = lines.length;
  }
  files["manifest.json"] = JSON.stringify({ xuat_luc: now, so_dong: perMonth, id: ids, da_go: removed }, null, 2) + "\n";
  files["BAO-CAP-NHAT.md"] = [
    `# Cập nhật recap S12 (${now})`,
    "",
    `- Thêm: ${added} dòng · Gỡ: ${removed.length} dòng`,
    ...Object.entries(perMonth).map(([m, n]) => `- ${m}: ${n} dòng`),
    ""
  ].join("\n");
  return { files, added, removed: removed.length };
}

/**
 * Bài quét theo group → tệp knowledge base `<group>/recap-YYYY-MM.jsonl`, đã che danh tính.
 * Group ngoài UEH không có danh sách tên trong VAM OS: tên để che lấy từ dòng "Mentor:" / "Mentee:" của mọi bài đã quét.
 */
export function buildGroupKb(groups, { salt }) {
  if (!salt || salt.length < 16) throw new Error("salt phải dài ít nhất 16 ký tự");
  const parsed = Object.entries(groups).map(([folder, posts]) => [folder, parseScan(posts).rows]);
  const names = [...new Set(parsed.flatMap(([, rows]) => rows.flatMap((r) => [r.ten_mentee, r.ten_mentor])).filter(Boolean))];
  const byFile = {};
  for (const [folder, rows] of parsed) {
    for (const r of rows) {
      const text = anonymize(r.post_content, names);
      if (!text) continue;
      const id = createHmac("sha256", salt).update(`${folder}:${r.fb_post_id}`).digest("hex").slice(0, 16);
      (byFile[`${folder}/recap-${r.meeting_date.slice(0, 7)}.jsonl`] ??= []).push(JSON.stringify({ id, ngay_gap: r.meeting_date, noi_dung: text }));
    }
  }
  return Object.fromEntries(Object.entries(byFile).map(([k, lines]) => [k, lines.sort().join("\n") + "\n"]));
}
