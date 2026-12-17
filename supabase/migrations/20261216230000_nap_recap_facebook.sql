-- =============================================================================
-- Nạp recap tự động từ group Facebook (chạy hằng tuần từ MacBook) + xuất cho knowledge base
-- =============================================================================
-- DÁN TRƯỚC KHI MERGE PR (hai thẻ mới trên /operations/monthly đọc hai bảng mới), trong 22:00–07:00.
--
-- CỘNG THÊM: 2 cột nullable + 1 chỉ mục trên mentoring_recaps, 3 bảng mới, các hàm mới.
-- KHÔNG sửa dòng nào có sẵn (kể cả điền fb_post_id cho dòng cũ: chống trùng với dòng cũ dựa
-- trên recap_url, không cần điền ngược). Chạy lại lần hai vô hại.
--
-- Sau khi áp, bot CHƯA gọi được gì: recap_sync_config rỗng. Bật bằng tay, một lần:
--   insert into public.recap_sync_config(bot_user_id) values ('<auth.users.id của recap-bot>');
-- Thu hồi: delete from public.recap_sync_config;
-- =============================================================================

begin;

alter table public.mentoring_recaps
  add column if not exists fb_post_id text,
  add column if not exists fb_content_hash text;

comment on column public.mentoring_recaps.fb_post_id is
  'Id bài trong group Facebook (từ recap_url). Do nap_recap_facebook ghi; dòng cũ có thể null.';
comment on column public.mentoring_recaps.fb_content_hash is
  'Băm nội dung bài lúc nạp, để phát hiện bài bị sửa sau khi nạp.';

-- Buổi nhóm: một bài, mỗi mentee một dòng → khoá là (bài, mentee).
create unique index if not exists mentoring_recaps_fb_post_mentee_key
  on public.mentoring_recaps (fb_post_id, mentee_person_id) nulls not distinct
  where fb_post_id is not null;

create table if not exists public.recap_sync_config (
  bot_user_id uuid primary key
);
alter table public.recap_sync_config enable row level security;
revoke all on public.recap_sync_config from public, anon, authenticated;

create table if not exists public.recap_sync_runs (
  id uuid primary key default gen_random_uuid(),
  season_code text not null,
  ran_at timestamptz not null default now(),
  posts_read integer not null default 0,
  inserted integer not null default 0,
  needs_review integer not null default 0,
  duplicate integer not null default 0,
  pending integer not null default 0,
  skipped_existing integer not null default 0,
  skipped_deleted integer not null default 0,
  error_code text
);
alter table public.recap_sync_runs enable row level security;
revoke all on public.recap_sync_runs from public, anon, authenticated;
grant select on public.recap_sync_runs to authenticated;
drop policy if exists recap_sync_runs_read on public.recap_sync_runs;
create policy recap_sync_runs_read on public.recap_sync_runs for select to authenticated
  using (public.is_admin_role(array['core_team','admin','super_admin']) and public.admin_can_access_season(season_code));

