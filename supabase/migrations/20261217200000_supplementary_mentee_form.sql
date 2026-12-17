-- VAM00054 đợt 2: form mentee BỔ SUNG tuỳ chỉnh độc lập + đồng bộ một chiều + không chặn chéo.
-- Chỉ NỚI / CỘNG THÊM, không sửa dữ liệu cũ:
--   1. Nới CHECK role của 3 bảng câu hỏi / chữ / lựa chọn: thêm 'mentee_bo_sung'.
--   2. Bảng mới application_form_variant_sync: mốc đồng bộ form chính → form bổ sung.
--   3. Thay 2 unique index chặn "một đơn mỗi người mỗi mùa" bằng bản có thêm kênh nộp
--      (raw_payload->>'intake_channel'): mỗi người tối đa 1 đơn form chính + 1 đơn form bổ sung
--      trong mùa. Tạo index mới TRƯỚC rồi mới bỏ index cũ — không có lúc nào thiếu ràng buộc.
--      Index mới chặt bằng index cũ với mọi đơn không mang nhãn bổ sung (toàn bộ đơn hiện có).
-- Mã chạy được khi CHƯA áp: link bổ sung dùng chung câu hỏi form chính; người đã nộp form
-- chính nộp form bổ sung bị unique cũ từ chối (như đợt 1).
-- Ràng buộc theo NGƯỜI giữ nguyên: person_season_memberships (person, season, role),
-- mentee_profiles (person), matches (một ghép cặp active mỗi mentee_profile).

begin;

set local lock_timeout = '10s';

do $preflight$
begin
  if to_regclass('public.application_form_field_options') is null then
    raise exception 'PREREQ_MISSING: cần migration 20261216150000 (application_form_field_options)';
  end if;
  if to_regclass('public.applications_season_role_canonical_email_key') is null then
    raise exception 'PREREQ_MISSING: không thấy index applications_season_role_canonical_email_key';
  end if;
end;
$preflight$;

-- 1. Nới CHECK role.
alter table public.application_form_questions drop constraint if exists application_form_questions_role_check;
alter table public.application_form_questions add constraint application_form_questions_role_check
  check (role in ('mentor', 'mentee', 'mentee_bo_sung'));
alter table public.application_form_field_wording drop constraint if exists application_form_field_wording_role_check;
alter table public.application_form_field_wording add constraint application_form_field_wording_role_check
  check (role in ('mentor', 'mentee', 'mentee_bo_sung'));
alter table public.application_form_field_options drop constraint if exists application_form_field_options_role_check;
alter table public.application_form_field_options add constraint application_form_field_options_role_check
  check (role in ('mentor', 'mentee', 'mentee_bo_sung'));

-- 2. Mốc đồng bộ.
create table if not exists public.application_form_variant_sync (
  intake_batch_id uuid not null references public.intake_batches(id),
  variant         text not null,
  item_key        text not null,
  main_value      jsonb,
  variant_ref     uuid references public.application_form_questions(id),
  synced_at       timestamptz not null default now(),
  synced_by       uuid references public.admin_users(id),
  primary key (intake_batch_id, variant, item_key),
  constraint application_form_variant_sync_variant_check check (variant in ('mentee_bo_sung')),
  constraint application_form_variant_sync_key_check check (item_key ~ '^[wqo]:.{1,100}$')
);

comment on table public.application_form_variant_sync is
  'VAM00054 đợt 2: giá trị form chính lúc sao / đồng bộ lần cuối sang form bổ sung (w: chữ, o: lựa chọn, q: câu hỏi). Không có dòng = form bổ sung chưa tách, dùng chung form chính.';

alter table public.application_form_variant_sync enable row level security;
revoke all on public.application_form_variant_sync from public;
revoke all on public.application_form_variant_sync from anon;
revoke all on public.application_form_variant_sync from authenticated;

-- 3. Unique theo kênh nộp. Biểu thức kênh: '' cho mọi đơn không mang nhãn bổ sung.
create unique index if not exists applications_season_role_email_channel_key
  on public.applications (
    season_id, role_applied, lower(btrim(email_primary)),
    (coalesce(raw_payload->>'intake_channel', ''))
  )
  where season_id is not null and role_applied is not null and nullif(btrim(email_primary), '') is not null;

create unique index if not exists applications_s12_role_person_channel_key
  on public.applications (season_id, role_applied, person_id, (coalesce(raw_payload->>'intake_channel', '')))
  where person_id is not null and role_applied is not null
    and season_id = '32fbfc86-1d67-4158-b9d4-1e6bff48b2c1'::uuid;

drop index if exists public.applications_season_role_canonical_email_key;
drop index if exists public.applications_s12_role_person_key;

do $selfcheck$
begin
  if to_regclass('public.applications_season_role_email_channel_key') is null
     or to_regclass('public.applications_s12_role_person_channel_key') is null then
    raise exception 'SELFCHECK: thiếu unique index mới trên applications';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.application_form_variant_sync'::regclass) then
    raise exception 'SELFCHECK: application_form_variant_sync chưa bật RLS';
  end if;
  if has_table_privilege('anon', 'public.application_form_variant_sync', 'select') then
    raise exception 'SELFCHECK: anon vẫn đọc được application_form_variant_sync';
  end if;
end;
$selfcheck$;

commit;
