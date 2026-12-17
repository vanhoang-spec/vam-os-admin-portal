import { ErrorBox, PageHeader } from "@/components/ui";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { canUseMentorPreview } from "@/lib/mentor-preview-core";
import { listMentorPreviewOptions } from "@/lib/mentor-preview";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  "khong-phai-mentor": "Người được chọn không phải mentor.",
  "cau-hinh": "Máy chủ chưa cấu hình đủ để bật chế độ này.",
  "nhat-ky": "Không ghi được nhật ký nên chưa bật chế độ xem thử (có thể migration nhật ký chưa được áp)."
};

/**
 * VAM00058 đợt 1 — Admin chọn một mentor để xem cổng Mentor như họ thấy.
 * CHỈ ĐỌC: mọi thao tác ghi bị middleware chặn trong suốt lượt xem.
 */
export default async function MentorPreviewPickerPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = (await props.searchParams) ?? {};
  const adminUser = await getCurrentAdminUser();
  if (!canUseMentorPreview(adminUser?.role)) {
    return (
      <>
        <PageHeader title="Xem như Mentor" description="Xem cổng Mentor đúng như một mentor thấy, chỉ đọc." />
        <ErrorBox message="Bạn cần quyền admin hoặc super_admin để dùng trang này." />
      </>
    );
  }

  const { options, error } = await listMentorPreviewOptions();
  const errorKey = typeof searchParams.loi === "string" ? searchParams.loi : "";

  return (
    <>
      <PageHeader
        title="Xem như Mentor"
        description="Chọn một mentor để xem cổng Mentor đúng như họ thấy. Chế độ CHỈ ĐỌC: không lưu, không gửi thư, không thông báo. Việc vào / ra chế độ được ghi nhật ký."
      />
      {error ? <ErrorBox message={error} /> : null}
      {ERRORS[errorKey] ? <ErrorBox message={ERRORS[errorKey]} /> : null}
      <form action="/api/mentor-preview" method="post" className="flex max-w-xl flex-col gap-3 rounded-lg border border-vam-line bg-white p-5">
        <label htmlFor="mentor-preview-person" className="text-sm font-medium text-vam-ink">
          Mentor
        </label>
        <select id="mentor-preview-person" name="personId" required className="rounded-md border border-vam-line px-3 py-2 text-sm">
          <option value="">— Chọn mentor —</option>
          {options.map((option) => (
            <option key={option.personId} value={option.personId}>
              {option.fullName}
            </option>
          ))}
        </select>
        <button type="submit" className="self-start rounded-md bg-vam-green px-4 py-2 text-sm font-medium text-white hover:opacity-90">
          Bắt đầu xem thử
        </button>
      </form>
    </>
  );
}
