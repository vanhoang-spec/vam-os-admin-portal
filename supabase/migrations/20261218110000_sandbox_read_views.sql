-- VAM00058 đợt 2 · bổ sung sau rà: view đọc bảng có khu thử phải bỏ dòng thử.
-- Cần 20261218090000_sandbox_guard.sql áp trước (cột mentoring_recaps.is_sandbox).
--
-- Bộ lọc đọc ở cửa fetch (lớp 3) chỉ lọc BẢNG có khu thử; view đọc qua REST không được lọc.
-- Hai view dưới đọc thẳng mentoring_recaps → thêm "and not is_sandbox". Giữ nguyên cột, thứ tự
-- cột, điều kiện cũ, security_invoker và quyền (create or replace view giữ GRANT).
-- Chưa sửa (ghi trong PR): get_founder_intelligence_dashboard, get_operations_dashboard_data,
-- v_season_latest_closed_month (đọc season_monthly_kpis) và các RPC vam0xx/vam1xx.

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $precheck$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'mentoring_recaps' and column_name = 'is_sandbox'
  ) then
    raise exception 'PREREQ_MISSING: mentoring_recaps.is_sandbox (áp 20261218090000_sandbox_guard.sql trước)';
  end if;
end
$precheck$;

create or replace view public.v_mentee_monthly_tracking with (security_invoker = on) as
 select season_id,
    mentee_person_id,
    meeting_month,
    count(id) as valid_recap_count
   from public.mentoring_recaps
  where coalesce(trim(both from lower(status)), ''::text) = any (array[''::text, 'submitted'::text, 'needs_review'::text])
    and mentee_person_id is not null
    and not is_sandbox
  group by season_id, mentee_person_id, meeting_month;

create or replace view public.v_monthly_activity_summary with (security_invoker = on) as
 select season_id,
    meeting_month,
    count(*) as recap_count,
    count(distinct mentee_person_id) as active_mentee_count,
    count(distinct mentor_person_id) as active_mentor_count
   from public.mentoring_recaps
  where status = any (array['submitted'::text, 'needs_review'::text])
    and not is_sandbox
  group by season_id, meeting_month;
