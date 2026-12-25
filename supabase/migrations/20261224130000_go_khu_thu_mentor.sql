-- BƯỚC 3 · Gỡ đối tượng DB của khu thử (VAM00064). CHƯA CHẠY, chờ Admin duyệt.
-- CHỈ chạy sau khi: (1) bước 1 xong; (2) mã mới đã lên web ở MỌI nơi còn phục vụ VAM OS (mã cũ gửi bộ lọc
-- is_sandbox=eq.false: cột mất là trang lỗi 400). Hoàn tác: 3b (xem README).
-- Gỡ: 123 trigger zz_vam_sandbox_*, 7 hàm vam_sandbox_*, cột is_sandbox + chỉ mục ở 23 bảng, bảng sandbox_testers (0 dòng),
-- bộ lọc is_sandbox trong 9 hàm đọc + 2 view, nhánh thử trong vam124_mentor_profile_member_code.
-- Giữ: 2 loại thao tác mentor_preview_* trong ràng buộc admin_audit_log (đang có 2 dòng nhật ký thật).
begin;
set local lock_timeout = '5s';
set local statement_timeout = '180s';

-- 0. Không gỡ khi còn dữ liệu thử (gỡ cờ là chúng thành dữ liệu "thật").
do $$
declare r record; n bigint;
begin
  for r in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'is_sandbox' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') loop
    execute format('lock table public.%I in access exclusive mode', r.relname);
    execute format('select count(*) from public.%I where is_sandbox', r.relname) into n;
    if n > 0 then raise exception 'VAM00064: % còn % dòng thử → chạy bước 1 trước', r.relname, n; end if;
  end loop;
  select count(*) into n from public.sandbox_testers;
  if n > 0 then raise exception 'VAM00064: sandbox_testers có % dòng, lúc kiểm kê là 0', n; end if;
end $$;

-- 1. Hàm đọc: thay ngược đúng các đoạn 20261218120000 đã thêm; lệch số lần là raise.
create function pg_temp.vam064_go(p_def text, p_old text, p_new text, p_expected int)
returns text language plpgsql as $f$
declare v_n int := (length(p_def) - length(replace(p_def, p_old, ''))) / length(p_old);
begin
  if v_n <> p_expected then raise exception 'VAM064: "%" xuất hiện % lần, cần %', p_old, v_n, p_expected; end if;
  return replace(p_def, p_old, p_new);
end $f$;
do $go$
declare f text; d text;
begin
  foreach f in array array['public.get_operations_dashboard_data(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := pg_temp.vam064_go(d, 'where not e.is_sandbox and e.season_id = v_season_id',
      'where e.season_id = v_season_id', 2);
    d := pg_temp.vam064_go(d, 'where not m.is_sandbox and m.season_id = v_season_id',
      'where m.season_id = v_season_id', 2);
    d := pg_temp.vam064_go(d, 'where not mr.is_sandbox and mr.season_id = v_season_id',
      'where mr.season_id = v_season_id', 6);
    d := pg_temp.vam064_go(d, 'from (select * from public.event_participations where not is_sandbox) ep',
      'from public.event_participations ep', 2);
    d := pg_temp.vam064_go(d, '          where season_id = v_season_id and not is_sandbox',
      '          where season_id = v_season_id', 3);
    d := pg_temp.vam064_go(d, 'from public.mentee_profiles where not is_sandbox',
      'from public.mentee_profiles', 1);
    d := pg_temp.vam064_go(d, 'from public.people where not is_sandbox',
      'from public.people', 1);
    if d like '%is_sandbox%' then raise exception 'VAM00064: % vẫn còn is_sandbox', f; end if;
    execute d;
  end loop;
