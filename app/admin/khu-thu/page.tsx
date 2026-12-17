import { Card, ErrorBox, PageHeader } from "@/components/ui";
import { grantSandboxTesterAction, resetSandboxDataAction, revokeSandboxTesterAction } from "@/app/actions/sandbox";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canUseMentorPreview } from "@/lib/mentor-preview-core";
import { getSandboxStatus, listSandboxTesters } from "@/lib/sandbox";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * VAM00058 đợt 2 — Quản trị khu thử: tình trạng các lớp, cấp / thu quyền cho tài khoản (kể cả
 * Mentee), đặt lại dữ liệu thử.
 */
export default async function SandboxAdminPage(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = (await props.searchParams) ?? {};
  const admin = await getCurrentAdminUser();
  if (!canUseMentorPreview(admin?.role)) {
    return (
      <>
        <PageHeader title="Khu thử" />
        <ErrorBox message="Bạn cần quyền admin hoặc super_admin để dùng trang này." />
      </>
    );
  }
  const [status, { testers, error }] = await Promise.all([getSandboxStatus(), listSandboxTesters()]);
  const flashError = typeof searchParams.loi === "string" ? searchParams.loi : null;
  const flashOk = typeof searchParams.ok === "string" ? searchParams.ok : null;

  return (
    <>
      <PageHeader
        title="Khu thử vai Mentor"
        description="Người được cấp quyền đóng vai Mentor Thử trên production. Ghi chỉ chạm dữ liệu thử (DB chặn), dữ liệu thử ẩn khỏi mọi màn đọc, thư chỉ tới hộp thư thử (biến VAM_SANDBOX_EMAIL_TO; chưa đặt thì không gửi)."
      />
      {flashError ? <ErrorBox message={flashError} /> : null}
      {flashOk ? <p className="mb-4 rounded-md bg-vam-mint p-3 text-sm text-vam-ink">{flashOk}</p> : null}
      <Card className="mb-4">
        <p className="text-sm">
          Tình trạng: <strong>{status.ready ? "Sẵn sàng" : "Chưa bật"}</strong>
          {status.reason ? ` — ${status.reason}` : ""} · {status.capableCount} bảng có khu thử.
        </p>
        <form action={resetSandboxDataAction} className="mt-3">
          <button type="submit" className="rounded-md border border-vam-line bg-white px-3 py-2 text-sm font-medium">
            Đặt lại dữ liệu thử
          </button>
        </form>
        <p className="mt-2 text-xs text-slate-500">Xoá mọi dữ liệu thử rồi tạo lại 1 Mentor Thử + 3 Mentee Thử + 3 cặp ghép. Không chạm dữ liệu thật.</p>
        <form action="/ct/khu-thu" method="get" className="mt-3">
          <button type="submit" className="rounded-md bg-vam-green px-3 py-2 text-sm font-medium text-white">Mở cửa vào khu thử</button>
        </form>
      </Card>
      <Card>
        <h2 className="mb-2 text-base font-semibold">Tài khoản được thử</h2>
        <form action={grantSandboxTesterAction} className="mb-3 flex flex-wrap gap-2">
          <input name="email" type="email" required placeholder="Email tài khoản (vd Mentee)" className="min-w-64 rounded-md border border-vam-line px-3 py-2 text-sm" />
          <button type="submit" className="rounded-md bg-vam-green px-3 py-2 text-sm font-medium text-white">Cấp quyền</button>
        </form>
        {error ? <ErrorBox message={error} /> : null}
        {testers.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa cấp cho ai. Admin tự có quyền.</p>
        ) : (
          <ul className="divide-y divide-vam-line text-sm">
            {testers.map((tester) => (
              <li key={tester.authUserId} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {tester.fullName} · cấp lúc {formatDateTime(tester.grantedAt)}
                </span>
                <form action={revokeSandboxTesterAction}>
                  <input type="hidden" name="authUserId" value={tester.authUserId} />
                  <button type="submit" className="text-sm text-red-700 hover:underline">Thu hồi</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
