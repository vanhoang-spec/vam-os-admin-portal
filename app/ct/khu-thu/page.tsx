import { redirect } from "next/navigation";
import { getCurrentSupabaseAuthUser } from "@/lib/admin-auth";
import { canUseSandbox, getActiveSandboxSession, getSandboxStatus } from "@/lib/sandbox";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  "khong-co-quyen": "Tài khoản này chưa được Admin cấp quyền dùng khu thử.",
  "chua-san-sang": "Khu thử chưa sẵn sàng. Nhờ Admin kiểm trang Quản trị → Khu thử.",
  "cau-hinh": "Máy chủ chưa cấu hình đủ để bật khu thử."
};

/**
 * Cửa vào khu thử cho người được cấp quyền (kể cả tài khoản Mentee). Trong khu thử, cổng hiển thị
 * như Mentor Thử; mọi thao tác lưu chỉ chạm dữ liệu thử, thư chỉ tới hộp thư thử.
 */
export default async function SandboxEntryPage(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = (await props.searchParams) ?? {};
  const authUser = await getCurrentSupabaseAuthUser();
  if (!authUser?.id) redirect("/login");
  const [allowed, status, active] = await Promise.all([canUseSandbox(authUser.id), getSandboxStatus(), getActiveSandboxSession()]);
  const errorKey = typeof searchParams.loi === "string" ? searchParams.loi : "";

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold text-slate-900">Khu thử vai Mentor</h1>
      <p className="text-sm text-slate-600">
        Thử mọi chức năng của Mentor trên một Mentor Thử với 3 Mentee Thử. Role thật của bạn không đổi. Mọi thao
        tác lưu chỉ chạm dữ liệu thử; thư chỉ gửi tới hộp thư thử của ban tổ chức; dữ liệu thử không hiện ở báo cáo.
      </p>
      {ERRORS[errorKey] ? <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{ERRORS[errorKey]}</p> : null}
      {active ? (
        <form action="/ct/khu-thu/thoat" method="post">
          <button type="submit" className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium">Thoát khu thử</button>
        </form>
      ) : !allowed ? (
        <p className="text-sm text-slate-600">Tài khoản này chưa được cấp quyền dùng khu thử.</p>
      ) : !status.ready ? (
        <p className="text-sm text-slate-600">Khu thử chưa sẵn sàng: {status.reason}</p>
      ) : (
        <form action="/ct/khu-thu/vao" method="post">
          <button type="submit" className="rounded-md bg-vam-green px-3 py-2 text-sm font-medium text-white">Vào khu thử</button>
        </form>
      )}
    </div>
  );
}
