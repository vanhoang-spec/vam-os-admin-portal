"use server";

import { redirect } from "next/navigation";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canUseMentorPreview } from "@/lib/mentor-preview-core";
import { grantSandboxTester, resetSandboxData, revokeSandboxTester } from "@/lib/sandbox";

/** Ba thao tác Quản trị → Khu thử. Chỉ admin / super_admin; quyền kiểm lại ở đây, không tin form. */
async function requireAdmin() {
  const admin = await getCurrentAdminUser().catch(() => null);
  if (!admin || !canUseMentorPreview(admin.role)) redirect("/admin/khu-thu?loi=" + encodeURIComponent("Chỉ Admin được thao tác."));
  return admin;
}

function done(error: string | null, ok: string): never {
  redirect("/admin/khu-thu?" + (error ? "loi=" + encodeURIComponent(error) : "ok=" + encodeURIComponent(ok)));
}

export async function grantSandboxTesterAction(formData: FormData) {
  const admin = await requireAdmin();
  const error = await grantSandboxTester({ email: String(formData.get("email") ?? ""), adminUserId: admin.id ?? null });
  done(error, "Đã cấp quyền khu thử.");
}

export async function revokeSandboxTesterAction(formData: FormData) {
  await requireAdmin();
  done(await revokeSandboxTester(String(formData.get("authUserId") ?? "")), "Đã thu hồi quyền khu thử.");
}

export async function resetSandboxDataAction() {
  await requireAdmin();
  done(await resetSandboxData(), "Đã đặt lại dữ liệu thử.");
}
