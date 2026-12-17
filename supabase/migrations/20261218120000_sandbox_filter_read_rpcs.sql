-- VAM00058 đợt 2 (phần cuối): RPC đọc / báo cáo bỏ dòng thử (is_sandbox).
-- Cần 20261218090000_sandbox_guard.sql áp trước.
--
-- Cách làm: lấy định nghĩa HIỆN TẠI của từng hàm trên DB (pg_get_functiondef), thay đúng các đoạn
-- đã liệt kê dưới đây, rồi execute lại (create or replace). Chữ ký, quyền (GRANT), security,
-- search_path, volatility giữ nguyên vì phần còn lại của định nghĩa không đổi.
-- Mỗi đoạn thay phải xuất hiện ĐÚNG số lần ghi kèm, sai là raise → cả migration rollback,
-- không có chuyện sửa nửa vời khi hàm trên DB đã khác lúc soạn.
--
-- Đã lọc: get_operations_dashboard_data, get_founder_intelligence_dashboard,
--         vam104_offline_dashboard, vam118_offline_board, vam123_round2_available,
--         vam084/vam110 *_recruitment_eligible_admins, *_list_recruitment_participants.
-- vam104_match_capacity_guard để nguyên (đếm theo từng mentor; match thử chỉ thuộc mentor thử).
-- Không sửa (xem PR): v_season_latest_closed_month (season_monthly_kpis là bảng số chốt tay, không có
--   hàm/cron nào ghi), hàm ghi / trigger / kiểm tra theo id (vam071_*, vam084_grant/revoke, vam092, vam097,
--   vam098/099/101/102/105/107, vam104_save/match_capacity_guard, vam113, vam116, vam117, vam119, vam121,
--   vam_custom_form_*, ...).

do $mig$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'matches' and column_name = 'is_sandbox'
  ) then
    raise exception 'PREREQ_MISSING: is_sandbox (áp 20261218090000_sandbox_guard.sql trước)';
  end if;
end
$mig$;

create or replace function pg_temp.vam058_patch(p_def text, p_old text, p_new text, p_expected int)
returns text language plpgsql as $f$
declare v_n int;
begin
  v_n := (length(p_def) - length(replace(p_def, p_old, ''))) / length(p_old);
  if v_n <> p_expected then
    raise exception 'VAM058_PATCH: "%" xuất hiện % lần, cần %', p_old, v_n, p_expected;
  end if;
  return replace(p_def, p_old, p_new);
end
$f$;

-- 1. get_operations_dashboard_data
do $mig$
declare d text := pg_get_functiondef('public.get_operations_dashboard_data(text)'::regprocedure);
begin
  if d like '%is_sandbox%' then raise notice 'get_operations_dashboard_data đã lọc, bỏ qua'; return; end if;
  d := pg_temp.vam058_patch(d, 'from public.people', 'from public.people where not is_sandbox', 1);
  d := pg_temp.vam058_patch(d, 'from public.mentee_profiles', 'from public.mentee_profiles where not is_sandbox', 1);
  -- matches / recaps / events của mùa (3 khối danh sách)
  d := pg_temp.vam058_patch(d, '          where season_id = v_season_id', '          where season_id = v_season_id and not is_sandbox', 3);
  d := pg_temp.vam058_patch(d, 'from public.event_participations ep',
                               'from (select * from public.event_participations where not is_sandbox) ep', 2);
  d := pg_temp.vam058_patch(d, 'where mr.season_id = v_season_id', 'where not mr.is_sandbox and mr.season_id = v_season_id', 6);
  d := pg_temp.vam058_patch(d, 'where m.season_id = v_season_id', 'where not m.is_sandbox and m.season_id = v_season_id', 2);
  d := pg_temp.vam058_patch(d, 'where e.season_id = v_season_id', 'where not e.is_sandbox and e.season_id = v_season_id', 2);
  execute d;
end
$mig$;

-- 2. get_founder_intelligence_dashboard
do $mig$
declare d text := pg_get_functiondef('public.get_founder_intelligence_dashboard(text)'::regprocedure);
begin
  if d like '%is_sandbox%' then raise notice 'get_founder_intelligence_dashboard đã lọc, bỏ qua'; return; end if;
  d := pg_temp.vam058_patch(d, 'select season_id from public.matches where season_id is not null',
                               'select season_id from public.matches where season_id is not null and not is_sandbox', 1);
  d := pg_temp.vam058_patch(d, 'select season_id from public.mentoring_recaps where season_id is not null',
                               'select season_id from public.mentoring_recaps where season_id is not null and not is_sandbox', 1);
  d := pg_temp.vam058_patch(d, 'select season_id from public.events where season_id is not null',
                               'select season_id from public.events where season_id is not null and not is_sandbox', 1);
  d := pg_temp.vam058_patch(d, 'select season_id from public.event_participations where season_id is not null',
                               'select season_id from public.event_participations where season_id is not null and not is_sandbox', 1);
  d := pg_temp.vam058_patch(d, 'into v_total_mentors from public.mentor_profiles;',
                               'into v_total_mentors from public.mentor_profiles where not is_sandbox;', 1);
  d := pg_temp.vam058_patch(d, 'into v_total_mentees from public.mentee_profiles;',
                               'into v_total_mentees from public.mentee_profiles where not is_sandbox;', 1);
  -- 3 đếm vô hướng + CTE am (mentee im lặng) + CTE active_matches
  d := pg_temp.vam058_patch(d, 'where (v_season_id is null or m.season_id = v_season_id)',
                               'where not m.is_sandbox and (v_season_id is null or m.season_id = v_season_id)', 5);
  -- tháng chọn + CTE rm + CTE recaps_month
  d := pg_temp.vam058_patch(d, 'where (v_season_id is null or mr.season_id = v_season_id)',
                               'where not mr.is_sandbox and (v_season_id is null or mr.season_id = v_season_id)', 3);
  -- mentor_rows, mentor_metrics / mentee_rows, mentee_metrics
  d := pg_temp.vam058_patch(d, 'from public.mentor_profiles mp',
                               'from (select * from public.mentor_profiles where not is_sandbox) mp', 2);
  d := pg_temp.vam058_patch(d, 'from public.mentee_profiles mp',
                               'from (select * from public.mentee_profiles where not is_sandbox) mp', 2);
  -- data_quality_flags
  d := pg_temp.vam058_patch(d, 'where (v_season_id is null or season_id=v_season_id) and',
                               'where not is_sandbox and (v_season_id is null or season_id=v_season_id) and', 2);
  execute d;
