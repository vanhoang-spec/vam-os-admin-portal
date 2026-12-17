import "server-only";

import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { getCurrentAdminUser, getCurrentSupabaseAuthUser } from "@/lib/admin-auth";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-server";
import {
  MENTOR_PREVIEW_COOKIE,
  MENTOR_PREVIEW_MAX_AGE_SECONDS,
  canUseMentorPreview,
  decodeMentorPreviewToken,
  encodeMentorPreviewToken,
  isUuid
} from "@/lib/mentor-preview-core";

/**
 * lib/mentor-preview.ts — đường có I/O của "Xem như Mentor" (VAM00058 đợt 1).
 *
 * Cookie chỉ mang mentor đang xem; nó KHÔNG cấp quyền. Mỗi lượt tải trang
 * kiểm lại: chữ ký đúng, chưa hết hạn, đúng tài khoản đã bật, và tài khoản đó
 * VẪN đang là admin / super_admin. Bất cứ bước nào hỏng → coi như không xem thử
 * (trang hiện như bình thường), còn chặn ghi ở middleware vẫn giữ nguyên vì nó
 * chỉ nhìn sự có mặt của cookie.
 */

function signer(): ((data: string) => string) | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) return null;
  return (data: string) => createHmac("sha256", `mentor-preview:${secret}`).update(data).digest("hex");
}

export type ActiveMentorPreview = {
  personId: string;
  adminUserId: string | null;
  expiresAt: number;
};

export async function getActiveMentorPreview(): Promise<ActiveMentorPreview | null> {
  try {
    const jar = await cookies();
    const raw = jar.get(MENTOR_PREVIEW_COOKIE)?.value;
    if (!raw) return null;
    const sign = signer();
    if (!sign) return null;
    const payload = decodeMentorPreviewToken(raw, sign, Date.now());
    if (!payload) return null;

    const authUser = await getCurrentSupabaseAuthUser();
    if (!authUser?.id || authUser.id !== payload.authUserId) return null;
    const admin = await getCurrentAdminUser();
    if (!admin || !canUseMentorPreview(admin.role)) return null;

    return { personId: payload.personId, adminUserId: admin.id ?? null, expiresAt: payload.exp };
  } catch {
    return null;
  }
}

/** Người này có tư cách mentor ở ít nhất một mùa không. Đọc hỏng → false. */
export async function isMentorPerson(personId: string): Promise<boolean> {
  if (!isUuid(personId)) return false;
  const client = getSupabaseServiceRoleClient();
  if (!client) return false;
  const { data, error } = await client
    .from("person_season_memberships")
    .select("person_id")
    .eq("person_id", personId)
    .eq("role", "mentor")
    .limit(1);
  if (error) return false;
  return (data ?? []).length > 0;
}

export type MentorPreviewOption = { personId: string; fullName: string };

/** Danh sách mentor để admin chọn. */
export async function listMentorPreviewOptions(): Promise<{ options: MentorPreviewOption[]; error: string | null }> {
  const client = getSupabaseServiceRoleClient();
  if (!client) return { options: [], error: "Chưa cấu hình kết nối máy chủ." };

  const { data: rows, error } = await client
    .from("person_season_memberships")
    .select("person_id")
    .eq("role", "mentor")
    .limit(5000);
  if (error) return { options: [], error: "Không đọc được danh sách mentor." };

  const ids = Array.from(new Set(((rows ?? []) as Array<{ person_id: string }>).map((row) => String(row.person_id))));
  if (ids.length === 0) return { options: [], error: null };

  const options: MentorPreviewOption[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data: people, error: peopleError } = await client
      .from("people")
      .select("id, full_name")
      .in("id", ids.slice(i, i + 200));
    if (peopleError) return { options: [], error: "Không đọc được tên mentor." };
    for (const person of (people ?? []) as Array<{ id: string; full_name: string | null }>) {
      options.push({ personId: String(person.id), fullName: String(person.full_name ?? "").trim() || "(chưa có tên)" });
    }
  }
  options.sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));
  return { options, error: null };
}

export function createMentorPreviewCookieValue(input: { personId: string; authUserId: string }): string | null {
  const sign = signer();
  if (!sign) return null;
  return encodeMentorPreviewToken(
    { personId: input.personId, authUserId: input.authUserId, exp: Date.now() + MENTOR_PREVIEW_MAX_AGE_SECONDS * 1000 },
    sign
  );
}

/** Nhật ký việc ADMIN vào / ra chế độ. Không ghi gì dưới danh nghĩa mentor. */
export async function writeMentorPreviewAudit(input: {
  adminUserId: string | null;
  actionType: "mentor_preview_start" | "mentor_preview_stop";
  personId: string | null;
}): Promise<boolean> {
  try {
    const client = getSupabaseServiceRoleClient();
    if (!client) return false;
    const { error } = await client.from("admin_audit_log").insert({
      actor_admin_user_id: input.adminUserId,
      action_type: input.actionType,
      target_admin_user_id: null,
      before_data: null,
      after_data: { mentor_person_id: input.personId }
    });
    if (error) {
      console.error("[mentor-preview] ghi nhật ký", { code: error.code, message: error.message });
      return false;
    }
    return true;
  } catch (error) {
    console.error("[mentor-preview] ghi nhật ký", { message: String(error) });
    return false;
  }
}
