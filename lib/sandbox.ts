import "server-only";

import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { getCurrentAdminUser, getCurrentSupabaseAuthUser } from "@/lib/admin-auth";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import { SANDBOX_COOKIE } from "@/lib/sandbox-core";
import {
  canUseMentorPreview,
  decodeMentorPreviewToken,
  encodeMentorPreviewToken,
  isUuid
} from "@/lib/mentor-preview-core";
import { evaluateSandboxStatus, type SandboxStatus } from "@/lib/sandbox-status-core";

/**
 * lib/sandbox.ts — đường có I/O của "Khu thử" (VAM00058 đợt 2, lớp 5).
 *
 * Cookie khu thử có hai vai:
 *  1. SỰ CÓ MẶT của nó làm mọi request gửi header x-vam-sandbox → DB chỉ cho ghi dữ liệu thử
 *     (lib/sandbox-fetch.ts). Phần này không cần chữ ký: cookie giả chỉ tự trói chính mình.
 *  2. NỘI DUNG (đã ký) nói tài khoản nào đang đóng vai mentor thử nào. Mỗi lượt tải trang kiểm
 *     lại: chữ ký, hạn, đúng tài khoản đã bật, tài khoản đó VẪN được quyền, khu thử VẪN sẵn sàng.
 */

export const SANDBOX_MAX_AGE_SECONDS = 4 * 60 * 60;

function signer(): ((data: string) => string) | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) return null;
  return (data: string) => createHmac("sha256", `sandbox:${secret}`).update(data).digest("hex");
}

export async function getSandboxStatus(): Promise<SandboxStatus> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return evaluateSandboxStatus(null);
  const { data, error } = await client.rpc("vam_sandbox_status");
  if (error) return evaluateSandboxStatus(null);
  return evaluateSandboxStatus(data);
}

/** Admin / super_admin, hoặc tài khoản đang có dòng sandbox_testers chưa thu hồi. Đọc hỏng → false. */
export async function canUseSandbox(authUserId: string): Promise<boolean> {
  try {
    const admin = await getCurrentAdminUser();
    if (admin && canUseMentorPreview(admin.role)) return true;
  } catch {
    // không phải admin, xét tiếp quyền được cấp
  }
  const client = getSupabaseServiceRoleClient();
  if (!client || !isUuid(authUserId)) return false;
  const { data, error } = await client
    .from("sandbox_testers")
    .select("auth_user_id")
    .eq("auth_user_id", authUserId)
    .is("revoked_at", null)
    .limit(1);
  if (error) return false;
  return (data ?? []).length > 0;
}

export function createSandboxCookieValue(input: { personId: string; authUserId: string }): string | null {
  const sign = signer();
  if (!sign) return null;
  return encodeMentorPreviewToken(
    { personId: input.personId, authUserId: input.authUserId, exp: Date.now() + SANDBOX_MAX_AGE_SECONDS * 1000 },
    sign
  );
}

export type ActiveSandboxSession = { personId: string; authUserId: string };

export async function getActiveSandboxSession(): Promise<ActiveSandboxSession | null> {
  try {
    const raw = (await cookies()).get(SANDBOX_COOKIE)?.value;
    if (!raw) return null;
    const sign = signer();
    if (!sign) return null;
    const payload = decodeMentorPreviewToken(raw, sign, Date.now());
    if (!payload) return null;
    const authUser = await getCurrentSupabaseAuthUser();
    if (!authUser?.id || authUser.id !== payload.authUserId) return null;
    const [allowed, status] = await Promise.all([canUseSandbox(authUser.id), getSandboxStatus()]);
    if (!allowed || !status.ready || status.mentorPersonId !== payload.personId) return null;
    return { personId: payload.personId, authUserId: authUser.id };
  } catch {
    return null;
  }
}

export type SandboxTester = { authUserId: string; fullName: string; grantedAt: string };

export async function listSandboxTesters(): Promise<{ testers: SandboxTester[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { testers: [], error: "Chưa cấu hình kết nối máy chủ." };
  const { data, error } = await client
    .from("sandbox_testers")
    .select("auth_user_id, granted_at, person:people(full_name)")
    .is("revoked_at", null)
    .order("granted_at", { ascending: false });
  if (error) return { testers: [], error: "Không đọc được danh sách người thử (đã áp migration chưa?)." };
  const rows = (data ?? []) as unknown as Array<{ auth_user_id: string; granted_at: string; person: { full_name: string | null } | null }>;
  return {
    testers: rows.map((row) => ({
      authUserId: String(row.auth_user_id),
      fullName: String(row.person?.full_name ?? "").trim() || "(chưa có tên)",
      grantedAt: String(row.granted_at)
    })),
    error: null
  };
}

/** Cấp quyền theo email của tài khoản participant đã nối (bảng account_person_auth_links). */
export async function grantSandboxTester(input: { email: string; adminUserId: string | null }): Promise<string | null> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return "Chưa cấu hình kết nối máy chủ.";
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Email không hợp lệ.";
  const { data: people, error: peopleError } = await client.from("people").select("id").eq("email_primary", email).limit(2);
  if (peopleError) return "Không đọc được danh bạ.";
  if ((people ?? []).length !== 1) return "Không tìm thấy đúng một người có email này.";
  const personId = String((people as Array<{ id: string }>)[0].id);
  const { data: links, error: linkError } = await client
    .from("account_person_auth_links")
    .select("auth_user_id")
    .eq("person_id", personId)
    .eq("status", "active")
    .limit(2);
  if (linkError) return "Không đọc được tài khoản.";
  if ((links ?? []).length !== 1) return "Người này chưa có (đúng một) tài khoản đăng nhập đang hoạt động.";
  const authUserId = String((links as Array<{ auth_user_id: string }>)[0].auth_user_id);
  const { error } = await client.from("sandbox_testers").upsert(
    { auth_user_id: authUserId, person_id: personId, granted_by_admin_user_id: input.adminUserId, granted_at: new Date().toISOString(), revoked_at: null },
    { onConflict: "auth_user_id" }
  );
  return error ? "Không lưu được quyền thử." : null;
}

export async function revokeSandboxTester(authUserId: string): Promise<string | null> {
  const client = getSupabaseServiceRoleClient();
  if (!client || !isUuid(authUserId)) return "Yêu cầu không hợp lệ.";
  const { error } = await client
    .from("sandbox_testers")
    .update({ revoked_at: new Date().toISOString() })
    .eq("auth_user_id", authUserId);
  return error ? "Không thu hồi được." : null;
}

/** Xoá mọi dữ liệu thử rồi tạo lại bộ mặc định (1 mentor thử, 3 mentee thử, 3 cặp). */
export async function resetSandboxData(): Promise<string | null> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return "Chưa cấu hình kết nối máy chủ.";
  const { error } = await client.rpc("vam_sandbox_reset");
  return error ? "Không đặt lại được dữ liệu thử." : null;
}
