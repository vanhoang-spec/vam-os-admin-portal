#!/usr/bin/env node
/**
 * File quét của extension (mọi group) → bản ẩn danh cho knowledge base, mỗi group một thư mục.
 * Chỉ đọc file trên máy và ghi ra ~/vam-recap/kb-out (hoặc VAM_KB_DIR). Không gọi mạng, không đụng VAM OS.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildGroupKb } from "./nap-recap-core.mjs";

const FOLDERS = { "210657489350109": "ueh-mentee", bkumentee: "bkm-mentee", "HN.Alumni.Mentoring": "hn-alumni-mentee", huflitmentoring: "huflit-mentoring" };
const home = join(homedir(), "vam-recap");
const src = join(homedir(), "Downloads", "vam-recap");
const out = process.env.VAM_KB_DIR || join(home, "kb-out", "VAM-Recap-KB");
const saltFile = join(home, ".kb-salt");
if (!existsSync(saltFile)) writeFileSync(saltFile, randomBytes(24).toString("hex"), { mode: 0o600 });

const posts = {};
for (const day of existsSync(src) ? readdirSync(src).sort() : []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
  for (const f of readdirSync(join(src, day)).sort()) {
    const slug = f.match(/^recap-(.+?)(?:\.chua-du)?\.json$/)?.[1];
    if (!FOLDERS[slug]) continue;
    for (const p of JSON.parse(readFileSync(join(src, day, f), "utf8")).posts ?? []) (posts[slug] ??= new Map()).set(p.post_id, p);
  }
}
const groups = Object.fromEntries(Object.entries(posts).map(([slug, m]) => [FOLDERS[slug], [...m.values()]]));
const files = buildGroupKb(groups, { salt: readFileSync(saltFile, "utf8").trim() });
for (const [path, body] of Object.entries(files)) {
  mkdirSync(join(out, path, ".."), { recursive: true });
  writeFileSync(join(out, path), body);
  console.log(`${path}: ${body.trim().split("\n").length} bài`);
}
if (!Object.keys(files).length) console.log("Chưa có file quét nào trong Downloads/vam-recap.");
