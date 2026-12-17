-- VAM00058 đợt 2 · lớp 5/5 · người được thử + dữ liệu thử + nút đặt lại.
-- Cần 20261218090000_sandbox_guard.sql áp trước.
--
-- • sandbox_testers: tài khoản (kể cả role Mentee) được Admin cấp quyền vào khu thử. Admin tự có quyền.
-- • vam_sandbox_seed(): tạo (nếu chưa có) 1 mentor thử + 3 mentee thử + 3 cặp ghép, mọi dòng is_sandbox.
--   Email đuôi .invalid (không bao giờ gửi được). Mentee thử KHÔNG có membership: trigger mã thành viên
--   vam124 sẽ cấp mã thật cho membership mentee S12+, làm nhảy bộ đếm thật.
-- • vam_sandbox_reset(): xoá mọi dòng is_sandbox ở mọi bảng có khu thử rồi seed lại.
-- • vam_sandbox_status() lên version 2: code chỉ bật tính năng khi thấy version >= 2.
-- Chỉ service_role gọi được các hàm; bảng mới bật RLS, thu quyền anon/authenticated.

create table if not exists public.sandbox_testers (
  auth_user_id uuid primary key,
  person_id uuid references public.people(id) on delete set null,
  granted_by_admin_user_id uuid,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.sandbox_testers enable row level security;
revoke all on public.sandbox_testers from anon, authenticated;
select public.vam_sandbox_attach('public.sandbox_testers', false);

-- Hồ sơ mentor THỬ không được lấy mã thành viên thật (nhảy bộ đếm nhóm R). Giữ nguyên chữ ký,
-- quyền và hành vi với dòng thật (bản gốc: 20261101200000_ma_thanh_vien_ueh.sql).
create or replace function public.vam124_mentor_profile_member_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_sandbox then
    return new;
  end if;
  perform public.vam124_auto_member_code(new.person_id, 'R');
  return new;
end;
$$;
revoke all on function public.vam124_mentor_profile_member_code() from public, anon, authenticated, service_role;

create or replace function public.vam_sandbox_seed()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mentor uuid;
  v_mentee uuid;
  v_season uuid;
  v_program uuid;
  i integer;
begin
  select s.id, s.program_id into v_season, v_program
    from public.seasons s where s.program_id is not null
   order by s.starts_on desc nulls last, s.created_at desc limit 1;
  if v_season is null then
    raise exception 'VAM_SANDBOX: chưa có mùa nào để gắn mentor thử';
  end if;

  select p.id into v_mentor from public.people p where p.is_sandbox and p.email_primary = 'mentor.thu@khu-thu.invalid';
  if v_mentor is null then
    insert into public.people (full_name, email_primary, is_sandbox)
    values ('Mentor Thử (khu thử)', 'mentor.thu@khu-thu.invalid', true)
    returning id into v_mentor;
  end if;

  -- Trigger vam104_match_capacity_guard (mùa UEHM-S12) đòi đúng 1 mentor_profiles cho mentor của
  -- cặp active, sức chứa capacity_target: tạo hồ sơ thử trước khi ghép 3 cặp.
  if not exists (select 1 from public.mentor_profiles mp where mp.person_id = v_mentor) then
    insert into public.mentor_profiles (person_id, capacity_target, admin_notes, is_sandbox)
    values (v_mentor, 3, 'Khu thử VAM00058', true);
  end if;

  insert into public.person_season_memberships (person_id, program_id, season_id, role, status, source, notes, is_sandbox)
  values (v_mentor, v_program, v_season, 'mentor', 'active', 'system', 'Khu thử VAM00058', true)
  on conflict (person_id, season_id, role) do nothing;

  for i in 1..3 loop
    select p.id into v_mentee from public.people p
     where p.is_sandbox and p.email_primary = format('mentee.thu%s@khu-thu.invalid', i);
    if v_mentee is null then
      insert into public.people (full_name, email_primary, is_sandbox)
      values (format('Mentee Thử %s (khu thử)', i), format('mentee.thu%s@khu-thu.invalid', i), true)
      returning id into v_mentee;
    end if;
    if not exists (select 1 from public.matches m where m.is_sandbox and m.mentor_person_id = v_mentor and m.mentee_person_id = v_mentee) then
      insert into public.matches (season_id, mentor_person_id, mentee_person_id, match_type, status, notes, is_sandbox)
      values (v_season, v_mentor, v_mentee, 'primary', 'active', 'Khu thử VAM00058', true);
    end if;
  end loop;
  return v_mentor;
end
$$;

create or replace function public.vam_sandbox_reset()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table text;
  v_left integer;
  v_pass integer := 0;
  v_count integer;
begin
  -- Xoá theo nhiều lượt: bảng con trước hay sau không cần biết, lượt sau dọn nốt chỗ còn
  -- vướng khoá ngoại. Chỉ chạm dòng is_sandbox.
  loop
    v_pass := v_pass + 1;
    v_left := 0;
    for v_table in
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
         and exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'zz_vam_sandbox_guard')
    loop
      begin
        execute format('delete from public.%I where is_sandbox', v_table);
      exception when foreign_key_violation then
        null;
      end;
      execute format('select count(*) from public.%I where is_sandbox', v_table) into v_count;
      v_left := v_left + v_count;
    end loop;
    exit when v_left = 0;
    if v_pass >= 6 then
      raise exception 'VAM_SANDBOX: còn % dòng thử không xoá được (dữ liệu thật đang trỏ tới?)', v_left;
    end if;
  end loop;
  return public.vam_sandbox_seed();
end
$$;

create or replace function public.vam_sandbox_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'version', 2,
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
    ), '[]'::jsonb),
    'mentor_person_id', (
      select p.id from public.people p where p.is_sandbox and p.email_primary = 'mentor.thu@khu-thu.invalid'
    )
  )
$$;

revoke all on function public.vam_sandbox_seed() from public, anon, authenticated;
revoke all on function public.vam_sandbox_reset() from public, anon, authenticated;
revoke all on function public.vam_sandbox_status() from public, anon, authenticated;
grant execute on function public.vam_sandbox_seed() to service_role;
grant execute on function public.vam_sandbox_reset() to service_role;
grant execute on function public.vam_sandbox_status() to service_role;

do $check$
begin
  if to_regclass('public.sandbox_testers') is null then
    raise exception 'VAM_SANDBOX: thiếu bảng sandbox_testers';
  end if;
  if (public.vam_sandbox_status() ->> 'version')::int <> 2 then
    raise exception 'VAM_SANDBOX: status chưa lên version 2';
  end if;
  if jsonb_array_length(public.vam_sandbox_status() -> 'unguarded') > 0 then
    raise exception 'VAM_SANDBOX: còn bảng chưa gắn trigger: %', public.vam_sandbox_status() -> 'unguarded';
  end if;
end
$check$;
