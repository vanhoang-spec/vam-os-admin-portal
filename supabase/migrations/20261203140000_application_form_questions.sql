-- VAM00047: câu hỏi bổ sung trên form đăng ký mentor / mentee, sửa được trong
-- Quản trị → Mùa & Form đăng ký bởi người có ĐỒNG THỜI vai admin + phạm vi full_access.
--
-- Bảo toàn dữ liệu cũ: câu trả lời KHÔNG trỏ khoá ngoại vào bảng này; mỗi đơn lưu
-- bản chụp câu hỏi trong applications.raw_payload.custom_answers. "Xoá" câu hỏi =
-- đặt archived_at (xoá mềm), không bao giờ DELETE, để nhật ký vẫn truy được.
-- Bảng chỉ đọc / ghi qua service role từ server; anon & authenticated bị thu hồi quyền.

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

create table if not exists public.application_form_questions (
  id              uuid primary key default gen_random_uuid(),
  intake_batch_id uuid not null references public.intake_batches(id),
  role            text not null,
  label           text not null,
  description     text not null default '',
  field_type      text not null,
  options         jsonb not null default '[]'::jsonb,
  required        boolean not null default false,
  sort_order      integer not null default 0,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references public.admin_users(id),
  updated_by      uuid references public.admin_users(id),
  constraint application_form_questions_role_check check (role in ('mentor', 'mentee')),
  constraint application_form_questions_type_check
    check (field_type in ('short_text', 'long_text', 'single_choice', 'multi_choice')),
  constraint application_form_questions_label_check check (char_length(label) between 1 and 300),
  constraint application_form_questions_description_check check (char_length(description) <= 2000),
  constraint application_form_questions_options_check check (jsonb_typeof(options) = 'array')
);

create index if not exists application_form_questions_batch_role_idx
  on public.application_form_questions (intake_batch_id, role, sort_order)
  where archived_at is null;

comment on table public.application_form_questions is
  'VAM00047: câu hỏi bổ sung trên /apply/mentor, /apply/mentee theo đợt tuyển. Câu trả lời lưu kèm bản chụp câu hỏi trong applications.raw_payload.custom_answers, nên sửa / xoá mềm ở đây không đụng đơn cũ.';

alter table public.application_form_questions enable row level security;

revoke all on public.application_form_questions from public;
revoke all on public.application_form_questions from anon;
revoke all on public.application_form_questions from authenticated;

do $selfcheck$
begin
  if to_regclass('public.application_form_questions') is null then
    raise exception 'SELFCHECK: chưa tạo được application_form_questions';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.application_form_questions'::regclass) then
    raise exception 'SELFCHECK: application_form_questions chưa bật RLS';
  end if;
  if has_table_privilege('anon', 'public.application_form_questions', 'select') then
    raise exception 'SELFCHECK: anon vẫn đọc được application_form_questions';
  end if;
end;
$selfcheck$;

commit;
