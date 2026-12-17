/**
 * VAM00058 đợt 2 · lớp 4 — thư ở chế độ thử không tới người thật.
 * Phải đúng: ngoài chế độ thử y như cũ; chế độ thử + có hộp thư thử → đổi người nhận, gắn [THỬ];
 * chế độ thử + chưa đặt / đặt sai → không gửi; mọi lệnh gọi nhà cung cấp thư chỉ ở lib/email.ts,
 * và deliver đi qua routeSandboxEmail.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { routeSandboxEmail, SANDBOX_EMAIL_SKIP_REASON } from "@/lib/sandbox-core";

describe("routeSandboxEmail", () => {
  it("không ở chế độ thử: giữ nguyên", () => {
    expect(routeSandboxEmail({ sandbox: false, to: "a@x.vn", subject: "S", redirectTo: "t@x.vn" })).toEqual({ send: true, to: "a@x.vn", subject: "S" });
  });
  it("chế độ thử: đổi người nhận", () => {
    expect(routeSandboxEmail({ sandbox: true, to: "a@x.vn", subject: "S", redirectTo: " T@X.vn " })).toEqual({ send: true, to: "t@x.vn", subject: "[THỬ] S" });
  });
  it("chế độ thử, chưa đặt hoặc đặt sai hộp thư: không gửi", () => {
    for (const redirectTo of [undefined, null, "", "không-phải-email"]) {
      expect(routeSandboxEmail({ sandbox: true, to: "a@x.vn", subject: "S", redirectTo })).toEqual({ send: false, reason: SANDBOX_EMAIL_SKIP_REASON });
    }
  });
});

describe("một cửa gửi thư", () => {
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (/\.(ts|tsx)$/.test(name)) out.push(full.split(path.sep).join("/"));
    }
    return out;
  }
  it("chỉ lib/email.ts gọi nhà cung cấp thư", () => {
    const offenders = [...walk("app"), ...walk("lib")].filter(
      (file) => file !== "lib/email.ts" && /api\.brevo\.com|api\.resend\.com/.test(readFileSync(file, "utf8"))
    );
    expect(offenders).toEqual([]);
  });
  it("deliver đổi người nhận trước khi gọi nhà cung cấp", () => {
    const text = readFileSync("lib/email.ts", "utf8");
    const body = text.slice(text.indexOf("async function deliver("), text.indexOf("type TransportResult"));
    expect(body.indexOf("routeSandboxEmail(")).toBeGreaterThan(0);
    expect(body.indexOf("routeSandboxEmail(")).toBeLessThan(body.indexOf("sendViaBrevo("));
    expect(body).toMatch(/const to = route\.to;/);
  });
});