create table if not exists public.recap_sync_pending (
  id uuid primary key default gen_random_uuid(),
  season_code text not null,
  fb_post_id text not null,
  mentee_code text not null default '',
  reason text not null check (reason in ('khong_co_cap','nhieu_cap','diem_thap','da_sua')),
  suggestion text,
  recap_url text not null,
  meeting_date date not null,
  posted_date date,
  post_content text,
  content_hash text,
  state text not null default 'cho' check (state in ('cho','da_ghep','bo_qua')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  unique (fb_post_id, mentee_code, reason)
);
alter table public.recap_sync_pending enable row level security;
revoke all on public.recap_sync_pending from public, anon, authenticated;
grant select on public.recap_sync_pending to authenticated;
drop policy if exists recap_sync_pending_read on public.recap_sync_pending;
create policy recap_sync_pending_read on public.recap_sync_pending for select to authenticated
  using (public.is_admin_role(array['core_team','admin','super_admin']) and public.admin_can_access_season(season_code));

-- So tên: chữ thường, bỏ dấu, gộp khoảng trắng.
create or replace function public.recap_sync_norm(p text)
returns text
language sql
immutable
set search_path = pg_catalog
as $fn$
  select btrim(regexp_replace(
    replace(regexp_replace(normalize(lower(coalesce(p, '')), NFD), '[\u0300-\u036f]', '', 'g'), 'đ', 'd'),
    '\s+', ' ', 'g'));
$fn$;

create or replace function public.recap_sync_assert_bot()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if auth.uid() is null or not exists (select 1 from public.recap_sync_config where bot_user_id = auth.uid()) then
    raise exception 'recap_sync: không có quyền' using errcode = '42501';
  end if;
end;
$fn$;

create or replace function public.nap_recap_facebook(
  p_rows jsonb,
  p_dry_run boolean default true,
  p_season text default 'UEHM-S12'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_season uuid;
  v_run uuid;
  r jsonb;
  c record;
  v_post text; v_url text; v_hash text; v_date date; v_posted date;
  v_codes text[]; v_mentee_codes text[]; v_mentor_codes text[];
  v_targets text[]; v_code text;
  v_ten_mentee text; v_ten_mentor text;
  v_match record; v_n integer; v_score numeric; v_mismatch boolean;
  v_reason text; v_status text; v_notes text; v_dup uuid;
  n_read integer := 0; n_ins integer := 0; n_review integer := 0; n_dup integer := 0;
  n_pending integer := 0; n_exist integer := 0; n_deleted integer := 0;
  v_mentees uuid[] := '{}'; v_mentors uuid[] := '{}';
  v_month text := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM');
  v_result jsonb;
begin
  perform public.recap_sync_assert_bot();
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'recap_sync: p_rows phải là mảng';
  end if;
  if jsonb_array_length(p_rows) > 300 then
    raise exception 'recap_sync: tối đa 300 bài mỗi lần';
  end if;
  select id into v_season from public.seasons where code = p_season;
  if v_season is null then
    raise exception 'recap_sync: không thấy mùa %', p_season;
  end if;

  perform pg_advisory_xact_lock(hashtext('nap_recap_facebook'));

  begin  -- khối con: chạy thử thì huỷ nguyên khối này ở cuối
    for r in select value from jsonb_array_elements(p_rows) loop
      n_read := n_read + 1;
      v_post := r->>'fb_post_id';
      v_url := r->>'recap_url';
      v_hash := r->>'content_hash';
      v_date := (r->>'meeting_date')::date;
      v_posted := (r->>'posted_date')::date;
      if v_post is null or v_post !~ '^[0-9]+$' or coalesce(v_url, '') = ''
         or v_date is null or v_posted is null or coalesce(v_hash, '') = '' then
        raise exception 'recap_sync: bài thứ % thiếu hoặc sai trường bắt buộc', n_read;
      end if;
      if r ? 'meeting_month' and r->>'meeting_month' <> to_char(v_date, 'YYYY-MM') then
        raise exception 'recap_sync: meeting_month không khớp meeting_date (bài thứ %)', n_read;
      end if;

      -- Bài từng bị xoá mềm: không bao giờ nạp lại, kể cả dòng cũ chưa có fb_post_id.
      if exists (
        select 1 from public.mentoring_recaps x
        where x.status = 'deleted'
          and (x.fb_post_id = v_post or x.recap_url ~ ('/(posts|permalink)/' || v_post || '([/?#]|$)'))
      ) then
        n_deleted := n_deleted + 1;
        continue;
      end if;
      -- Dòng cũ (trước tính năng này) đã trỏ tới bài: coi là đã có.
      if exists (
        select 1 from public.mentoring_recaps x
        where x.fb_post_id is null
          and x.recap_url ~ ('/(posts|permalink)/' || v_post || '([/?#]|$)')
      ) then
        n_exist := n_exist + 1;
        continue;
      end if;
      -- Bài đã nạp mà nội dung đổi: không ghi đè, báo cho admin.
      if exists (select 1 from public.mentoring_recaps x
                 where x.fb_post_id = v_post and x.fb_content_hash is distinct from v_hash) then
        insert into public.recap_sync_pending
          (season_code, fb_post_id, reason, recap_url, meeting_date, posted_date, post_content, content_hash)
        values (p_season, v_post, 'da_sua', v_url, v_date, v_posted, r->>'post_content', v_hash)
        on conflict do nothing;
        if found then n_pending := n_pending + 1; else n_exist := n_exist + 1; end if;
        continue;
      end if;

      select coalesce(array_agg(distinct upper(value)), '{}') into v_codes
        from jsonb_array_elements_text(coalesce(r->'codes', '[]'::jsonb));
      -- Vai của mã lấy từ cặp trong mùa, không đoán theo chữ cái của mã.
      select coalesce(array_agg(distinct p.member_code), '{}') into v_mentee_codes
        from public.matches m join public.people p on p.id = m.mentee_person_id
        where m.season_id = v_season and p.member_code = any (v_codes);
      select coalesce(array_agg(distinct p.member_code), '{}') into v_mentor_codes
        from public.matches m join public.people p on p.id = m.mentor_person_id
        where m.season_id = v_season and p.member_code = any (v_codes);

      v_ten_mentee := public.recap_sync_norm(r->>'ten_mentee');
      v_ten_mentor := public.recap_sync_norm(r->>'ten_mentor');
      v_targets := case when cardinality(v_mentee_codes) = 0 then array[''] else v_mentee_codes end;

      foreach v_code in array v_targets loop
        v_reason := null; v_match := null; v_mismatch := false; v_score := 0;

        if exists (select 1 from public.recap_sync_pending q
                   where q.fb_post_id = v_post and q.mentee_code = v_code and q.state <> 'cho') then
          n_exist := n_exist + 1;
          continue;
        end if;

        select count(*) into v_n
        from public.matches m
        join public.people pe on pe.id = m.mentee_person_id
        join public.people po on po.id = m.mentor_person_id
        where m.season_id = v_season
          and (m.status = 'active' or (m.status = 'dropped' and m.ended_at::date >= v_date))
          and case when v_code <> '' then pe.member_code = v_code
                   else v_ten_mentee <> '' and public.recap_sync_norm(pe.full_name) = v_ten_mentee end
          -- nhiều cặp cùng mentee: mã mentor trong bài (nếu có) chọn cặp
          and (cardinality(v_mentor_codes) = 0 or po.member_code = any (v_mentor_codes) or (
                select count(*) from public.matches m2
                where m2.season_id = v_season and m2.mentee_person_id = m.mentee_person_id
                  and (m2.status = 'active' or (m2.status = 'dropped' and m2.ended_at::date >= v_date))) = 1);

        if v_n = 0 then
          v_reason := 'khong_co_cap';
        elsif v_n > 1 then
          v_reason := 'nhieu_cap';
        else
          select m.id, m.mentee_person_id, m.mentor_person_id,
                 public.recap_sync_norm(pe.full_name) as ten_mentee,
                 public.recap_sync_norm(po.full_name) as ten_mentor,
                 po.member_code as ma_mentor
          into v_match
          from public.matches m
          join public.people pe on pe.id = m.mentee_person_id
          join public.people po on po.id = m.mentor_person_id
          where m.season_id = v_season
            and (m.status = 'active' or (m.status = 'dropped' and m.ended_at::date >= v_date))
            and case when v_code <> '' then pe.member_code = v_code
                     else public.recap_sync_norm(pe.full_name) = v_ten_mentee end
            and (cardinality(v_mentor_codes) = 0 or po.member_code = any (v_mentor_codes) or (
                  select count(*) from public.matches m2
                  where m2.season_id = v_season and m2.mentee_person_id = m.mentee_person_id
                    and (m2.status = 'active' or (m2.status = 'dropped' and m2.ended_at::date >= v_date))) = 1);

          if v_code = '' then
            v_score := 0.5;  -- chỉ khớp tên mentee duy nhất: trần 0,5
          else
            v_score := 0.6;
            if cardinality(v_mentor_codes) > 0 then
              if v_match.ma_mentor = any (v_mentor_codes) then
                v_score := v_score + 0.2;
              else
                v_score := v_score - 0.4; v_mismatch := true;
              end if;
            end if;
            if v_ten_mentee <> '' and v_ten_mentee = v_match.ten_mentee then v_score := v_score + 0.2; end if;
            if v_ten_mentor <> '' and v_ten_mentor = v_match.ten_mentor then v_score := v_score + 0.2; end if;
          end if;
          if coalesce((r->>'date_fallback')::boolean, false) then v_score := v_score - 0.1; end if;
          if v_score < 0.5 then v_reason := 'diem_thap'; end if;
        end if;

        if v_reason is not null then
          insert into public.recap_sync_pending
            (season_code, fb_post_id, mentee_code, reason, suggestion, recap_url, meeting_date, posted_date, post_content, content_hash)
          values (p_season, v_post, v_code, v_reason,
                  case when v_mismatch then 'Mã mentor trong bài không phải mentor của cặp' end,
                  v_url, v_date, v_posted, r->>'post_content', v_hash)
          on conflict do nothing;
          if found then n_pending := n_pending + 1; else n_exist := n_exist + 1; end if;
          continue;
        end if;

        if exists (select 1 from public.mentoring_recaps x
                   where x.fb_post_id = v_post and x.mentee_person_id = v_match.mentee_person_id) then
          n_exist := n_exist + 1;
          continue;
        end if;

        -- Cùng buổi đã nhập tay / Excel: ghi là duplicate để đối chiếu.
        select x.id into v_dup from public.mentoring_recaps x
          where x.match_id = v_match.id and x.recap_source = 'admin_input'
            and x.status in ('submitted', 'needs_review')
            and abs(x.meeting_date - v_date) <= 1
          order by x.created_at limit 1;

        v_status := case when v_dup is not null then 'duplicate'
                         when v_score >= 0.8 and not v_mismatch then 'submitted'
                         else 'needs_review' end;
        v_notes := concat_ws('; ',
          'diem_ghep=' || v_score,
          case when coalesce((r->>'date_fallback')::boolean, false) then 'ngay_gap=ngay_dang' end,
          case when v_mismatch then 'ma_mentor_lech' end,
          case when v_dup is not null then 'trung_voi=' || v_dup end);

        insert into public.mentoring_recaps
          (season_id, match_id, mentor_person_id, mentee_person_id, meeting_date, meeting_month, recap_url,
           recap_source, status, meeting_type, issue_flag, captured_by, posted_date, post_content, admin_notes,
           fb_post_id, fb_content_hash)
        values
          (v_season, v_match.id, v_match.mentor_person_id, v_match.mentee_person_id, v_date, to_char(v_date, 'YYYY-MM'), v_url,
           'facebook_group', v_status,
           case when cardinality(v_mentee_codes) > 1 then 'group' else '1on1_primary' end,
           v_status = 'needs_review', 'auto-fb-sync', v_posted, r->>'post_content', v_notes,
           v_post, v_hash);

        if v_status = 'submitted' then
          n_ins := n_ins + 1;
        elsif v_status = 'needs_review' then
          n_review := n_review + 1;
        else
          n_dup := n_dup + 1;
        end if;
        if v_status <> 'duplicate' then
          v_mentees := v_mentees || v_match.mentee_person_id;
          v_mentors := v_mentors || v_match.mentor_person_id;
        end if;
      end loop;
    end loop;

    insert into public.recap_sync_runs
      (season_code, posts_read, inserted, needs_review, duplicate, pending, skipped_existing, skipped_deleted)
    values (p_season, n_read, n_ins, n_review, n_dup, n_pending, n_exist, n_deleted)
    returning id into v_run;

    v_result := jsonb_build_object(
      'dry_run', p_dry_run, 'read', n_read, 'inserted', n_ins, 'needs_review', n_review,
      'duplicate', n_dup, 'pending', n_pending, 'skipped_existing', n_exist, 'skipped_deleted', n_deleted,
      'mentees', (select count(distinct u) from unnest(v_mentees) u),
      'mentors', (select count(distinct u) from unnest(v_mentors) u),
      'month', v_month,
      'month_mentees', (select count(distinct x.mentee_person_id) from public.mentoring_recaps x
                        where x.season_id = v_season and x.meeting_month = v_month
                          and x.status in ('submitted', 'needs_review')),
      'active_pairs', (select count(*) from public.matches m where m.season_id = v_season and m.status = 'active'));

    if p_dry_run then
      raise exception using errcode = 'RCDRY', message = 'dry run';
    end if;
    v_result := v_result || jsonb_build_object('run_id', v_run);
  exception when sqlstate 'RCDRY' then
    null;  -- mọi INSERT trong khối đã được huỷ; v_result giữ số liệu
  end;

  return v_result;
end;
$fn$;

-- Script gọi khi lần nạp hỏng, để thẻ "Lần nạp gần nhất" hiện lỗi. Chỉ nhận mã ngắn, không nhận văn bản tự do.
create or replace function public.ghi_loi_nap_recap(p_code text, p_season text default 'UEHM-S12')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.recap_sync_assert_bot();
  if p_code is null or p_code !~ '^[a-z0-9_]{1,60}$' then
    raise exception 'recap_sync: mã lỗi không hợp lệ';
  end if;
  insert into public.recap_sync_runs (season_code, error_code) values (p_season, p_code);
end;
$fn$;

-- Chỉ đọc. Trả nội dung recap của mùa + danh sách tên trong mùa để script che tên TRƯỚC khi ghi ra đĩa.
create or replace function public.xuat_recap_kb(
  p_tu timestamptz default null,
  p_season text default 'UEHM-S12'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_season uuid;
begin
  perform public.recap_sync_assert_bot();
  select id into v_season from public.seasons where code = p_season;
  if v_season is null then
    raise exception 'recap_sync: không thấy mùa %', p_season;
  end if;
  return jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'pair', coalesce(x.match_id, x.id), 'meeting_date', x.meeting_date,
        'meeting_month', x.meeting_month, 'content', x.post_content) order by x.meeting_date, x.id), '[]'::jsonb)
      from public.mentoring_recaps x
      where x.season_id = v_season
        and x.status in ('submitted', 'needs_review')
        and coalesce(btrim(x.post_content), '') <> ''
        and (p_tu is null or x.updated_at > p_tu)),
    'names', (select coalesce(jsonb_agg(distinct p.full_name), '[]'::jsonb)
      from public.people p
      where p.id in (
        select m.mentee_person_id from public.matches m where m.season_id = v_season
        union select m.mentor_person_id from public.matches m where m.season_id = v_season
        union select x.mentee_person_id from public.mentoring_recaps x where x.season_id = v_season
        union select x.mentor_person_id from public.mentoring_recaps x where x.season_id = v_season)));
