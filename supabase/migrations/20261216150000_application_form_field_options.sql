-- VAM00055: admin sửa / thêm / ẩn / đổi thứ tự lựa chọn trả lời của câu có sẵn trên
-- /apply/mentor, /apply/mentee. Chỉ cộng thêm một bảng mới; không chạm applications.
--
-- Mỗi dòng = danh sách lựa chọn đầy đủ của một câu, theo thứ tự hiện:
--   [{ "value": "<mã>", "label": "<chữ>", "hidden": true? }, ...]
-- Không có dòng = lựa chọn mặc định trong mã nguồn. Đơn đã nộp lưu MÃ lựa chọn, nên sửa
-- chữ / ẩn ở đây không đổi câu trả lời cũ. Mã đi kèm kiểm ở server
-- (lib/application-form-option-edits-core.ts), không tin form gửi lên.
--
-- Mã chạy được khi CHƯA áp migration này: đọc bảng hỏng thì form giữ lựa chọn mặc định.

begin;

set local lock_timeout = '10s';

do $preflight$
begin
  if to_regclass('public.intake_batches') is null then
    raise exception 'PREREQ_MISSING: cần bảng public.intake_batches';
  end if;
  if to_regclass('public.admin_users') is null then
    raise exception 'PREREQ_MISSING: cần bảng public.admin_users';
  end if;
end;
$preflight$;

create table if not exists public.application_form_field_options (
  intake_batch_id uuid not null references public.intake_batches(id),
  role            text not null,
  field_key       text not null,
  options         jsonb not null,
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.admin_users(id),
  primary key (intake_batch_id, role, field_key),
  constraint application_form_field_options_role_check check (role in ('mentor', 'mentee')),
  constraint application_form_field_options_options_check
    check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 1 and 60)
);

comment on table public.application_form_field_options is
  'VAM00055: lựa chọn trả lời đã sửa của câu có sẵn trên /apply/mentor, /apply/mentee theo đợt tuyển. Không có dòng = lựa chọn mặc định trong mã.';

alter table public.application_form_field_options enable row level security;

revoke all on public.application_form_field_options from public;
revoke all on public.application_form_field_options from anon;
revoke all on public.application_form_field_options from authenticated;

do $selfcheck$
begin
  if to_regclass('public.application_form_field_options') is null then
    raise exception 'SELFCHECK: chưa tạo được application_form_field_options';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.application_form_field_options'::regclass) then
    raise exception 'SELFCHECK: application_form_field_options chưa bật RLS';
  end if;
  if has_table_privilege('anon', 'public.application_form_field_options', 'select') then
    raise exception 'SELFCHECK: anon vẫn đọc được application_form_field_options';
  end if;
  if has_table_privilege('authenticated', 'public.application_form_field_options', 'insert') then
    raise exception 'SELFCHECK: authenticated vẫn ghi được application_form_field_options';
  end if;
end;
$selfcheck$;

commit;
