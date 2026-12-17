/**
 * lib/sandbox-core.ts — "Khu thử trong production" (VAM00058 đợt 2), phần thuần, không I/O.
 *
 * Một request ở chế độ thử mang header `x-vam-sandbox` tới PostgREST. DB (migration
 * 20261218090000_sandbox_guard.sql) thấy header đó thì chỉ cho ghi dữ liệu thử. Header chỉ
 * THU HẸP quyền: ai tự đặt cookie / header giả chỉ làm chính mình không ghi được dữ liệu thật.
 * Vì vậy quyết định "có gửi header không" dựa trên sự CÓ MẶT của cookie (fail-closed), không
 * cần kiểm chữ ký — chữ ký chỉ cần ở chỗ cấp quyền (vào chế độ, chọn mentor thử).
 */

export const SANDBOX_COOKIE = "vam_os_sandbox";
export const SANDBOX_HEADER = "x-vam-sandbox";

/**
 * Gắn header chế độ thử vào init của fetch. Không ở chế độ thử: giữ ĐÚNG hành vi cũ — trước
 * VAM00058 mọi client máy chủ (lib/supabase-server.ts, lib/admin-auth.ts) đã dùng
 * `fetch(input, { ...init, cache: "no-store" })`, nên "no-store" ở đây không phải thay đổi mới.
 */
export function withSandboxHeader(init: RequestInit | undefined, sandbox: boolean): RequestInit {
  const base: RequestInit = { ...init, cache: "no-store" };
  if (!sandbox) return base;
  const headers = new Headers(init?.headers);
  headers.set(SANDBOX_HEADER, "1");
  return { ...base, headers };
}

// ── Lớp 3: ẩn dữ liệu thử khỏi mọi câu ĐỌC khi không ở chế độ thử ─────────────
// Mọi màn admin / báo cáo / xuất file đọc qua PostgREST bằng client máy chủ, nên lọc ở cửa
// fetch là một chỗ chung: GET/HEAD vào bảng có khu thử được thêm `is_sandbox=eq.false`, và
// mỗi bảng nhúng trong `select=` (vd `matches(...)`, `mentor:people!fk(...)`) được thêm
// `<đường>.is_sandbox=eq.false`. Màn mới viết sau tự được lọc.
// Không lọc được: hàm RPC tự đọc bảng trong SQL — phải tự thêm `where not is_sandbox`.

const READ_METHODS = new Set(["GET", "HEAD"]);

type Embed = { path: string; table: string };

/** Tách các bảng nhúng trong tham số select của PostgREST, kèm đường (alias) để đặt bộ lọc. */
export function parseSelectEmbeds(select: string): Embed[] {
  const out: Embed[] = [];
  // Mỗi tầng ngoặc: tên đường + có nằm trong (hoặc là) nhúng spread không.
  const stack: { name: string; spread: boolean }[] = [];
  let token = "";
  for (const ch of select) {
    if (ch === "(") {
      // token dạng: [...][alias:]table[!hint][...]
      const trimmed = token.trim();
      const spread = trimmed.startsWith("...");
      const raw = trimmed.replace(/^\.\.\./, "");
      const colon = raw.indexOf(":");
      const alias = colon >= 0 ? raw.slice(0, colon) : null;
      const rest = colon >= 0 ? raw.slice(colon + 1) : raw;
      const table = rest.split("!")[0].trim();
      const name = (alias ?? table).trim();
      const insideSpread = spread || stack.some((level) => level.spread);
      stack.push({ name, spread: insideSpread });
      // "...bảng(...)" trải cột lên cha: không có đường riêng, và đường của mọi nhúng con bên
      // trong cũng không còn đúng (PostgREST trả 400). Không lọc gì từ tầng spread trở xuống.
      if (table && !insideSpread) out.push({ path: stack.map((level) => level.name).join("."), table });
      token = "";
    } else if (ch === ")") {
      stack.pop();
      token = "";
    } else if (ch === ",") {
      token = "";
    } else {
      token += ch;
    }
  }
  return out;
}

/**
 * Trả URL đã thêm bộ lọc ẩn dữ liệu thử. Không phải câu đọc REST, hoặc bảng không có khu thử
 * → trả nguyên URL. `capable` lấy từ DB (vam_sandbox_status), không chép tay.
 */
export function applySandboxReadFilter(url: string, method: string, capable: ReadonlySet<string>): string {
  if (capable.size === 0 || !READ_METHODS.has(method.toUpperCase())) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const match = parsed.pathname.match(/\/rest\/v1\/([^/]+)$/);
  if (!match || match[1] === "rpc") return url;
  const table = decodeURIComponent(match[1]);
  let changed = false;
  if (capable.has(table) && !parsed.searchParams.has("is_sandbox")) {
    parsed.searchParams.append("is_sandbox", "eq.false");
    changed = true;
  }
  for (const embed of parseSelectEmbeds(parsed.searchParams.get("select") ?? "")) {
    const key = `${embed.path}.is_sandbox`;
    if (capable.has(embed.table) && !parsed.searchParams.has(key)) {
      parsed.searchParams.append(key, "eq.false");
      changed = true;
    }
  }
  return changed ? parsed.toString() : url;
}

// ── Lớp 4: thư ở chế độ thử không tới người thật ─────────────────────────────
// Mọi thư đi qua `deliver` trong lib/email.ts (test quét mã khoá điều này). Ở chế độ thử,
// người nhận bị thay bằng hộp thư thử (biến môi trường VAM_SANDBOX_EMAIL_TO); chưa đặt biến
// thì KHÔNG gửi (ghi "skipped"). Thư xếp hàng cho cron gửi sau mang is_sandbox = true nên bộ
// lọc đọc (lớp 3) giấu chúng khỏi cron — chúng không bao giờ được gửi.

export const SANDBOX_EMAIL_ENV = "VAM_SANDBOX_EMAIL_TO";
export const SANDBOX_EMAIL_SKIP_REASON = "Chế độ thử: chưa đặt hộp thư nhận thư thử, không gửi.";

export type SandboxEmailRoute =
  | { send: true; to: string; subject: string }
  | { send: false; reason: string };

export function routeSandboxEmail(input: {
  sandbox: boolean;
  to: string;
  subject: string;
  redirectTo: string | null | undefined;
}): SandboxEmailRoute {
  if (!input.sandbox) return { send: true, to: input.to, subject: input.subject };
  const target = String(input.redirectTo ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(target)) return { send: false, reason: SANDBOX_EMAIL_SKIP_REASON };
  return { send: true, to: target, subject: `[THỬ] ${input.subject}` };
}
