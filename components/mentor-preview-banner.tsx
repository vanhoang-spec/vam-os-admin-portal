import { MENTOR_PREVIEW_EXIT_PATH } from "@/lib/mentor-preview-core";

/**
 * Thanh báo "Xem như Mentor" (VAM00058). Luôn hiện khi cookie xem thử có mặt,
 * kể cả trên trang của ban tổ chức: lúc đó MỌI thao tác ghi đều bị chặn, và
 * người dùng phải biết vì sao. Nút thoát là form HTML thường (không phải server
 * action) gửi tới đường ghi duy nhất được lọt qua middleware.
 */
export function MentorPreviewBanner({ mentorName }: { mentorName: string | null }) {
  return (
    <div
      role="status"
      data-testid="mentor-preview-banner"
      className="sticky top-0 z-50 border-b border-amber-300 bg-amber-100 px-4 py-2 text-sm text-amber-900"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Đang xem thử như Mentor{mentorName ? `: ${mentorName}` : ""}.</strong> Chỉ đọc — mọi thao
          tác lưu, gửi thư, thông báo đều bị chặn.
        </span>
        <form action={MENTOR_PREVIEW_EXIT_PATH} method="post">
          <button
            type="submit"
            className="rounded-md border border-amber-400 bg-white px-3 py-1 text-sm font-medium text-amber-900 hover:bg-amber-50"
          >
            Thoát chế độ xem thử
          </button>
        </form>
      </div>
    </div>
  );
}
