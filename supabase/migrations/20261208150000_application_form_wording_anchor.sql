-- VAM00051: (1) câu hỏi bổ sung chèn được vào giữa form; (2) sửa câu chữ của câu có sẵn
-- không bị khoá. Chỉ cộng thêm: một cột cho phép null và một bảng mới. Không chạm applications.

begin;

set local lock_timeout = '10s';

do $preflight$
begin
  if to_regclass('public.application_form_questions') is null then
    raise exception 'PREREQ_MISSING: cần bảng public.application_form_questions';
  end if;
end;
$preflight$;

alter table public.application_form_questions add column if not exists anchor_field text;

create table if not exists public.application_form_field_wording (
  intake_batch_id uuid not null references public.intake_batches(id),
  role            text not null,
  field_key       text not null,
  label           text,
  description     text,
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.admin_users(id),
  primary key (intake_batch_id, role, field_key),
  constraint application_form_field_wording_role_check check (role in ('mentor', 'mentee')),
  constraint application_form_field_wording_label_check check (label is null or char_length(label) between 1 and 300),
  constraint application_form_field_wording_description_check
    check (description is null or char_length(description) <= 2000)
);

comment on table public.application_form_field_wording is
  'VAM00051: câu chữ đã sửa của câu có sẵn trên /apply/mentor, /apply/mentee theo đợt tuyển. Không có dòng = chữ mặc định trong mã.';

alter table public.application_form_field_wording enable row level security;

revoke all on public.application_form_field_wording from public;
revoke all on public.application_form_field_wording from anon;
revoke all on public.application_form_field_wording from authenticated;

do $selfcheck$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'application_form_questions' and column_name = 'anchor_field'
  ) then
    raise exception 'SELFCHECK: thiếu cột anchor_field';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.application_form_field_wording'::regclass) then
    raise exception 'SELFCHECK: application_form_field_wording chưa bật RLS';
  end if;
  if has_table_privilege('anon', 'public.application_form_field_wording', 'select') then
    raise exception 'SELFCHECK: anon vẫn đọc được application_form_field_wording';
  end if;
end;
$selfcheck$;

commit;
