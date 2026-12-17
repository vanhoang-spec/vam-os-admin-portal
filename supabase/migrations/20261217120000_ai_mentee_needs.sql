-- VAM00053 đợt 1: Công cụ AI phân tích nhu cầu mentee.
-- Chỉ THÊM hai bảng mới; không đụng mentee_profiles / mentoring_recaps.
-- Chỉ máy chủ (service_role) đọc/ghi; anon/authenticated không có quyền (RLS bật, không policy).

create table if not exists public.ai_need_labels (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('mentee_profile', 'mentoring_recap')),
  source_id uuid not null,
  person_id uuid,
  content_hash text not null,
  category smallint not null check (category between 0 and 10), -- 0 = chưa đủ cơ sở
  needs jsonb not null default '[]'::jsonb,
  model text,
  scanned_at timestamptz not null default now(),
  unique (source, source_id)
);
create index if not exists ai_need_labels_person_idx on public.ai_need_labels (person_id);

create table if not exists public.ai_need_scans (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons(id) on delete set null, -- null = Tất cả mùa
  season_label text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  new_labeled integer not null default 0,
  remaining integer not null default 0,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_mentees integer not null default 0,
  result jsonb not null
);
create index if not exists ai_need_scans_created_idx on public.ai_need_scans (created_at desc);

alter table public.ai_need_labels enable row level security;
alter table public.ai_need_scans enable row level security;
revoke all on public.ai_need_labels from anon, authenticated;
revoke all on public.ai_need_scans from anon, authenticated;
grant select, insert, update on public.ai_need_labels to service_role;
grant select, insert on public.ai_need_scans to service_role;

do $check$
begin
  if to_regclass('public.ai_need_labels') is null or to_regclass('public.ai_need_scans') is null then
    raise exception 'SELF_CHECK: thiếu bảng ai_need_labels / ai_need_scans';
  end if;
  if has_table_privilege('anon', 'public.ai_need_labels', 'select')
     or has_table_privilege('anon', 'public.ai_need_scans', 'select') then
    raise exception 'SELF_CHECK: anon không được đọc bảng nhu cầu AI';
  end if;
  raise notice 'AI nhu cầu mentee: sẵn sàng';
end
$check$;

notify pgrst, 'reload schema';