end;
$fn$;

-- Thẻ "Chờ ghép": admin ghép tay theo mã mentee (dòng vào needs_review), hoặc bỏ qua (p_ma_mentee null).
create or replace function public.ghep_recap_cho(p_id uuid, p_ma_mentee text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  q public.recap_sync_pending%rowtype;
  v_season uuid; v_n integer; m record;
begin
  if not public.is_admin_role(array['core_team','admin','super_admin']) then
    raise exception 'KHONG_CO_QUYEN' using errcode = '42501';
  end if;
  select * into q from public.recap_sync_pending where id = p_id for update;
  if not found or q.state <> 'cho' then
    return jsonb_build_object('ok', false, 'code', 'DA_XU_LY');
  end if;
  if not public.admin_can_access_season(q.season_code) then
    raise exception 'KHONG_CO_QUYEN' using errcode = '42501';
  end if;

  if p_ma_mentee is null or q.reason = 'da_sua' then
    update public.recap_sync_pending set state = 'bo_qua', resolved_at = now(), resolved_by = auth.uid() where id = p_id;
    return jsonb_build_object('ok', true, 'code', 'BO_QUA');
  end if;

  select id into v_season from public.seasons where code = q.season_code;
  select count(*) into v_n
    from public.matches x join public.people p on p.id = x.mentee_person_id
    where x.season_id = v_season and p.member_code = upper(btrim(p_ma_mentee, ' #'))
      and (x.status = 'active' or (x.status = 'dropped' and x.ended_at::date >= q.meeting_date));
  if v_n <> 1 then
    return jsonb_build_object('ok', false, 'code', case when v_n = 0 then 'KHONG_CO_CAP' else 'NHIEU_CAP' end);
  end if;
  select x.id, x.mentee_person_id, x.mentor_person_id into m
    from public.matches x join public.people p on p.id = x.mentee_person_id
    where x.season_id = v_season and p.member_code = upper(btrim(p_ma_mentee, ' #'))
      and (x.status = 'active' or (x.status = 'dropped' and x.ended_at::date >= q.meeting_date));

  if exists (select 1 from public.mentoring_recaps x
             where x.fb_post_id = q.fb_post_id and (x.status = 'deleted' or x.mentee_person_id = m.mentee_person_id)) then
    return jsonb_build_object('ok', false, 'code', 'DA_CO');
  end if;

  insert into public.mentoring_recaps
    (season_id, match_id, mentor_person_id, mentee_person_id, meeting_date, meeting_month, recap_url,
     recap_source, status, issue_flag, captured_by, posted_date, post_content, admin_notes, fb_post_id, fb_content_hash)
  values
    (v_season, m.id, m.mentor_person_id, m.mentee_person_id, q.meeting_date, to_char(q.meeting_date, 'YYYY-MM'), q.recap_url,
     'facebook_group', 'needs_review', true, 'auto-fb-sync', q.posted_date, q.post_content, 'ghep_tay', q.fb_post_id, q.content_hash);

  update public.recap_sync_pending set state = 'da_ghep', resolved_at = now(), resolved_by = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true, 'code', 'DA_GHEP');
