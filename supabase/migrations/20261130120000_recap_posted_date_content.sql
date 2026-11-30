-- =============================================================================
-- VAM00042 — Upload recap hàng loạt bằng Excel: ngày đăng bài + nội dung bài đăng
-- =============================================================================
-- DÁN TRƯỚC KHI MERGE PR.
-- Mã của PR này chỉ đọc/ghi hai cột mới ở luồng "Tải lên file recap" (trang Tạo recap). Merge trước
-- khi dán thì luồng đó báo lỗi rõ ("chưa có cột posted_date/post_content") và KHÔNG ghi dòng nào;
-- các trang khác không đổi câu select nên vẫn chạy.
--
-- MỌI THAY ĐỔI LÀ CỘNG THÊM, cột nullable, không mặc định, không backfill:
--   1. mentoring_recaps.posted_date date — ngày đăng bài theo giờ Việt Nam (tháng tính recap,
--      xem lib/bulk-mail-recap-core.ts › recapPostedMonth). Dòng cũ để trống.
--   2. mentoring_recaps.post_content text — nội dung bài đăng trong file tải lên.
-- Không đổi CHECK, quyền, RLS, policy. Chạy lại lần hai vô hại.
-- =============================================================================

begin;

alter table public.mentoring_recaps add column if not exists posted_date date;
alter table public.mentoring_recaps add column if not exists post_content text;

comment on column public.mentoring_recaps.posted_date is 'Ngày đăng bài recap (giờ Việt Nam). VAM00042.';
comment on column public.mentoring_recaps.post_content is 'Nội dung bài đăng recap (từ file tải lên). VAM00042.';

do $vam_recap_posted_check$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'mentoring_recaps'
      and column_name = 'posted_date' and data_type = 'date' and is_nullable = 'YES'
  ) then
    raise exception 'SELF_CHECK_FAILED: thiếu cột mentoring_recaps.posted_date (date, nullable)';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'mentoring_recaps'
      and column_name = 'post_content' and data_type = 'text' and is_nullable = 'YES'
  ) then
    raise exception 'SELF_CHECK_FAILED: thiếu cột mentoring_recaps.post_content (text, nullable)';
  end if;
end
$vam_recap_posted_check$;

commit;
