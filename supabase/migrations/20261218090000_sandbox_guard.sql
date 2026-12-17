-- VAM00058 đợt 2 · lớp 1/5 · "Khu thử trong production" (phương án B).
--
-- Ý tưởng: request nào mang header `x-vam-sandbox` (PostgREST đưa vào request.headers) là
-- request CHẾ ĐỘ THỬ. Ở chế độ thử, DB chỉ cho ghi dữ liệu thử:
--   • Bảng "có khu thử" (danh sách dưới, có cột is_sandbox): INSERT tự gắn is_sandbox = true;
--     UPDATE / DELETE chỉ được trên dòng đã is_sandbox = true.
--   • MỌI bảng public khác: chặn ghi hẳn (trigger mức câu lệnh, rẻ).
-- Không có header (mọi người dùng thật, cron, migration, SQL tay) → trigger trả về ngay, KHÔNG
-- đổi gì: một phép position() trên chuỗi, không parse JSON nên không thể ném lỗi.
--
-- Chỉ CỘNG THÊM: cột is_sandbox mặc định false (thêm cột có mặc định hằng = chỉ sửa metadata),
-- hàm, trigger. Chưa có code nào gửi header thì tính năng coi như tắt.
-- Bảng tạo SAU migration này phải gọi public.vam_sandbox_attach(...) (test quét migration bắt).

-- Thêm cột cần khoá ACCESS EXCLUSIVE từng bảng: chờ khoá tối đa 5s rồi báo lỗi (áp lại sau),
-- không để hàng đợi khoá chặn request thật. Cả file giới hạn 2 phút.
set local lock_timeout = '5s';
set local statement_timeout = '120s';

create or replace function public.vam_sandbox_request()
returns boolean
language sql
stable
set search_path = ''
as $$
  select position('"x-vam-sandbox"' in coalesce(current_setting('request.headers', true), '')) > 0
$$;

create or replace function public.vam_sandbox_guard_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if position('"x-vam-sandbox"' in coalesce(current_setting('request.headers', true), '')) = 0 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_sandbox := true;
    return new;
  end if;
  if old.is_sandbox is distinct from true then
    raise exception 'VAM_SANDBOX: chế độ thử chỉ được sửa dữ liệu thử (bảng %).', tg_table_name
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.is_sandbox := true;
  return new;
end
$$;

create or replace function public.vam_sandbox_deny()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if position('"x-vam-sandbox"' in coalesce(current_setting('request.headers', true), '')) > 0 then
    raise exception 'VAM_SANDBOX: chế độ thử không được ghi bảng %.', tg_table_name
      using errcode = '42501';
  end if;
  return null;
end
$$;

-- Gắn một bảng vào khu thử. p_capable = true: thêm cột is_sandbox + trigger theo dòng;
-- false: chỉ chặn ghi khi ở chế độ thử. Chạy lại an toàn.
create or replace function public.vam_sandbox_attach(p_table regclass, p_capable boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_capable then
    execute format('alter table %s add column if not exists is_sandbox boolean not null default false', p_table);
    execute format('drop trigger if exists zz_vam_sandbox_deny on %s', p_table);
    execute format('drop trigger if exists zz_vam_sandbox_guard on %s', p_table);
    execute format(
      'create trigger zz_vam_sandbox_guard before insert or update or delete on %s '
      'for each row execute function public.vam_sandbox_guard_row()', p_table);
    execute format('create index if not exists %I on %s (is_sandbox) where is_sandbox',
      left(replace(p_table::text, 'public.', '') || '_is_sandbox_idx', 63), p_table);
  else
    execute format('drop trigger if exists zz_vam_sandbox_deny on %s', p_table);
    execute format(
      'create trigger zz_vam_sandbox_deny before insert or update or delete or truncate on %s '
      'for each statement execute function public.vam_sandbox_deny()', p_table);
  end if;
end
$$;

do $attach$
declare
  v_capable text[] := array[
    'people', 'person_season_memberships', 'mentor_profiles', 'mentee_profiles',
    'matches', 'mentoring_recaps',
    'events', 'event_registrations', 'event_scans', 'event_participations', 'event_survey_responses',
    'custom_form_responses',
    'interview_mentor_availability', 'interview_slots', 'interview_bookings',
    'mentee_interview_bookings', 'mentee_exemptions',
    'matching_round2_picks', 'matching_round2_views',
    'mentoring_issue_reports', 'mentoring_issue_audio_links',
    'outbound_emails', 'admin_audit_log'
  ];
  v_name text;
begin
  for v_name in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    perform public.vam_sandbox_attach(format('public.%I', v_name)::regclass, v_name = any(v_capable));
  end loop;
end
$attach$;

-- Tình trạng khu thử, để code chỉ bật tính năng khi lớp DB đã đủ.
create or replace function public.vam_sandbox_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'version', 1,
    'capable', coalesce((
      select jsonb_agg(c.relname order by c.relname) from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
         and exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'zz_vam_sandbox_guard')
    ), '[]'::jsonb),
    'unguarded', coalesce((
      select jsonb_agg(c.relname order by c.relname) from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
         and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid
                          and t.tgname in ('zz_vam_sandbox_guard', 'zz_vam_sandbox_deny'))
    ), '[]'::jsonb)
  )
$$;

revoke all on function public.vam_sandbox_status() from public, anon, authenticated;
grant execute on function public.vam_sandbox_status() to service_role;
revoke all on function public.vam_sandbox_attach(regclass, boolean) from public, anon, authenticated;

-- Tự kiểm: mọi bảng public đã có trigger khu thử; các bảng nghiệp vụ Mentor có cột is_sandbox.
do $check$
declare
  v_status jsonb := public.vam_sandbox_status();
begin
  if jsonb_array_length(v_status -> 'unguarded') > 0 then
    raise exception 'VAM_SANDBOX: còn bảng chưa gắn trigger: %', v_status -> 'unguarded';
  end if;
  if to_regclass('public.matches') is not null and not (v_status -> 'capable') ? 'matches' then
    raise exception 'VAM_SANDBOX: matches chưa có khu thử';
  end if;
end
$check$;
