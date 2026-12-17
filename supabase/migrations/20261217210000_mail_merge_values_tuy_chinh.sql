-- =============================================================================
-- VAM00057 đợt 2 — lô "Danh sách tùy chỉnh" (audience custom) chốt được dữ liệu thêm cho thư:
--   merge_values = { "tu_file": { ô: giá trị, … }, "ho_so": "<uuid people>" }  (một hoặc cả hai khoá)
--   tu_file: giá trị các cột Excel đã ánh xạ vào ô điền (xưng hô, giới tính, tên tổ chức, tên Event…);
--   ho_so:   hồ sơ khớp CHẮC theo email lúc mở lô, để "Gửi tiếp" đọc mã / giới tính đúng hồ sơ đó.
--
-- CHỈ NỚI, không xoá / sửa dòng nào, chạy lại vô hại:
--   1. Ràng buộc email_batch_recipients_merge_values_check: giữ NGUYÊN nhánh số liệu recap (VAM00044 /
--      VAM00056), thêm nhánh dạng tùy chỉnh ở trên.
--   2. Trigger chốt danh sách: lô mentee_recap_notice vẫn BẮT BUỘC có số liệu recap (và chỉ dạng đó);
--      lô custom được trống (như cũ) hoặc mang dạng tùy chỉnh; mọi lô khác vẫn phải trống.
--   3. Hàm email_custom_merge_values_enabled(): mã ứng dụng hỏi để biết đã áp migration chưa
--      (chưa áp thì tắt ánh xạ, gửi như cũ).
-- =============================================================================

begin;

do $vam00057_prereq$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.email_batch_recipients'::regclass
      and conname = 'email_batch_recipients_merge_values_check'
  ) then
    raise exception 'PREREQ_MISSING: cần migration 20261130150000';
  end if;
end;
$vam00057_prereq$;

-- Dạng tùy chỉnh: chỉ khoá tu_file / ho_so; tu_file là object tối đa 10 ô, tên ô [a-z0-9_], giá trị
-- chuỗi ≤ 200 ký tự, không mang < > { }; ho_so là uuid. Không dùng được truy vấn con trong CHECK, nên
-- kiểm bằng hàm IMMUTABLE.
create or replace function public.email_merge_values_tuy_chinh_hop_le(v jsonb)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $email_merge_values_tuy_chinh_hop_le$
declare
  k text;
  val jsonb;
  n int := 0;
begin
  if v is null or jsonb_typeof(v) <> 'object' or v = '{}'::jsonb then
    return false;
  end if;
  if (v - 'tu_file' - 'ho_so') <> '{}'::jsonb then
    return false;
  end if;
  if v ? 'ho_so' and (jsonb_typeof(v -> 'ho_so') <> 'string'
      or (v ->> 'ho_so') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    return false;
  end if;
  if v ? 'tu_file' then
    if jsonb_typeof(v -> 'tu_file') <> 'object' or (v -> 'tu_file') = '{}'::jsonb then
      return false;
    end if;
    for k, val in select * from jsonb_each(v -> 'tu_file') loop
      n := n + 1;
      if n > 10 or k !~ '^[a-z0-9_]{1,40}$' or jsonb_typeof(val) <> 'string'
         or length(val #>> '{}') > 200 or (val #>> '{}') ~ '[<>{}]' then
        return false;
      end if;
    end loop;
  end if;
  return true;
end;
$email_merge_values_tuy_chinh_hop_le$;

revoke all on function public.email_merge_values_tuy_chinh_hop_le(jsonb) from public, anon, authenticated;

-- Thay ràng buộc bằng bản RỘNG HƠN: nhánh recap chép nguyên văn từ 20261130150000. Mọi dòng đang có
-- (null hoặc số liệu recap) thoả bản mới, nên không dòng nào bị đụng tới.
alter table public.email_batch_recipients drop constraint if exists email_batch_recipients_merge_values_check;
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
    or public.email_merge_values_tuy_chinh_hop_le(merge_values)
  );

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
  if batch_audience = 'mentee_recap_notice' then
    -- Như cũ: bắt buộc số liệu recap; dạng tùy chỉnh không thay được số liệu.
    if new.merge_values is null or not (new.merge_values ? 'so_recap') then
      raise exception 'merge_values bắt buộc với lô mentee_recap_notice và phải trống với lô khác';
    end if;
  elsif batch_audience = 'custom' then
    if new.merge_values is not null and not public.email_merge_values_tuy_chinh_hop_le(new.merge_values) then
      raise exception 'merge_values của lô custom chỉ nhận dạng {tu_file, ho_so}';
    end if;
  elsif new.merge_values is not null then
    raise exception 'merge_values bắt buộc với lô mentee_recap_notice và phải trống với lô khác';
  end if;
  return new;
end;
$email_batch_recipients_require_custom$;

revoke all on function public.email_batch_recipients_require_custom() from public, anon, authenticated;

create or replace function public.email_custom_merge_values_enabled()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$ select true $$;

revoke all on function public.email_custom_merge_values_enabled() from public, anon, authenticated;
grant execute on function public.email_custom_merge_values_enabled() to service_role;

comment on column public.email_batch_recipients.merge_values is
  'Lô mentee_recap_notice: số liệu recap chốt lúc mở lô (VAM00044/56). Lô custom: {tu_file, ho_so} (VAM00057 đợt 2) hoặc null. Lô khác: null.';

do $vam00057_contract$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.email_batch_recipients'::regclass
      and tgname = 'email_batch_recipients_require_custom' and not tgisinternal
  ) or position('mentee_recap_notice' in pg_get_functiondef('public.email_batch_recipients_require_custom()'::regprocedure)) = 0
    or position('tu_file' in pg_get_functiondef('public.email_batch_recipients_require_custom()'::regprocedure)) = 0 then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: trigger chốt danh sách chưa đúng';
  end if;
  if position('so_recap' in coalesce((
    select pg_get_constraintdef(c.oid) from pg_constraint c
    where c.conrelid = 'public.email_batch_recipients'::regclass and c.conname = 'email_batch_recipients_merge_values_check'), '')) = 0 then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: ràng buộc merge_values mất nhánh recap';
  end if;
  if not public.email_custom_merge_values_enabled() then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu hàm email_custom_merge_values_enabled';
  end if;
end;
$vam00057_contract$;

commit;
