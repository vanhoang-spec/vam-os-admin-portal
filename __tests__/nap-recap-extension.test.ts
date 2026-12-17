/** Chạy nguyên scan.js của extension với trang giả: dữ liệu vào phải ra đúng file mà parseScan đọc được. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
// @ts-expect-error — module .mjs của script, không có khai báo kiểu
import { parseScan } from "../scripts/recap/nap-recap-core.mjs";

async function run(stories: Array<{ id: string; t: number; text: string }>) {
  const node = (s: { id: string; t: number; text: string }) => ({ post_id: s.id, content: { message: { text: s.text } }, meta: { creation_time: s.t } });
  let listener: (e: unknown) => Promise<void> = async () => {};
  let result: any = null;
  const window: any = {
    scrollTo() {},
    addEventListener: (_: string, fn: typeof listener) => { listener = fn; },
    postMessage: (msg: any) => { if (msg.vamRecap === "done") result = msg.result; }
  };
  let clock = 1_800_000_000_000;
  const ctx = {
    window,
    location: { origin: "https://www.facebook.com", pathname: "/groups/bkumentee/" },
    document: { body: {}, querySelectorAll: () => [{ textContent: JSON.stringify(stories.map(node)) }] },
    XMLHttpRequest: class { send() {} },
    Date: class extends Date { static now() { return (clock += 1000); } },
    setTimeout: (fn: () => void) => { fn(); }
  };
  vm.runInNewContext(readFileSync(path.resolve("scripts/recap/extension/scan.js"), "utf8"), ctx);
  await listener({ source: window, origin: ctx.location.origin, data: { vamRecap: "start", days: 15, maxMinutes: 25 } });
  return result;
}

const now = 1_800_000_000;
const recent = (n: number, text = "[RECAP] #UEHE0001 buổi thử") => ({ id: String(n), t: now - n * 3600, text });

describe("extension scan.js", () => {
  it("cuộn tới đủ hai tuần thì complete, chỉ giữ bài recap, parseScan đọc được", async () => {
    const old = [21, 22, 23].map((n) => ({ ...recent(n), t: now - 30 * 86400 }));
    const out = await run([...old, recent(1), recent(2), recent(3), recent(4, "bài thông báo")]);
    expect(out.complete).toBe(true);
    expect(out.posts.map((p: any) => p.post_id).sort()).toEqual(["1", "2", "21", "22", "23", "3"]);
    expect(parseScan(out).rows.find((r: any) => r.fb_post_id === "1").codes).toEqual(["UEHE0001"]);
    expect(out.posts[0].url).toContain("/groups/bkumentee/posts/");
  });
  it("Facebook ngừng tải trước khi đủ hai tuần thì không báo complete", async () => {
    const out = await run([recent(1), recent(2)]);
    expect(out).toMatchObject({ complete: false, reason: "stalled" });
  });
});
