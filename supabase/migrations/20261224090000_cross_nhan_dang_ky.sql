-- VAM00061 giai đoạn 2: hai form tùy chỉnh công khai đổ đăng ký vào Cross Mentoring. Chạy SAU 20261222090000.
--
-- CHỈ CỘNG THÊM: 4 cột trên custom_forms (form khác để rỗng, chạy y như cũ), 1 bảng đếm lần khớp sai, 4 hàm.
-- Cuối file gắn sẵn vai Cross + mùa 12 cho hai form BTC đã tạo; không đổi câu hỏi, mô tả hay trạng thái nháp.
--
-- Một lần gửi form = câu trả lời + đăng ký, ghi trong MỘT giao dịch: không có câu trả lời nào nằm trong form mà
-- thiếu ở Cross Mentoring.
--
-- Form bật "Chỉ nhận đăng ký khớp thông tin trong VAM" cho người ngoài biết một cặp email + SĐT có đúng hay
-- không. Đó là bản chất của yêu cầu, nên chỉ chặn được việc dò hàng loạt: mỗi giờ tối đa 20 lần sai một mạng,
-- 10 lần sai một email; chạm trần thì từ chối TRƯỚC khi đối chiếu, kể cả khi lần này đúng.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regclass('public.cross_mentee_registrations') is null or to_regclass('public.cross_mentor_registrations') is null then
    raise exception 'PREREQ_MISSING: cần migration 20261222090000 (cross_mentoring)';
  end if;
  if not has_column_privilege('service_role', 'public.custom_form_responses', 'updated_at', 'update') then
    raise exception 'PREREQ_MISSING: cần migration 20261030120000 (form_su_kien)';
  end if;
end
$preflight$;

-- ── Cấu hình trên form ──────────────────────────────────────────────────────

alter table public.custom_forms
  add column if not exists cross_role text,
  add column if not exists cross_season_id uuid references public.seasons(id),
  add column if not exists cross_match_profile boolean not null default false,
  -- { cột đăng ký: mã câu hỏi }. Theo mã nên sửa chữ câu hỏi không làm đứt; thiếu khoá thì máy chủ đoán theo nhãn.
  add column if not exists cross_map jsonb not null default '{}'::jsonb;

alter table public.custom_forms drop constraint if exists custom_forms_cross_check;
-- Mentor gửi lại = cập nhật (một email một câu trả lời); mentee mỗi lần gửi là một nhu cầu.
alter table public.custom_forms add constraint custom_forms_cross_check check (
  jsonb_typeof(cross_map) = 'object'
  and (cross_role is null) = (cross_season_id is null)
  and (cross_role is null or (cross_role in ('mentee', 'mentor') and event_id is null and one_per_email = (cross_role = 'mentor')))
);

-- ── Đếm lần khớp sai ────────────────────────────────────────────────────────

-- Chỉ giữ bản băm và chỉ giữ 1 ngày.
create table if not exists public.cross_form_misses (
  id bigint generated always as identity primary key,
  ip_hash text check (char_length(ip_hash) <= 64),
  email_hash text not null check (char_length(email_hash) = 64),
  created_at timestamptz not null default now()
);
create index if not exists cross_form_misses_ip_idx on public.cross_form_misses (ip_hash, created_at);
create index if not exists cross_form_misses_email_idx on public.cross_form_misses (email_hash, created_at);
create index if not exists cross_form_misses_time_idx on public.cross_form_misses (created_at);

alter table public.cross_form_misses enable row level security;
revoke all on public.cross_form_misses from public, anon, authenticated, service_role;
grant select, insert, delete on public.cross_form_misses to service_role;
select public.vam_sandbox_attach('public.cross_form_misses', false);

-- ── Hàm ─────────────────────────────────────────────────────────────────────

-- Bỏ mọi ký tự không phải số; +84 / 84 ở đầu thành 0 ("+84 (0)9..." cũng về một dạng). Rỗng = không so được.
create or replace function public.vam_cross_phone_key(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '^84(0?)([0-9]{9})$', '0\2'), '')
$$;