end
$mig$;

-- 3 + 4. Bảng phỏng vấn offline (vam104 cũ, vam118 hiện dùng): đếm match đang chạy, sức chứa, ứng viên
do $mig$
declare
  f text;
  d text;
begin
  foreach f in array array['public.vam104_offline_dashboard(uuid,uuid)',
                           'public.vam118_offline_board(uuid,uuid,uuid[],boolean)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if d like '%is_sandbox%' then raise notice '% đã lọc, bỏ qua', f; continue; end if;
    d := pg_temp.vam058_patch(d, 'from public.mentor_profiles mp join public.people p on p.id=mp.person_id where ',
                                 'from public.mentor_profiles mp join public.people p on p.id=mp.person_id where not mp.is_sandbox and ', 1);
    d := pg_temp.vam058_patch(d, 'and m.season_id=p_season and m.status=''active''',
                                 'and m.season_id=p_season and m.status=''active'' and not m.is_sandbox', 1);
    d := pg_temp.vam058_patch(d, 'where b.season_id=p_season and b.status=''booked''',
                                 'where b.season_id=p_season and b.status=''booked'' and not b.is_sandbox', 1);
    execute d;
  end loop;
end
$mig$;

-- 5. Vòng 2: mentor thử / match thử / người thử không xuất hiện, không ảnh hưởng danh sách người thật
do $mig$
declare d text := pg_get_functiondef('public.vam123_round2_available(uuid)'::regprocedure);
begin
  if d like '%is_sandbox%' then raise notice 'vam123_round2_available đã lọc, bỏ qua'; return; end if;
  d := pg_temp.vam058_patch(d, 'if l.id is null or l.revoked_at is not null then return ''{}''::uuid[]; end if;',
    'if l.id is null or l.revoked_at is not null then return ''{}''::uuid[]; end if;
  if exists (select 1 from public.people px where px.id = l.mentor_person_id and px.is_sandbox) then return ''{}''::uuid[]; end if;', 1);
  d := pg_temp.vam058_patch(d, 'in (''withdrawn'', ''opted_out'')) then',
                               'in (''withdrawn'', ''opted_out'') and not m.is_sandbox) then', 1);
  d := pg_temp.vam058_patch(d, 'and m.mentee_person_id = a.person_id and m.status::text = ''active'')',
                               'and m.mentee_person_id = a.person_id and m.status::text = ''active'' and not m.is_sandbox)', 1);
  d := pg_temp.vam058_patch(d, 'ms.status::text in (''withdrawn'', ''opted_out''));',
    'ms.status::text in (''withdrawn'', ''opted_out'') and not ms.is_sandbox)
     and not exists (select 1 from public.people px where px.id = a.person_id and px.is_sandbox);', 1);
  execute d;
end
$mig$;

-- 6. Danh sách admin tuyển chọn: không nối tới people thử khi tra tên / quyền theo email
do $mig$
declare
  f text;
  d text;
begin
  foreach f in array array['public.vam084_recruitment_eligible_admins(uuid,text)',
                           'public.vam110_recruitment_eligible_admins(uuid,text,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if d like '%is_sandbox%' then raise notice '% đã lọc, bỏ qua', f; continue; end if;
    d := pg_temp.vam058_patch(d, 'lower(btrim(p.email_primary)) = lower(btrim(au.email))',
                                 'lower(btrim(p.email_primary)) = lower(btrim(au.email)) and not p.is_sandbox', 1);
    execute d;
  end loop;
  foreach f in array array['public.vam084_list_recruitment_participants(uuid,text)',
                           'public.vam110_list_recruitment_participants(uuid,text,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if d like '%is_sandbox%' then raise notice '% đã lọc, bỏ qua', f; continue; end if;
    d := pg_temp.vam058_patch(d, 'where lower(btrim(pp.email_primary)) = lower(btrim(au.email))',
                                 'where lower(btrim(pp.email_primary)) = lower(btrim(au.email)) and not pp.is_sandbox', 1);
    execute d;
  end loop;
end
$mig$;

-- selfcheck
do $mig$
declare r record;
begin
  for r in
    select p.oid::regprocedure as f, p.prosrc
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('get_operations_dashboard_data', 'get_founder_intelligence_dashboard',
                         'vam104_offline_dashboard', 'vam118_offline_board', 'vam123_round2_available',
                         'vam084_recruitment_eligible_admins', 'vam110_recruitment_eligible_admins',
                         'vam084_list_recruitment_participants', 'vam110_list_recruitment_participants')
  loop
    if r.prosrc not like '%is_sandbox%' then
      raise exception 'SELFCHECK: % chưa lọc is_sandbox', r.f;
    end if;
  end loop;
end
$mig$;