end $go$;
do $go$
declare f text; d text;
begin
  foreach f in array array['public.get_founder_intelligence_dashboard(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := pg_temp.vam064_go(d, 'where not is_sandbox and (v_season_id is null or season_id=v_season_id) and',
      'where (v_season_id is null or season_id=v_season_id) and', 2);
    d := pg_temp.vam064_go(d, 'from (select * from public.mentee_profiles where not is_sandbox) mp',
      'from public.mentee_profiles mp', 2);
    d := pg_temp.vam064_go(d, 'from (select * from public.mentor_profiles where not is_sandbox) mp',
      'from public.mentor_profiles mp', 2);
    d := pg_temp.vam064_go(d, 'where not mr.is_sandbox and (v_season_id is null or mr.season_id = v_season_id)',
      'where (v_season_id is null or mr.season_id = v_season_id)', 3);
    d := pg_temp.vam064_go(d, 'where not m.is_sandbox and (v_season_id is null or m.season_id = v_season_id)',
      'where (v_season_id is null or m.season_id = v_season_id)', 5);
    d := pg_temp.vam064_go(d, 'into v_total_mentees from public.mentee_profiles where not is_sandbox;',
      'into v_total_mentees from public.mentee_profiles;', 1);
    d := pg_temp.vam064_go(d, 'into v_total_mentors from public.mentor_profiles where not is_sandbox;',
      'into v_total_mentors from public.mentor_profiles;', 1);
    d := pg_temp.vam064_go(d, 'select season_id from public.event_participations where season_id is not null and not is_sandbox',
      'select season_id from public.event_participations where season_id is not null', 1);
    d := pg_temp.vam064_go(d, 'select season_id from public.events where season_id is not null and not is_sandbox',
      'select season_id from public.events where season_id is not null', 1);
    d := pg_temp.vam064_go(d, 'select season_id from public.mentoring_recaps where season_id is not null and not is_sandbox',
      'select season_id from public.mentoring_recaps where season_id is not null', 1);
    d := pg_temp.vam064_go(d, 'select season_id from public.matches where season_id is not null and not is_sandbox',
      'select season_id from public.matches where season_id is not null', 1);
    if d like '%is_sandbox%' then raise exception 'VAM00064: % vẫn còn is_sandbox', f; end if;
    execute d;
  end loop;
end $go$;
do $go$
declare f text; d text;
begin
  foreach f in array array['public.vam104_offline_dashboard(uuid,uuid)', 'public.vam118_offline_board(uuid,uuid,uuid[],boolean)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := pg_temp.vam064_go(d, 'where b.season_id=p_season and b.status=''booked'' and not b.is_sandbox',
      'where b.season_id=p_season and b.status=''booked''', 1);
    d := pg_temp.vam064_go(d, 'and m.season_id=p_season and m.status=''active'' and not m.is_sandbox',
      'and m.season_id=p_season and m.status=''active''', 1);
    d := pg_temp.vam064_go(d, 'from public.mentor_profiles mp join public.people p on p.id=mp.person_id where not mp.is_sandbox and ',
      'from public.mentor_profiles mp join public.people p on p.id=mp.person_id where ', 1);
    if d like '%is_sandbox%' then raise exception 'VAM00064: % vẫn còn is_sandbox', f; end if;
    execute d;
  end loop;
end $go$;
do $go$
declare f text; d text;
begin
  foreach f in array array['public.vam123_round2_available(uuid)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := pg_temp.vam064_go(d, 'ms.status::text in (''withdrawn'', ''opted_out'') and not ms.is_sandbox)
     and not exists (select 1 from public.people px where px.id = a.person_id and px.is_sandbox);',
      'ms.status::text in (''withdrawn'', ''opted_out''));', 1);
    d := pg_temp.vam064_go(d, 'and m.mentee_person_id = a.person_id and m.status::text = ''active'' and not m.is_sandbox)',
      'and m.mentee_person_id = a.person_id and m.status::text = ''active'')', 1);
    d := pg_temp.vam064_go(d, 'in (''withdrawn'', ''opted_out'') and not m.is_sandbox) then',
      'in (''withdrawn'', ''opted_out'')) then', 1);
    d := pg_temp.vam064_go(d, 'if l.id is null or l.revoked_at is not null then return ''{}''::uuid[]; end if;
  if exists (select 1 from public.people px where px.id = l.mentor_person_id and px.is_sandbox) then return ''{}''::uuid[]; end if;',
      'if l.id is null or l.revoked_at is not null then return ''{}''::uuid[]; end if;', 1);
    if d like '%is_sandbox%' then raise exception 'VAM00064: % vẫn còn is_sandbox', f; end if;
    execute d;
  end loop;
