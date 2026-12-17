/**
 * Thanh báo khu thử (VAM00058 đợt 2). Hiện khi cookie khu thử có mặt, cả trên trang ban tổ chức:
 * lúc đó DB chỉ cho ghi dữ liệu thử, người dùng phải biết vì sao thao tác thật bị từ chối.
 * Nút thoát là form HTML thường tới route chỉ xoá cookie.
 */
export function SandboxBanner({ active }: { active: boolean }) {
  return (
    <div role="status" data-testid="sandbox-banner" className="sticky top-0 z-50 border-b border-sky-300 bg-sky-100 px-4 py-2 text-sm text-sky-900">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Đang ở khu thử{active ? " — vai Mentor Thử" : ""}.</strong> Chỉ lưu được dữ liệu thử; thư chỉ tới
          hộp thư thử; dữ liệu thử không hiện ở báo cáo.
        </span>
        <form action="/ct/khu-thu/thoat" method="post">
          <button type="submit" className="rounded-md border border-sky-400 bg-white px-3 py-1 text-sm font-medium text-sky-900 hover:bg-sky-50">
            Thoát khu thử
          </button>
        </form>
      </div>
    </div>
  );
}
