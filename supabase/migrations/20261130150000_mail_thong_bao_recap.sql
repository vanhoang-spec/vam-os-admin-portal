-- =============================================================================
-- VAM00044 — Mail thông báo recap: chốt số liệu recap của từng người nhận vào lô
-- =============================================================================
-- DÁN TRƯỚC KHI MERGE PR. Cần 20261120150000 đã chạy trước. Cùng đợt cần 20261130120000 (posted_date).
-- Chưa dán: mọi luồng mail đang chạy không đổi (mã chỉ đọc/ghi cột mới ở lô mentee_recap_notice);
-- chỉ nút "Bắt đầu gửi" của mail thông báo recap báo lỗi rõ và không mở lô.
--
-- MỌI THAY ĐỔI LÀ CỘNG THÊM, không bảng mới, không đổi quyền / RLS / policy; chạy lại vô hại:
--   1. email_batches_audience_check: NỐI 'mentee_recap_notice'.
--   2. email_batch_recipients.merge_values jsonb (nullable): {so_recap, tu_ngay, den_ngay}. Số liệu
--      chốt lúc mở lô, nên "Gửi tiếp" không lệch khi có recap đăng thêm giữa hai lần bấm.
--   3. Trigger chốt danh sách: nhận lô nhóm mới; nhóm mới BẮT BUỘC có merge_values, nhóm khác không có.
-- =============================================================================

begin;

do $vam00044_prereq$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'email_batch_recipients' and column_name = 'cc_emails'
  ) then
    raise exception 'PREREQ_MISSING: cần migration 20261120150000';
  end if;
end;
$vam00044_prereq$;

do $vam00044_widen$
declare
  existing text;
  rebuilt  text;
begin
  select pg_get_constraintdef(c.oid)
    into existing
  from pg_constraint c
  where c.conrelid = 'public.email_batches'::regclass
    and c.conname = 'email_batches_audience_check';

  if existing is null then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: không tìm thấy email_batches_audience_check';
  end if;
  if position('''mentee_no_recap_month''' in existing) = 0 then
    raise exception 'PREREQ_MISSING: email_batches_audience_check chưa có mentee_no_recap_month (migration 20261120150000)';
  end if;
  if position('''mentee_recap_notice''' in existing) > 0 then
    return;
  end if;

  rebuilt := regexp_replace(existing, '(\]\)+)$', ', ''mentee_recap_notice''::text\1');
  if rebuilt = existing then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: email_batches_audience_check có dạng lạ, không nới được: %', existing;
  end if;
  execute 'alter table public.email_batches drop constraint email_batches_audience_check';
  execute 'alter table public.email_batches add constraint email_batches_audience_check '
       || replace(rebuilt, 'CHECK ', 'check ');
end;
$vam00044_widen$;

alter table public.email_batch_recipients add column if not exists merge_values jsonb;

comment on column public.email_batch_recipients.merge_values is
  'Số liệu mail thông báo recap (VAM00044) chốt lúc mở lô: {so_recap, tu_ngay, den_ngay}. Null với mọi nhóm khác.';

do $vam00044_values_check$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.email_batch_recipients'::regclass
      and conname = 'email_batch_recipients_merge_values_check'
  ) then
    -- coalesce: CHECK cho qua khi biểu thức ra NULL, mà thiếu khoá thì ->> là NULL.
    alter table public.email_batch_recipients
      add constraint email_batch_recipients_merge_values_check check (
        merge_values is null
        or coalesce(
          jsonb_typeof(merge_values) = 'object'
          and jsonb_typeof(merge_values -> 'so_recap') = 'number'
          and (merge_values ->> 'so_recap') ~ '^[0-9]+$'
          and (merge_values ->> 'tu_ngay') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          and (merge_values ->> 'den_ngay') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          and (merge_values ->> 'tu_ngay') <= (merge_values ->> 'den_ngay'),
          false)
      );
  end if;
end;
$vam00044_values_check$;

create or replace function public.email_batch_recipients_require_custom()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $email_batch_recipients_require_custom$
declare
  batch_audience text;
begin
  select b.audience into batch_audience from public.email_batches b where b.id = new.batch_id;
  if batch_audience is null
     or batch_audience not in ('custom', 'mentee_no_recap_month', 'mentee_recap_notice') then
    raise exception 'email_batch_recipients chỉ nhận dòng của lô nhóm custom, mentee_no_recap_month hoặc mentee_recap_notice';
  end if;
  if (batch_audience = 'mentee_recap_notice') <> (new.merge_values is not null) then
    raise exception 'merge_values bắt buộc với lô mentee_recap_notice và phải trống với lô khác';
  end if;
  return new;
end;
$email_batch_recipients_require_custom$;

revoke all on function public.email_batch_recipients_require_custom() from public, anon, authenticated;

do $vam00044_contract$
declare
  def    text;
  v      text;
  leaked text;
begin
  select pg_get_constraintdef(c.oid) into def
  from pg_constraint c
  where c.conrelid = 'public.email_batches'::regclass and c.conname = 'email_batches_audience_check';
  foreach v in array array['mentee', 'mentor', 'both', 'staff', 'returning_mentor', 'event',
                           'mentee_cv_rejected', 'mentee_invite_withdrawn', 'mentee_interview_rejected',
                           'custom', 'mentee_no_recap_month', 'mentee_recap_notice'] loop
    if position(quote_literal(v) in coalesce(def, '')) = 0 then
      raise exception 'SCHEMA_CONTRACT_VIOLATION: email_batches_audience_check thiếu %', v;
    end if;
  end loop;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'email_batch_recipients'
      and column_name = 'merge_values' and data_type = 'jsonb' and is_nullable = 'YES'
  ) or not exists (
    select 1 from pg_constraint
    where conrelid = 'public.email_batch_recipients'::regclass and conname = 'email_batch_recipients_merge_values_check'
  ) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu email_batch_recipients.merge_values hoặc ràng buộc của nó';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.email_batch_recipients'::regclass
      and tgname = 'email_batch_recipients_require_custom' and not tgisinternal
  ) or position('mentee_recap_notice' in pg_get_functiondef('public.email_batch_recipients_require_custom()'::regprocedure)) = 0 then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: trigger chốt danh sách chưa nhận lô mentee_recap_notice';
  end if;
  select string_agg(format('%s:%s', grantee, privilege_type), ', ') into leaked
  from information_schema.role_table_grants
  where table_schema = 'public' and table_name in ('email_batches', 'email_batch_recipients')
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if leaked is not null then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: quyền lọt ra ngoài: %', leaked;
  end if;
end;
$vam00044_contract$;

notify pgrst, 'reload schema';

commit;