-- Hồ sơ khớp CẢ email lẫn số điện thoại. Hồ sơ của khu thử không tính.
create or replace function public.vam_cross_find_person(p_email text, p_phone text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select p.id
    from public.people p
   where lower(p.email_primary::text) = lower(btrim(p_email))
     and public.vam_cross_phone_key(p_phone) is not null
     and public.vam_cross_phone_key(p_phone) in (public.vam_cross_phone_key(p.phone_primary), public.vam_cross_phone_key(p.phone_raw))
     and not p.is_sandbox
   limit 1
$$;

-- Nhận một lần gửi form. Trả { status }: inserted | updated | no_match | throttled | full | closed.
-- p_registration: các cột của bảng đăng ký do máy chủ dựng từ câu trả lời ĐÃ kiểm. Vai, mùa và ô "chỉ nhận khớp"
-- đọc lại từ form ở đây, không nhận từ bên gọi.
create or replace function public.vam_cross_submit_registration(
  p_form uuid, p_answers jsonb, p_consent_at timestamptz, p_registration jsonb, p_ip_hash text default null
)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_form public.custom_forms%rowtype;
  v_email text := lower(btrim(coalesce(p_registration ->> 'email', '')));
  v_email_hash text;
  v_person uuid;
  v_response uuid;
  v_updated boolean := false;
begin
  -- Cùng khoá với vam_custom_form_insert_response: đếm chỗ rồi mới ghi.
  perform pg_advisory_xact_lock(hashtextextended('custom_form:' || p_form::text, 0));
  select * into v_form from public.custom_forms where id = p_form;
  if v_form.cross_role is null then
    raise exception 'CROSS_FORM_NOT_LINKED: Form này chưa gắn Cross Mentoring.';
  end if;
  if v_form.status <> 'published' or now() < v_form.opens_at or now() >= v_form.closes_at then
    return jsonb_build_object('status', 'closed');
  end if;
  if v_email = '' then
    raise exception 'CROSS_REGISTRATION_INVALID: Đăng ký thiếu email.';
  end if;

  if v_form.cross_match_profile then
    v_email_hash := encode(sha256(convert_to(v_email, 'UTF8')), 'hex');
    if (select count(*) from public.cross_form_misses where email_hash = v_email_hash and created_at > now() - interval '1 hour') >= 10
       or (select count(*) from public.cross_form_misses where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 20 then
      return jsonb_build_object('status', 'throttled');
    end if;
  end if;

  v_person := public.vam_cross_find_person(v_email, p_registration ->> 'phone');
  if v_person is null and v_form.cross_match_profile then
    delete from public.cross_form_misses where created_at < now() - interval '1 day';
    insert into public.cross_form_misses (ip_hash, email_hash) values (p_ip_hash, v_email_hash);
    return jsonb_build_object('status', 'no_match');
  end if;

  if v_form.cross_role = 'mentor' then
    update public.custom_form_responses set answers = p_answers, updated_at = now()
     where form_id = p_form and dedupe_key = v_email
    returning id into v_response;
    v_updated := v_response is not null;
  end if;
  if v_response is null then
    if v_form.registration_limit is not null
       and (select count(*) from public.custom_form_responses where form_id = p_form) >= v_form.registration_limit then
      return jsonb_build_object('status', 'full');
    end if;
    insert into public.custom_form_responses (form_id, answers, dedupe_key, consent_at)
      values (p_form, p_answers, case when v_form.cross_role = 'mentor' then v_email end, coalesce(p_consent_at, now()))
      returning id into v_response;
  end if;

  if v_form.cross_role = 'mentee' then
    insert into public.cross_mentee_registrations (
      season_id, form_response_id, person_id, full_name, email, phone, year_of_study, mentee_code, primary_mentor_name,
      industry, position, topics, topic_other, problem, goal, level, talked_to_primary, meeting_format, answers)
    select v_form.cross_season_id, v_response, v_person, r.full_name, v_email, r.phone, r.year_of_study, r.mentee_code, r.primary_mentor_name,
           r.industry, r.position, coalesce(r.topics, '{}'), r.topic_other, r.problem, r.goal, r.level, r.talked_to_primary, r.meeting_format,
           coalesce(r.answers, '{}'::jsonb)
      from jsonb_populate_record(null::public.cross_mentee_registrations, p_registration) r;
  else
    insert into public.cross_mentor_registrations as m (
      season_id, form_response_id, person_id, full_name, email, phone, gender, company, job_title, years_experience,
      industries, industry_other, expertise, topics, max_groups_per_month, meeting_format, answers)
    select v_form.cross_season_id, v_response, v_person, r.full_name, v_email, r.phone, r.gender, r.company, r.job_title, r.years_experience,
           coalesce(r.industries, '{}'), r.industry_other, r.expertise, r.topics, r.max_groups_per_month, r.meeting_format,
           coalesce(r.answers, '{}'::jsonb)
      from jsonb_populate_record(null::public.cross_mentor_registrations, p_registration) r
    on conflict (season_id, email) do update set
      form_response_id = excluded.form_response_id,
      -- Đổi số điện thoại rồi gửi lại thì không khớp nữa, nhưng vẫn là email đó: giữ hồ sơ đã gắn.
      person_id = coalesce(excluded.person_id, m.person_id),
      had_profile = coalesce(excluded.person_id, m.person_id) is not null,
      full_name = excluded.full_name, phone = excluded.phone, gender = excluded.gender, company = excluded.company,
      job_title = excluded.job_title, years_experience = excluded.years_experience, industries = excluded.industries,
      industry_other = excluded.industry_other, expertise = excluded.expertise, topics = excluded.topics,
      max_groups_per_month = excluded.max_groups_per_month, meeting_format = excluded.meeting_format,
      answers = excluded.answers, submitted_at = now(), updated_at = now();
  end if;
  return jsonb_build_object('status', case when v_updated then 'updated' else 'inserted' end, 'id', v_response);
end
$$;

-- Nhãn của từng đăng ký mentee trong mùa. Trùng luật với crossRegistrationState / crossProfileState trong
-- lib/cross-mentoring-core.ts: nhóm nháp vẫn là chờ; quá 14 ngày là Chờ lâu.
create or replace function public.vam_cross_mentee_states(p_season uuid, p_now timestamptz default now())
returns table (registration_id uuid, state text, profile_state text, group_id uuid, group_status text)
language sql
stable
set search_path = ''
as $$
  select r.id,
         case when g.status is not null and g.status <> 'draft' then 'grouped'
              when p_now - r.submitted_at > interval '336 hours' then 'long_waiting'
              else 'waiting' end,
         case when r.person_id is not null then 'linked' when r.had_profile then 'deleted' else 'none' end,
         g.id, g.status
    from public.cross_mentee_registrations r
    left join public.cross_group_members gm on gm.registration_id = r.id and gm.ended_at is null
    left join public.cross_groups g on g.id = gm.group_id
   where r.season_id = p_season
$$;

-- ── Hai form BTC đã tạo (chỉ khi còn trống, chưa có câu trả lời) ────────────

update public.custom_forms f
   set cross_role = v.role, cross_season_id = s.id, one_per_email = (v.role = 'mentor')
  from (values ('ea53c9be-75c4-4c1b-9587-7ccef8dc1909'::uuid, 'mentee'),
               ('11531c8a-63aa-4988-84bf-a620b2713ada'::uuid, 'mentor')) as v(id, role),
       public.seasons s
 where f.id = v.id and s.code = 'UEHM-S12' and f.cross_role is null and f.event_id is null
   and not exists (select 1 from public.custom_form_responses r where r.form_id = f.id);

-- ── Quyền gọi hàm + tự kiểm ─────────────────────────────────────────────────

do $check$
declare
  v_fn regprocedure;
begin
  foreach v_fn in array array[
    'public.vam_cross_phone_key(text)', 'public.vam_cross_find_person(text, text)',
    'public.vam_cross_submit_registration(uuid, jsonb, timestamptz, jsonb, text)',
    'public.vam_cross_mentee_states(uuid, timestamptz)']::regprocedure[]
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to service_role', v_fn);
    if has_function_privilege('anon', v_fn, 'execute') or has_function_privilege('authenticated', v_fn, 'execute') then
      raise exception 'SELF_CHECK: anon/authenticated còn gọi được %', v_fn;
    end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'public.cross_form_misses'::regclass)
     or has_table_privilege('anon', 'public.cross_form_misses', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'public.cross_form_misses', 'select, insert, update, delete') then
    raise exception 'SELF_CHECK: cross_form_misses chưa khoá';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'custom_forms'
        and column_name in ('cross_role', 'cross_season_id', 'cross_match_profile', 'cross_map')) <> 4 then
    raise exception 'SELF_CHECK: custom_forms thiếu cột cross_*';
  end if;
  if public.vam_cross_phone_key('+84 912.345.678') is distinct from '0912345678' then
    raise exception 'SELF_CHECK: chuẩn hoá số điện thoại sai';
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';
