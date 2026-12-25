-- VAM00062 / VAM00063: công cụ AI nhu cầu mentee — nhóm 11 (ESG), tín hiệu, theo dõi recap.
-- Chỉ thêm cột vào ai_need_labels và nới một CHECK; không đụng mentee_profiles, applications,
-- mentoring_recaps hay ai_need_scans. Mã cũ vẫn chạy được sau migration này.
--
-- Quay lại: chỉ cần phát hành lại mã cũ. Nếu muốn gỡ hẳn cột:
--   alter table public.ai_need_labels
--     drop column signals, drop column season_id, drop column analysis_version, drop column source_state,
--     drop column edit_count, drop column removed_at, drop column first_scanned_at;

begin;

alter table public.ai_need_labels
  add column if not exists signals jsonb not null default '[]'::jsonb,
  add column if not exists season_id uuid,                              -- mùa của recap, giữ cả khi recap bị xoá hẳn
  add column if not exists analysis_version smallint not null default 1, -- 1 = bản cũ, chỉ đọc ngành học
  add column if not exists source_state text not null default 'active',
  add column if not exists edit_count integer not null default 0,
  add column if not exists removed_at timestamptz,
  add column if not exists first_scanned_at timestamptz;

update public.ai_need_labels set first_scanned_at = scanned_at where first_scanned_at is null;
alter table public.ai_need_labels
  alter column first_scanned_at set default now(),
  alter column first_scanned_at set not null;

do $mig$
declare
  dinh_nghia text;
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.ai_need_labels'::regclass and conname = 'ai_need_labels_source_state_check') then
    alter table public.ai_need_labels
      add constraint ai_need_labels_source_state_check check (source_state in ('active', 'removed'));
  end if;

  -- Chỉ thay CHECK khi nó đúng là khoảng 0–10 đã biết; ai đó đã sửa khác đi thì dừng để người xem.
  select pg_get_constraintdef(oid) into dinh_nghia
    from pg_constraint
   where conrelid = 'public.ai_need_labels'::regclass and conname = 'ai_need_labels_category_check';
  if dinh_nghia is null or dinh_nghia like '%<= 10)%' then
    alter table public.ai_need_labels drop constraint if exists ai_need_labels_category_check;
    alter table public.ai_need_labels
      add constraint ai_need_labels_category_check check (category between 0 and 11);
  elsif dinh_nghia not like '%<= 11)%' then
    raise exception 'ai_need_labels_category_check khác dự kiến: %', dinh_nghia;
  end if;
end
$mig$;

do $check$
begin
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'ai_need_labels'
         and column_name in ('signals', 'season_id', 'analysis_version', 'source_state', 'edit_count', 'removed_at', 'first_scanned_at')) <> 7 then
    raise exception 'SELF_CHECK: ai_need_labels thiếu cột mới';
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.ai_need_labels'::regclass
                    and conname = 'ai_need_labels_category_check'
                    and pg_get_constraintdef(oid) like '%<= 11)%') then
    raise exception 'SELF_CHECK: chưa nới nhóm chuyên ngành lên 11';
  end if;
  if has_table_privilege('anon', 'public.ai_need_labels', 'select') then
    raise exception 'SELF_CHECK: anon không được đọc ai_need_labels';
  end if;
  raise notice 'AI nhu cầu mentee: tín hiệu + 11 nhóm sẵn sàng';
end
$check$;

commit;

notify pgrst, 'reload schema';
