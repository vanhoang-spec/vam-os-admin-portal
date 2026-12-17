import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { PreviewEnvironmentBanner } from "@/components/preview-environment-banner";
import { ParticipantShell } from "@/components/participant-shell";
import { getParticipantDisplayName, getPersonDisplayName } from "@/lib/participant-person";
import { MentorPreviewBanner } from "@/components/mentor-preview-banner";
import { MENTOR_PREVIEW_COOKIE } from "@/lib/mentor-preview-core";
import { getActiveSandboxSession } from "@/lib/sandbox";
import { SANDBOX_COOKIE } from "@/lib/sandbox-core";
import { SandboxBanner } from "@/components/sandbox-banner";
import { getActiveMentorPreview } from "@/lib/mentor-preview";

export const metadata: Metadata = {
  title: "VAM OS",
  description: "Cổng quản trị nội bộ cho Vietnam Alumni Mentoring"
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const publicRoute = requestHeaders.get("x-vam-public-route");
  if (
    publicRoute === "register" ||
    publicRoute === "checkin" ||
    // Vé cá nhân: người mở là người dự sự kiện, trên một điện thoại chưa đăng
    // nhập. Thiếu dòng này, /ve/<mã> rơi xuống AppShell và hiện "Cần đăng nhập"
    // thay cho tấm vé (13/09/2026) — dù middleware đã gắn nhãn "ticket" từ trước.
    publicRoute === "ticket" ||
    // Phiếu khảo sát cuối buổi, mở từ mã QR trong hội trường.
    publicRoute === "survey" ||
    // Trang đặt lịch phỏng vấn của mentor mới — mã riêng trong thư mời.
    publicRoute === "interview_booking" ||
    // Trang chọn ca phỏng vấn của ứng viên mentee — mã riêng trong thư báo kết
    // quả vòng đơn. Cùng loại với dòng trên: người mở chưa có tài khoản nào.
    publicRoute === "mentee_session_booking" ||
    // Trang mentor chọn mentee ở Vòng 2 — mã riêng trong thư mời.
    publicRoute === "mentor_mentee_pick" ||
    // Trang Support team xác nhận tham gia mentee (đặc cách) — mã riêng trong thư mời.
    publicRoute === "mentee_exemption_confirm" ||
    // Hồ sơ người đồng hành gửi kèm thư kết quả ghép cặp — mã riêng trong thư.
    publicRoute === "match_profile" ||
    // Tài liệu công khai (Handbook) — file PDF, không phải trang; nhãn có mặt để khung không bao giờ đọc tài khoản admin.
    publicRoute === "document" ||
    // Form tùy chỉnh công khai (/f/<mã>) — người điền không có tài khoản nào.
    publicRoute === "custom_form" ||
    // Hai link Báo ban tổ chức — Mentoring issue: người điền là mentor/mentee không có tài khoản.
    publicRoute === "mentoring_issue" ||
    publicRoute === "renewal" ||
    publicRoute === "blog"
  ) {
    return (
      <html lang="vi">
        <body><PreviewEnvironmentBanner />{children}</body>
      </html>
    );
  }

  // Mentor và mentee dùng khung riêng, không phải khung của ban tổ chức.
  //
  // Dấu này do middleware đặt TỪ ĐƯỜNG DẪN — không bao giờ đọc từ đầu vào của
  // client. Nhận nó từ ngoài vào nghĩa là để người ta tự chọn khung của mình,
  // và một người có thể yêu cầu khung participant trên một đường của ban tổ
  // chức. Khung không cấp quyền, nhưng nó quyết định thanh điều hướng nào hiện
  // ra, và đó đã là một chỉ dẫn sai.
  if (requestHeaders.get("x-vam-participant-route") === "1") {
    // Admin đang "Xem như Mentor": khung hiện tên mentor đang được xem, kèm thanh báo.
    const sandbox = await getActiveSandboxSession();
    const preview = sandbox ? null : await getActiveMentorPreview();
    const shownPersonId = sandbox?.personId ?? preview?.personId ?? null;
    const displayName = shownPersonId ? await getPersonDisplayName(shownPersonId) : await getParticipantDisplayName();
    const hasPreviewCookie = (await cookies()).has(MENTOR_PREVIEW_COOKIE);
    const hasSandboxCookie = (await cookies()).has(SANDBOX_COOKIE);
    return (
      <html lang="vi">
        <body>
          {hasSandboxCookie ? <SandboxBanner active={Boolean(sandbox)} /> : null}
          {hasPreviewCookie ? <MentorPreviewBanner mentorName={preview ? displayName : null} /> : null}
          <ParticipantShell displayName={displayName} hideLogout={hasPreviewCookie}>{children}</ParticipantShell>
        </body>
      </html>
    );
  }

  // No silent fallback. If getCurrentAdminUser() throws (env mis-config,
  // DB error, mis-linked admin_users row), we let the error propagate to
  // Next.js so the failure is loudly visible instead of demoting every
  // visitor to a viewer-equivalent UI. The earlier swallowing try/catch
  // here was the exact reason core_team users were rendering as "Viewer"
  // even though server-side resolution succeeded — the throw from the
  // resolver was caught here and replaced with `null`.
  //
  // The only re-raise we used to honor was Next.js's "Dynamic server
  // usage" sentinel, but `getCurrentAdminUser` always reads cookies, so
  // the layout is dynamic by construction and that sentinel never fires.
  const adminUser = await getCurrentAdminUser();

  return (
    <html lang="vi">
      <body>
        <PreviewEnvironmentBanner />
        {(await cookies()).has(MENTOR_PREVIEW_COOKIE) ? <MentorPreviewBanner mentorName={null} /> : null}
        {(await cookies()).has(SANDBOX_COOKIE) ? <SandboxBanner active={false} /> : null}
        <AppShell adminUser={adminUser}>{children}</AppShell>
      </body>
    </html>
  );
}
