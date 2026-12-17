/**
 * lib/mentor-preview-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * "Xem như Mentor" (VAM00058 đợt 1) — phần quyết định, không I/O, chạy được ở
 * Edge (middleware) lẫn Node.
 *
 * CHẾ ĐỘ CHỈ ĐỌC. Chặn ghi nằm ở MỘT chỗ: middleware gọi `isMentorPreviewBlockedWrite`
 * cho MỌI request đi qua nó. Server action của Next là POST, API ghi là
 * POST/PUT/PATCH/DELETE — nên khi cookie xem thử có mặt, mọi phương thức khác
 * GET/HEAD/OPTIONS đều bị trả 403, trừ đúng đường thoát chế độ. Chức năng Mentor
 * làm sau này tự được chặn mà không phải nhớ gì.
 *
 * Fail-closed: chỉ cần CÓ cookie (kể cả giả, hỏng, hết hạn) là chặn ghi. Cookie
 * giả chỉ làm chính người đặt nó không ghi được — không mở thêm quyền nào.
 */

export const MENTOR_PREVIEW_COOKIE = "vam_os_mentor_preview";

/** Thời gian sống của một lượt xem thử. */
export const MENTOR_PREVIEW_MAX_AGE_SECONDS = 2 * 60 * 60;

export const MENTOR_PREVIEW_BLOCKED_MESSAGE = "Đang ở chế độ xem thử, không lưu.";

/** Đường duy nhất được ghi khi đang xem thử: thoát chế độ (xoá cookie + nhật ký). */
export const MENTOR_PREVIEW_EXIT_PATH = "/api/mentor-preview/exit";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

export function isMentorPreviewBlockedWrite(input: {
  hasPreviewCookie: boolean;
  method: string;
  pathname: string;
}): boolean {
  if (!input.hasPreviewCookie) return false;
  if (READ_METHODS.has(String(input.method ?? "").toUpperCase())) return false;
  return normalizePath(input.pathname) !== MENTOR_PREVIEW_EXIT_PATH;
}

/** Chỉ Admin (admin / super_admin) được vào chế độ. Mentee, core team… thì không. */
export function canUseMentorPreview(role: string | null | undefined): boolean {
  return role === "admin" || role === "super_admin";
}

// ── Token ký ────────────────────────────────────────────────────────────────
// Dạng: base64url(JSON payload) + "." + chữ ký HMAC (hex). Hàm ký được tiêm vào
// để phần này không phụ thuộc node:crypto.

export type MentorPreviewPayload = {
  /** Người mentor đang được xem. */
  personId: string;
  /** Tài khoản Supabase của admin đã bật — cookie không dùng được cho người khác. */
  authUserId: string;
  /** Hết hạn, mili giây. */
  exp: number;
};

type Signer = (data: string) => string;

function toBase64Url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

function fromBase64Url(text: string): string {
  return Buffer.from(text, "base64url").toString("utf8");
}

export function encodeMentorPreviewToken(payload: MentorPreviewPayload, sign: Signer): string {
  const body = toBase64Url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function decodeMentorPreviewToken(
  token: string | null | undefined,
  sign: Signer,
  now: number
): MentorPreviewPayload | null {
  const raw = String(token ?? "");
  const dot = raw.indexOf(".");
  if (dot <= 0 || dot !== raw.lastIndexOf(".")) return null;
  const body = raw.slice(0, dot);
  const signature = raw.slice(dot + 1);
  if (!signature || !safeEqual(sign(body), signature)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(body));
  } catch {
    return null;
  }
  const value = parsed as Partial<MentorPreviewPayload> | null;
  if (!value || !isUuid(value.personId) || typeof value.authUserId !== "string" || !value.authUserId) return null;
  if (typeof value.exp !== "number" || !Number.isFinite(value.exp) || value.exp <= now) return null;
  return { personId: value.personId, authUserId: value.authUserId, exp: value.exp };
}