end $go$;
do $go$
declare f text; d text;
begin
  foreach f in array array['public.vam084_recruitment_eligible_admins(uuid,text)', 'public.vam110_recruitment_eligible_admins(uuid,text,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := pg_temp.vam064_go(d, 'lower(btrim(p.email_primary)) = lower(btrim(au.email)) and not p.is_sandbox',
      'lower(btrim(p.email_primary)) = lower(btrim(au.email))', 1);
    if d like '%is_sandbox%' then raise exception 'VAM00064: % vẫn còn is_sandbox', f; end if;
    execute d;
  end loop;
end $go$;
do $go$
declare f text; d text;
begin
  foreach f in array array['public.vam084_list_recruitment_participants(uuid,text)', 'public.vam110_list_recruitment_participants(uuid,text,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := pg_temp.vam064_go(d, 'where lower(btrim(pp.email_primary)) = lower(btrim(au.email)) and not pp.is_sandbox',
      'where lower(btrim(pp.email_primary)) = lower(btrim(au.email))', 1);
    if d like '%is_sandbox%' then raise exception 'VAM00064: % vẫn còn is_sandbox', f; end if;
    execute d;
  end loop;
end $go$;

-- 2. Hai view: định nghĩa trước 20261218110000.
create or replace view public.v_mentee_monthly_tracking with (security_invoker = on) as
 select season_id, mentee_person_id, meeting_month, count(id) as valid_recap_count
   from public.mentoring_recaps
  where coalesce(trim(both from lower(status)), ''::text) = any (array[''::text, 'submitted'::text, 'needs_review'::text])
    and mentee_person_id is not null
  group by season_id, mentee_person_id, meeting_month;
create or replace view public.v_monthly_activity_summary with (security_invoker = on) as
 select season_id, meeting_month, count(*) as recap_count,
    count(distinct mentee_person_id) as active_mentee_count,
    count(distinct mentor_person_id) as active_mentor_count
   from public.mentoring_recaps
  where status = any (array['submitted'::text, 'needs_review'::text])
  group by season_id, meeting_month;

-- 3. Hàm mã thành viên mentor: về bản gốc 20261101200000 (quyền giữ nguyên).
create or replace function public.vam124_mentor_profile_member_code()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.vam124_auto_member_code(new.person_id, 'R');
  return new;
end;
$$;

-- 4. Trigger, cột (chỉ mục đi theo cột), bảng, hàm. Không dùng CASCADE: còn gì phụ thuộc thì lỗi và rollback.
do $$
declare r record;
begin
  for r in select t.tgname, t.tgrelid::regclass::text as tbl from pg_trigger t
            where t.tgname in ('zz_vam_sandbox_guard', 'zz_vam_sandbox_deny') and not t.tgisinternal loop
    execute format('drop trigger %I on %s', r.tgname, r.tbl);
  end loop;
  for r in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'is_sandbox' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') loop
    execute format('alter table public.%I drop column is_sandbox', r.relname);
  end loop;
end $$;
drop table public.sandbox_testers;
drop function public.vam_sandbox_reset();
drop function public.vam_sandbox_seed();
drop function public.vam_sandbox_status();
drop function public.vam_sandbox_attach(regclass, boolean);
drop function public.vam_sandbox_guard_row();
drop function public.vam_sandbox_deny();
drop function public.vam_sandbox_request();

-- 5. Tự kiểm.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosrc ilike '%sandbox%';
  if v is not null then raise exception 'VAM00064: hàm còn nhắc sandbox: %', v; end if;
  if exists (select 1 from pg_trigger where tgname like 'zz_vam_sandbox%')
     or exists (select 1 from information_schema.columns where table_schema = 'public' and column_name = 'is_sandbox') then
    raise exception 'VAM00064: còn trigger / cột khu thử';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