end;
$fn$;

revoke all on function public.recap_sync_norm(text) from public, anon, authenticated;
revoke all on function public.recap_sync_assert_bot() from public, anon, authenticated;
revoke all on function public.nap_recap_facebook(jsonb, boolean, text) from public, anon, authenticated;
revoke all on function public.ghi_loi_nap_recap(text, text) from public, anon, authenticated;
revoke all on function public.xuat_recap_kb(timestamptz, text) from public, anon, authenticated;
revoke all on function public.ghep_recap_cho(uuid, text) from public, anon, authenticated;
-- Bot đăng nhập bằng Auth nên mang vai authenticated; ai được gọi do recap_sync_assert_bot quyết.
grant execute on function public.nap_recap_facebook(jsonb, boolean, text) to authenticated;
grant execute on function public.ghi_loi_nap_recap(text, text) to authenticated;
grant execute on function public.xuat_recap_kb(timestamptz, text) to authenticated;
grant execute on function public.ghep_recap_cho(uuid, text) to authenticated;

do $tu_kiem$
begin
  if to_regclass('public.recap_sync_runs') is null or to_regclass('public.recap_sync_pending') is null
     or to_regclass('public.recap_sync_config') is null
     or to_regclass('public.mentoring_recaps_fb_post_mentee_key') is null then
    raise exception 'THIEU: bảng hoặc chỉ mục nạp recap chưa được tạo';
  end if;
  if has_function_privilege('anon', 'public.nap_recap_facebook(jsonb, boolean, text)', 'execute')
     or has_function_privilege('anon', 'public.xuat_recap_kb(timestamptz, text)', 'execute')
     or has_function_privilege('anon', 'public.ghep_recap_cho(uuid, text)', 'execute') then
    raise exception 'THIEU: anon vẫn gọi được hàm nạp recap';
  end if;
end;
$tu_kiem$;

commit;
