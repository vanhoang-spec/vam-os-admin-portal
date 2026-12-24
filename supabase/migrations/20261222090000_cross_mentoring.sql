-- VAM00061 giai đoạn 1: Cross Mentoring — bảng và hàm nguyên tử. Chưa có giao diện, form hay mail.
--
-- CHỈ CỘNG THÊM: 6 bảng + hàm mới, không chạm bảng / dữ liệu đang có.
--
--   cross_mentee_registrations  mỗi lần Mentee gửi form = một dòng (một nhu cầu)
--   cross_mentor_registrations  mỗi email một dòng trong một mùa, gửi lại thì cập nhật
--   cross_groups                nhóm; mã UEHCRM#### chạy chung mọi mùa
--   cross_group_members         đăng ký nào ở nhóm nào; bỏ ra thì đóng dòng, không xoá
--   cross_group_logs            lịch sử; giữ lại cả khi nhóm nháp đã xoá
--   cross_field_lists           danh mục lĩnh vực Admin đã sửa, mỗi mùa một dòng; mùa chưa có dòng = 9 ngành mặc định
--
-- MỘT KHOÁ CHUNG cho mọi thao tác ghi nhóm (vam_cross_lock). Mã nhóm, "một đăng ký một nhóm" và hạn mức
-- mentor đều là phép "đọc rồi mới ghi" trên nhiều dòng; khoá riêng từng thứ thì phải giữ đúng thứ tự khoá ở
-- mọi hàm để không kẹt nhau. Chỉ vài người BTC thao tác nên xếp hàng một lối không đáng kể. Unique index bên
-- dưới là lưới cuối nếu có ai ghi thẳng vào bảng.
--
-- Quyền: chỉ máy chủ (service_role) gọi; từng hàm kiểm lại người thao tác bằng vam084_operator_for_season
-- (admin / core team đang hoạt động và có phạm vi vận hành mùa đó). Vượt hạn mức mentor và sửa danh
-- mục lĩnh vực: chỉ admin trở lên.
--
-- Khu thử (x-vam-sandbox): cả 6 bảng chặn ghi. Cho nhóm thử lấy mã thì mã thật bị nhảy số.
--
-- Lỗi nghiệp vụ mang tiền tố CROSS_*: lib/cross-mentoring-core.ts đọc tiền tố để hiện chữ cho người dùng.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regprocedure('public.vam_sandbox_attach(regclass, boolean)') is null then
    raise exception 'PREREQ_MISSING: cần migration 20261218090000 (vam_sandbox_attach)';
  end if;
  if to_regprocedure('public.vam084_operator_for_season(uuid, uuid)') is null then
    raise exception 'PREREQ_MISSING: không thấy vam084_operator_for_season';
  end if;
  if to_regclass('public.custom_form_responses') is null or to_regclass('public.matches') is null then
    raise exception 'PREREQ_MISSING: thiếu custom_form_responses hoặc matches';
  end if;
end
$preflight$;

-- ── Bảng ────────────────────────────────────────────────────────────────────

-- Lựa chọn (ngành, chủ đề, mức độ...) lưu đúng chữ của form và KHÔNG liệt kê trong CHECK: BTC sửa được câu
-- hỏi của form, danh sách đóng ở đây sẽ làm rơi đăng ký ngay sau lần sửa đầu tiên.
create table if not exists public.cross_mentee_registrations (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id),
  form_response_id uuid unique references public.custom_form_responses(id) on delete set null,
  person_id uuid references public.people(id) on delete set null,
  -- Từng gắn hồ sơ. person_id rỗng + had_profile = hồ sơ đã bị xoá khỏi hệ thống (không chọn cho nhóm mới);
  -- person_id rỗng + chưa từng có = "Chưa có hồ sơ" (vẫn gom được).
  had_profile boolean not null default false,
  full_name text not null check (btrim(full_name) <> ''),
  email text not null check (email = lower(btrim(email)) and email <> ''),
  phone text,
  year_of_study text,
  mentee_code text,
  primary_mentor_name text,
  industry text,
  position text,
  topics text[] not null default '{}',
  topic_other text,
  problem text,
  goal text,
  level text,
  talked_to_primary text,
  meeting_format text,
  -- Nguyên câu trả lời lúc gửi: sửa form sau này không làm mất nội dung đăng ký đã có.
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cross_mentee_registrations_season_idx
  on public.cross_mentee_registrations (season_id, submitted_at);
create index if not exists cross_mentee_registrations_person_idx
  on public.cross_mentee_registrations (person_id) where person_id is not null;

create table if not exists public.cross_mentor_registrations (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id),
  form_response_id uuid unique references public.custom_form_responses(id) on delete set null,
  person_id uuid references public.people(id) on delete set null,
  had_profile boolean not null default false,
  full_name text not null check (btrim(full_name) <> ''),
  email text not null check (email = lower(btrim(email)) and email <> ''),
  phone text,
  gender text check (gender in ('male', 'female')),
  company text,
  job_title text,
  years_experience text,
  industries text[] not null default '{}',
  industry_other text,
  expertise text,
  topics text,
  max_groups_per_month smallint not null check (max_groups_per_month in (1, 2)),
  meeting_format text,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cross_mentor_registrations_season_email_key unique (season_id, email)
);
create index if not exists cross_mentor_registrations_person_idx
  on public.cross_mentor_registrations (person_id) where person_id is not null;

create table if not exists public.cross_groups (
  id uuid primary key default gen_random_uuid(),
  code_number integer not null unique check (code_number > 0),
  -- Quá 9999 thì mã dài ra 5 chữ số; lpad một mình sẽ cắt cụt và làm trùng mã.
  code text not null generated always as (
    'UEHCRM' || lpad(code_number::text, greatest(4, length(code_number::text)), '0')
  ) stored unique,
  season_id uuid not null references public.seasons(id),
  -- TÊN ngành tại lúc chọn, không phải khoá ngoại: sửa / xoá danh mục không đổi nhóm đã có.
  field text check (btrim(field) <> '' and char_length(field) <= 200),
  mentor_registration_id uuid references public.cross_mentor_registrations(id),
  status text not null default 'draft' check (status in ('draft', 'finalized', 'sent', 'cancelled')),
  -- Tháng (giờ Việt Nam, ngày đầu tháng) mà nhóm chiếm một chỗ của mentor. Rỗng khi còn nháp.
  counted_month date check (extract(day from counted_month) = 1),
  -- Admin đã đồng ý vượt hạn mức cho đúng mentor đang gán. Đổi mentor thì xoá.
  quota_override_by uuid references public.admin_users(id) on delete set null,
  quota_override_at timestamptz,
  -- Lý do hiện hành cho việc nhóm quá 4 mentee; về lại 4 thì xoá. Từng lần vượt nằm trong cross_group_logs.
  over_limit_reason text check (btrim(over_limit_reason) <> ''),
  finalized_at timestamptz,
  -- Lá thư đầu tiên ĐÃ đi (giai đoạn 4 ghi). Gửi được một phần thì nhóm vẫn "Đã chốt" nhưng mã đã tới tay
  -- người nhận: từ lúc này không xoá được nữa, nếu không mã được cấp lại cho nhóm khác.
  first_mail_at timestamptz,
  sent_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  created_by uuid references public.admin_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cross_groups_ready_check check (
    status in ('draft', 'cancelled')
    or (field is not null and mentor_registration_id is not null and counted_month is not null and finalized_at is not null)
  ),
  constraint cross_groups_cancel_check check (
    status <> 'cancelled' or (cancelled_at is not null and btrim(coalesce(cancel_reason, '')) <> '')
  )
);
create index if not exists cross_groups_season_idx on public.cross_groups (season_id, created_at desc);
create index if not exists cross_groups_mentor_month_idx
  on public.cross_groups (mentor_registration_id, counted_month) where status in ('finalized', 'sent');

create table if not exists public.cross_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cross_groups(id) on delete cascade,
  registration_id uuid not null references public.cross_mentee_registrations(id),
  added_by uuid references public.admin_users(id) on delete set null,
  added_at timestamptz not null default now(),
  -- Rỗng = đăng ký đang thuộc nhóm. Có giá trị = đã bỏ khỏi nhóm / trả về Chờ gom khi hủy nhóm.
  ended_at timestamptz,
  end_kind text check (end_kind in ('removed', 'group_cancelled')),
  end_reason text,
  ended_by uuid references public.admin_users(id) on delete set null,
  constraint cross_group_members_end_check check ((ended_at is null) = (end_kind is null))
);
create unique index if not exists cross_group_members_one_group_key
  on public.cross_group_members (registration_id) where ended_at is null;
create index if not exists cross_group_members_group_idx on public.cross_group_members (group_id);

-- group_id KHÔNG có khoá ngoại: xoá nhóm nháp vẫn phải giữ lịch sử. Mã được cấp lại nên tra theo group_id.
create table if not exists public.cross_group_logs (
  id bigint generated always as identity primary key,
  group_id uuid not null,
  group_code text not null,
  season_id uuid not null references public.seasons(id),
  action text not null check (action ~ '^[a-z_]{2,40}$'),
  actor_id uuid references public.admin_users(id) on delete set null,
  actor_name text,
  note text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cross_group_logs_group_idx on public.cross_group_logs (group_id, id);

-- Một dòng một mùa, cả danh sách trong một cột: thứ tự hiển thị là thứ tự mảng, và Admin xoá ngành mặc định thì
-- ngành đó không tự mọc lại.
create table if not exists public.cross_field_lists (
  season_id uuid primary key references public.seasons(id),
  names text[] not null check (cardinality(names) > 0 and array_position(names, null) is null),
  updated_by uuid references public.admin_users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ── RLS + quyền: không policy nào, chỉ máy chủ ──────────────────────────────

alter table public.cross_mentee_registrations enable row level security;
alter table public.cross_mentor_registrations enable row level security;
alter table public.cross_groups enable row level security;
alter table public.cross_group_members enable row level security;
alter table public.cross_group_logs enable row level security;
alter table public.cross_field_lists enable row level security;

revoke all on public.cross_mentee_registrations, public.cross_mentor_registrations, public.cross_groups,
  public.cross_group_members, public.cross_group_logs, public.cross_field_lists from public, anon, authenticated, service_role;
grant select, insert, update on public.cross_mentee_registrations, public.cross_mentor_registrations,
  public.cross_group_members, public.cross_field_lists to service_role;
grant select, insert, update, delete on public.cross_groups to service_role;
-- Lịch sử chỉ thêm, không sửa, không xoá từ ứng dụng.
grant select, insert on public.cross_group_logs to service_role;

select public.vam_sandbox_attach('public.cross_mentee_registrations', false);
select public.vam_sandbox_attach('public.cross_mentor_registrations', false);
select public.vam_sandbox_attach('public.cross_groups', false);
select public.vam_sandbox_attach('public.cross_group_members', false);
select public.vam_sandbox_attach('public.cross_group_logs', false);
select public.vam_sandbox_attach('public.cross_field_lists', false);

-- ── Hàm phụ ─────────────────────────────────────────────────────────────────

create or replace function public.vam_cross_mark_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.person_id is not null then
    new.had_profile := true;
  end if;
  return new;
end
$$;

drop trigger if exists cross_mentee_registrations_profile on public.cross_mentee_registrations;
create trigger cross_mentee_registrations_profile before insert or update on public.cross_mentee_registrations
  for each row execute function public.vam_cross_mark_profile();
drop trigger if exists cross_mentor_registrations_profile on public.cross_mentor_registrations;
create trigger cross_mentor_registrations_profile before insert or update on public.cross_mentor_registrations
  for each row execute function public.vam_cross_mark_profile();

create or replace function public.vam_cross_month(p_at timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('month', p_at at time zone 'Asia/Ho_Chi_Minh')::date
$$;

create or replace function public.vam_cross_lock()
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('vam_cross_mentoring', 0))
$$;

create or replace function public.vam_cross_assert_operator(p_actor uuid, p_season uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_actor is null or p_season is null or not public.vam084_operator_for_season(p_actor, p_season) then
    raise exception 'CROSS_FORBIDDEN: Bạn không có quyền quản lý Cross Mentoring của mùa này.' using errcode = '42501';
  end if;
end
$$;

create or replace function public.vam_cross_is_admin(p_actor uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users where id = p_actor and status = 'active' and role in ('super_admin', 'admin')
  )
$$;

-- 9 ngành đúng chữ của hai form đăng ký. Trùng với CROSS_DEFAULT_FIELDS trong lib/cross-mentoring-core.ts.
create or replace function public.vam_cross_default_fields()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'Marketing – Truyền thông', 'Tài chính – Ngân hàng – Đầu tư', 'Kế toán – Kiểm toán', 'Data – BI – Phân tích',
    'Công nghệ – Sản phẩm', 'Nhân sự', 'Logistics – Supply Chain', 'Kinh doanh – Bán hàng', 'Chiến lược – Operations'
  ]
$$;

create or replace function public.vam_cross_fields(p_season uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce((select names from public.cross_field_lists where season_id = p_season), public.vam_cross_default_fields())
$$;

-- Lĩnh vực chọn MỚI phải có trong danh mục của mùa; giữ nguyên tên đang có thì luôn được, dù đã bị xoá khỏi danh mục.
create or replace function public.vam_cross_pick_field(p_season uuid, p_field text, p_current text default null)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_field text := nullif(btrim(normalize(p_field, NFC)), '');
begin
  if v_field is not null and v_field is distinct from p_current and not (v_field = any (public.vam_cross_fields(p_season))) then
    raise exception 'CROSS_FIELD_UNKNOWN: Lĩnh vực "%" không có trong danh mục của mùa này. Vui lòng tải lại trang.', v_field;
  end if;
  return v_field;
end
$$;

-- Khoá chung rồi mới đọc nhóm: đọc trước khi có khoá là đọc trạng thái có thể đã cũ.
create or replace function public.vam_cross_open_group(p_actor uuid, p_group uuid)
returns public.cross_groups
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
begin
  perform public.vam_cross_lock();
  select * into v_group from public.cross_groups where id = p_group for update;
  if not found then
    raise exception 'CROSS_GROUP_NOT_FOUND: Nhóm không còn tồn tại. Vui lòng tải lại trang.';
  end if;
  perform public.vam_cross_assert_operator(p_actor, v_group.season_id);
  return v_group;
end
$$;

create or replace function public.vam_cross_group_json(p_group uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', g.id, 'code', g.code, 'season_id', g.season_id, 'field', g.field, 'status', g.status,
    'mentor_registration_id', g.mentor_registration_id, 'mentor_name', r.full_name,
    'counted_month', g.counted_month,
    'over_limit_reason', g.over_limit_reason,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('registration_id', m.registration_id, 'full_name', q.full_name)
                       order by m.added_at, m.id)
        from public.cross_group_members m
        join public.cross_mentee_registrations q on q.id = m.registration_id
       where m.group_id = g.id and m.ended_at is null), '[]'::jsonb),
    -- Mentor đang gán có là Mentor chính của thành viên nào không: chỉ để cảnh báo, không chặn.
    'primary_mentor_conflicts', coalesce((
      select jsonb_agg(m.registration_id order by m.added_at, m.id)
        from public.cross_group_members m
        join public.cross_mentee_registrations q on q.id = m.registration_id
       where m.group_id = g.id and m.ended_at is null
         and exists (
           select 1 from public.matches x
            where x.season_id = g.season_id and x.status = 'active' and not x.is_sandbox
              and x.mentee_person_id = q.person_id and x.mentor_person_id = r.person_id
         )), '[]'::jsonb)
  )
  from public.cross_groups g
  left join public.cross_mentor_registrations r on r.id = g.mentor_registration_id
  where g.id = p_group
$$;

create or replace function public.vam_cross_log(
  p_actor uuid, p_group uuid, p_action text, p_before jsonb, p_after jsonb, p_note text default null
) returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.cross_group_logs (group_id, group_code, season_id, action, actor_id, actor_name, note, before, after)
  select p_group, s.snap ->> 'code', (s.snap ->> 'season_id')::uuid, p_action, p_actor,
         (select coalesce(nullif(btrim(a.full_name), ''), a.email) from public.admin_users a where a.id = p_actor),
         nullif(btrim(p_note), ''), p_before, p_after
    from (select coalesce(p_after, p_before) as snap) s
$$;

-- Số nhóm mentor đã nhận trong một tháng. Nhóm hủy không tính (trả chỗ). Cùng một người đăng ký hai email
-- thì gộp theo hồ sơ, nếu không mỗi email được thêm một suất.
create or replace function public.vam_cross_quota_used(p_mentor uuid, p_month date, p_except_group uuid default null)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
    from public.cross_mentor_registrations me
    join public.cross_mentor_registrations r
      on r.season_id = me.season_id and (r.id = me.id or r.person_id = me.person_id)
    join public.cross_groups g on g.mentor_registration_id = r.id
   where me.id = p_mentor
     and g.status in ('finalized', 'sent')
     and g.counted_month = p_month
     and g.id is distinct from p_except_group
$$;

-- Còn chỗ → false. Đã đủ: chưa xác nhận hoặc không phải admin → lỗi; admin đã xác nhận → true (có vượt).
create or replace function public.vam_cross_check_quota(
  p_actor uuid, p_mentor uuid, p_group uuid, p_confirm boolean
) returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_used integer := public.vam_cross_quota_used(p_mentor, public.vam_cross_month(), p_group);
  v_max integer;
begin
  select max_groups_per_month into v_max from public.cross_mentor_registrations where id = p_mentor;
  if v_used < v_max then
    return false;
  end if;
  if not public.vam_cross_is_admin(p_actor) then
    raise exception 'CROSS_QUOTA_FULL: Mentor này đã nhận đủ %/% nhóm trong tháng.', v_used, v_max;
  end if;
  if not coalesce(p_confirm, false) then
    raise exception 'CROSS_QUOTA_CONFIRM: Mentor này đã nhận đủ %/% nhóm trong tháng. Vẫn gán?', v_used, v_max;
  end if;
  return true;
end
$$;

-- Thêm đăng ký vào nhóm. Chỉ gọi khi đã giữ khoá chung. Trần 4 người do vam_cross_check_limit kiểm sau khi
-- thêm / bỏ xong.
create or replace function public.vam_cross_insert_members(
  p_actor uuid, p_group uuid, p_season uuid, p_registrations uuid[]
) returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_id uuid;
  v_reg public.cross_mentee_registrations%rowtype;
  v_code text;
begin
  for v_id in select distinct u from unnest(coalesce(p_registrations, '{}'::uuid[])) as u
  loop
    select * into v_reg from public.cross_mentee_registrations where id = v_id;
    if not found or v_reg.season_id <> p_season then
      raise exception 'CROSS_REGISTRATION_NOT_FOUND: Có đăng ký không tồn tại hoặc thuộc mùa khác.';
    end if;
    if v_reg.had_profile and v_reg.person_id is null then
      raise exception 'CROSS_PROFILE_REMOVED: Hồ sơ của % đã bị xoá khỏi hệ thống, không chọn được cho nhóm mới.', v_reg.full_name;
    end if;
    select g.code into v_code
      from public.cross_group_members m join public.cross_groups g on g.id = m.group_id
     where m.registration_id = v_id and m.ended_at is null;
    if found then
      raise exception 'CROSS_REGISTRATION_TAKEN: Đăng ký của % đã vào nhóm %.', v_reg.full_name, v_code;
    end if;
    if exists (
      select 1 from public.cross_group_members m
        join public.cross_mentee_registrations q on q.id = m.registration_id
       where m.group_id = p_group and m.ended_at is null
         and (q.person_id = v_reg.person_id or q.email = v_reg.email)
    ) then
      raise exception 'CROSS_MENTEE_DUPLICATE: % đã có trong nhóm này bằng một đăng ký khác.', v_reg.full_name;
    end if;
    insert into public.cross_group_members (group_id, registration_id, added_by) values (p_group, v_id, p_actor);
  end loop;
end
$$;

-- Trần 4 mentee: vượt thì phải có lý do. Chỉ gọi khi đã giữ khoá chung và đã thêm / bỏ xong.
-- p_need_new: lần này có thêm người, nên lý do cũ không dùng lại được. Trả true khi vừa ghi một lý do mới.
create or replace function public.vam_cross_check_limit(p_group uuid, p_reason text, p_need_new boolean)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
  v_count integer;
begin
  select count(*) into v_count from public.cross_group_members where group_id = p_group and ended_at is null;
  if v_count <= 4 then
    update public.cross_groups set over_limit_reason = null where id = p_group and over_limit_reason is not null;
    return false;
  end if;
  if v_reason is null then
    if p_need_new then
      raise exception 'CROSS_OVER_LIMIT_REASON: Nhóm sẽ có % mentee, quá mức 4. Vui lòng ghi lý do.', v_count;
    end if;
    return false;
  end if;
  update public.cross_groups set over_limit_reason = v_reason where id = p_group;
  return true;
end
$$;

-- ── Hàm máy chủ gọi ─────────────────────────────────────────────────────────

create or replace function public.vam_cross_create_group(
  p_actor uuid, p_season uuid, p_field text default null, p_registrations uuid[] default '{}',
  p_over_limit_reason text default null
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_number integer;
  v_group uuid;
  v_over boolean;
  v_after jsonb;
begin
  perform public.vam_cross_assert_operator(p_actor, p_season);
  perform public.vam_cross_lock();
  -- Số trống nhỏ nhất trên MỌI mùa. Nhóm đã hủy vẫn còn dòng nên số của nó không bao giờ trống.
  select min(n) into v_number from (
    select 1 as n
    union all
    select code_number + 1 from public.cross_groups
  ) c where not exists (select 1 from public.cross_groups g where g.code_number = c.n);

  insert into public.cross_groups (code_number, season_id, field, created_by)
    values (v_number, p_season, public.vam_cross_pick_field(p_season, p_field), p_actor)
    returning id into v_group;
  perform public.vam_cross_insert_members(p_actor, v_group, p_season, p_registrations);
  v_over := public.vam_cross_check_limit(v_group, p_over_limit_reason, true);
  v_after := public.vam_cross_group_json(v_group);
  perform public.vam_cross_log(p_actor, v_group, 'create', null, v_after);
  if v_over then
    perform public.vam_cross_log(p_actor, v_group, 'over_limit', null, v_after, p_over_limit_reason);
  end if;
  return v_after;
end
$$;

-- Thêm và bỏ trong CÙNG một lần gọi: đổi người ở nhóm đang đủ 4 (hoặc đã chốt và chỉ có 1) không phải đi
-- qua một trạng thái trung gian sai luật. p_reason = lý do BỎ người; p_over_limit_reason = lý do vượt 4. Tách hai
-- ô để lý do xin rút của một người không lọt thành lý do vượt mức.
create or replace function public.vam_cross_change_members(
  p_actor uuid, p_group uuid, p_add uuid[] default '{}', p_remove uuid[] default '{}', p_reason text default null,
  p_over_limit_reason text default null
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_wanted integer;
  v_removed integer;
  v_over boolean;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status = 'cancelled' then
    raise exception 'CROSS_BAD_STATUS: Nhóm đã hủy, chỉ xem được.';
  end if;
  v_before := public.vam_cross_group_json(p_group);

  select count(distinct u) into v_wanted from unnest(coalesce(p_remove, '{}'::uuid[])) as u;
  if v_wanted > 0 and v_group.status <> 'draft' and btrim(coalesce(p_reason, '')) = '' then
    raise exception 'CROSS_REASON_REQUIRED: Vui lòng ghi lý do bỏ mentee khỏi nhóm đã chốt.';
  end if;
  update public.cross_group_members
     set ended_at = now(), end_kind = 'removed', end_reason = nullif(btrim(p_reason), ''), ended_by = p_actor
   where group_id = p_group and ended_at is null and registration_id = any (coalesce(p_remove, '{}'::uuid[]));
  get diagnostics v_removed = row_count;
  if v_removed <> v_wanted then
    raise exception 'CROSS_MEMBER_NOT_FOUND: Có mentee không còn trong nhóm. Vui lòng tải lại trang.';
  end if;

  perform public.vam_cross_insert_members(p_actor, p_group, v_group.season_id, p_add);

  if v_group.status <> 'draft' and not exists (
    select 1 from public.cross_group_members where group_id = p_group and ended_at is null
  ) then
    raise exception 'CROSS_TOO_FEW: Nhóm đã chốt phải còn ít nhất 1 mentee. Không gặp nữa thì xóa hoặc hủy nhóm.';
  end if;
  v_over := public.vam_cross_check_limit(p_group, p_over_limit_reason, cardinality(coalesce(p_add, '{}'::uuid[])) > 0);

  update public.cross_groups set updated_at = now() where id = p_group;
  v_after := public.vam_cross_group_json(p_group);
  if v_after is distinct from v_before then
    perform public.vam_cross_log(p_actor, p_group, 'change_members', v_before, v_after, p_reason);
  end if;
  if v_over then
    perform public.vam_cross_log(p_actor, p_group, 'over_limit', v_before, v_after, p_over_limit_reason);
  end if;
  return v_after;
end
$$;

create or replace function public.vam_cross_set_field(p_actor uuid, p_group uuid, p_field text)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_field text;
  v_before jsonb;
  v_after jsonb;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status not in ('draft', 'finalized') or v_group.first_mail_at is not null then
    raise exception 'CROSS_BAD_STATUS: Chỉ đổi được lĩnh vực khi nhóm chưa gửi mail.';
  end if;
  v_field := public.vam_cross_pick_field(v_group.season_id, p_field, v_group.field);
  if v_field is null and v_group.status = 'finalized' then
    raise exception 'CROSS_FIELD_REQUIRED: Nhóm đã chốt phải có lĩnh vực.';
  end if;
  v_before := public.vam_cross_group_json(p_group);
  update public.cross_groups set field = v_field, updated_at = now() where id = p_group;
  v_after := public.vam_cross_group_json(p_group);
  if v_after is distinct from v_before then
    perform public.vam_cross_log(p_actor, p_group, 'set_field', v_before, v_after);
  end if;
  return v_after;
end
$$;

-- p_mentor rỗng = bỏ mentor (chỉ khi còn nháp).
create or replace function public.vam_cross_assign_mentor(
  p_actor uuid, p_group uuid, p_mentor uuid, p_confirm_over_quota boolean default false
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_mentor public.cross_mentor_registrations%rowtype;
  v_over boolean := false;
  v_before jsonb;
  v_after jsonb;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status not in ('draft', 'finalized') or v_group.first_mail_at is not null then
    raise exception 'CROSS_BAD_STATUS: Chỉ đổi được Mentor khi nhóm chưa gửi mail.';
  end if;
  v_before := public.vam_cross_group_json(p_group);
  if p_mentor is not distinct from v_group.mentor_registration_id then
    return v_before;
  end if;
  if p_mentor is null then
    if v_group.status = 'finalized' then
      raise exception 'CROSS_MENTOR_REQUIRED: Nhóm đã chốt phải có Mentor.';
    end if;
  else
    select * into v_mentor from public.cross_mentor_registrations where id = p_mentor;
    if not found or v_mentor.season_id <> v_group.season_id then
      raise exception 'CROSS_MENTOR_NOT_FOUND: Đăng ký Mentor không tồn tại hoặc thuộc mùa khác.';
    end if;
    if v_mentor.had_profile and v_mentor.person_id is null then
      raise exception 'CROSS_PROFILE_REMOVED: Hồ sơ của % đã bị xoá khỏi hệ thống, không chọn được cho nhóm mới.', v_mentor.full_name;
    end if;
    v_over := public.vam_cross_check_quota(p_actor, p_mentor, p_group, p_confirm_over_quota);
  end if;

  update public.cross_groups set
    mentor_registration_id = p_mentor,
    quota_override_by = case when v_over then p_actor end,
    quota_override_at = case when v_over then now() end,
    -- Đổi mentor ở nhóm đã chốt: mentor mới nhận nhóm từ tháng NÀY, mentor cũ được trả chỗ.
    counted_month = case when v_group.status = 'finalized' then public.vam_cross_month() end,
    updated_at = now()
  where id = p_group;
  v_after := public.vam_cross_group_json(p_group);
  perform public.vam_cross_log(p_actor, p_group, 'assign_mentor', v_before, v_after);
  if v_over then
    perform public.vam_cross_log(p_actor, p_group, 'quota_override', v_before, v_after,
      'Gán Mentor đã đủ số nhóm trong tháng');
  end if;
  return v_after;
end
$$;

create or replace function public.vam_cross_finalize_group(
  p_actor uuid, p_group uuid, p_confirm_over_quota boolean default false, p_over_limit_reason text default null
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_count integer;
  v_missing text[] := '{}';
  v_over boolean := false;
  v_over_limit boolean;
  v_before jsonb;
  v_after jsonb;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status <> 'draft' then
    raise exception 'CROSS_BAD_STATUS: Nhóm không còn ở trạng thái Nháp.';
  end if;
  select count(*) into v_count from public.cross_group_members where group_id = p_group and ended_at is null;
  if v_count < 1 then
    v_missing := v_missing || 'chưa có mentee'::text;
  elsif v_count > 4 and v_group.over_limit_reason is null and btrim(coalesce(p_over_limit_reason, '')) = '' then
    v_missing := v_missing || format('quá 4 mentee mà chưa ghi lý do (đang có %s)', v_count);
  end if;
  if v_group.mentor_registration_id is null then
    v_missing := v_missing || 'chưa có Mentor'::text;
  end if;
  if v_group.field is null then
    v_missing := v_missing || 'chưa chọn lĩnh vực'::text;
  end if;
  if cardinality(v_missing) > 0 then
    raise exception 'CROSS_NOT_READY: Chưa chốt được nhóm: %.', array_to_string(v_missing, '; ');
  end if;
  -- Hồ sơ có thể được gắn SAU khi vào nhóm nháp, làm lộ hai đăng ký là cùng một người.
  if exists (
    select 1 from public.cross_group_members m
      join public.cross_mentee_registrations q on q.id = m.registration_id
     where m.group_id = p_group and m.ended_at is null and q.person_id is not null
     group by q.person_id having count(*) > 1
  ) then
    raise exception 'CROSS_MENTEE_DUPLICATE: Nhóm đang có hai đăng ký của cùng một mentee.';
  end if;

  -- Nhóm khác có thể đã chốt với mentor này từ lúc gán: kiểm lại. Admin đã đồng ý vượt lúc gán thì không hỏi nữa.
  if v_group.quota_override_at is null then
    v_over := public.vam_cross_check_quota(p_actor, v_group.mentor_registration_id, p_group, p_confirm_over_quota);
  end if;

  v_before := public.vam_cross_group_json(p_group);
  v_over_limit := public.vam_cross_check_limit(p_group, p_over_limit_reason, false);
  update public.cross_groups set
    status = 'finalized',
    finalized_at = now(),
    counted_month = public.vam_cross_month(),
    quota_override_by = case when v_over then p_actor else quota_override_by end,
    quota_override_at = case when v_over then now() else quota_override_at end,
    updated_at = now()
  where id = p_group;
  v_after := public.vam_cross_group_json(p_group);
  perform public.vam_cross_log(p_actor, p_group, 'finalize', v_before, v_after);
  if v_over_limit then
    perform public.vam_cross_log(p_actor, p_group, 'over_limit', v_before, v_after, p_over_limit_reason);
  end if;
  if v_over then
    perform public.vam_cross_log(p_actor, p_group, 'quota_override', v_before, v_after,
      'Chốt nhóm với Mentor đã đủ số nhóm trong tháng');
  end if;
  return v_after;
end
$$;

-- Hủy: chỉ nhóm mà thư đã tới tay người nhận. Chưa gửi thì xoá để mã được cấp lại.
create or replace function public.vam_cross_cancel_group(
  p_actor uuid, p_group uuid, p_reason text, p_release_registrations boolean
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_before jsonb;
  v_after jsonb;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status = 'cancelled' then
    raise exception 'CROSS_BAD_STATUS: Nhóm đã được hủy trước đó.';
  end if;
  if v_group.status <> 'sent' and v_group.first_mail_at is null then
    raise exception 'CROSS_BAD_STATUS: Nhóm chưa gửi mail thì xóa, không hủy.';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'CROSS_REASON_REQUIRED: Vui lòng nhập lý do hủy nhóm.';
  end if;
  if p_release_registrations is null then
    raise exception 'CROSS_CHOICE_REQUIRED: Vui lòng chọn có đưa các đăng ký về Chờ gom hay không.';
  end if;
  v_before := public.vam_cross_group_json(p_group);
  update public.cross_groups set status = 'cancelled', cancelled_at = now(), cancel_reason = btrim(p_reason), updated_at = now()
   where id = p_group;
  if p_release_registrations then
    update public.cross_group_members
       set ended_at = now(), end_kind = 'group_cancelled', end_reason = btrim(p_reason), ended_by = p_actor
     where group_id = p_group and ended_at is null;
  end if;
  v_after := public.vam_cross_group_json(p_group);
  perform public.vam_cross_log(p_actor, p_group, 'cancel', v_before, v_after, p_reason);
  return v_after;
end
$$;

-- Xoá nhóm Nháp / Đã chốt chưa gửi thư nào: mã trống lại, đăng ký về Chờ gom, lịch sử giữ nguyên.
create or replace function public.vam_cross_delete_group(p_actor uuid, p_group uuid)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_before jsonb;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status not in ('draft', 'finalized') or v_group.first_mail_at is not null then
    raise exception 'CROSS_BAD_STATUS: Nhóm đã gửi mail không xóa được, chỉ hủy được.';
  end if;
  v_before := public.vam_cross_group_json(p_group);
  delete from public.cross_groups where id = p_group;
  perform public.vam_cross_log(p_actor, p_group, 'delete', v_before, null);
  return v_before;
end
$$;

-- Thêm, sửa tên, xoá, đổi thứ tự lĩnh vực = gửi lại CẢ danh sách. p_expected là danh sách người sửa đang nhìn thấy:
-- khác với bản đang lưu nghĩa là người khác vừa sửa, ghi đè sẽ làm mất thay đổi của họ.
create or replace function public.vam_cross_set_fields(p_actor uuid, p_season uuid, p_names text[], p_expected text[])
returns text[]
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_names text[];
begin
  perform public.vam_cross_assert_operator(p_actor, p_season);
  if not public.vam_cross_is_admin(p_actor) then
    raise exception 'CROSS_FORBIDDEN: Chỉ Admin được sửa danh mục lĩnh vực.' using errcode = '42501';
  end if;
  perform public.vam_cross_lock();
  if p_expected is distinct from public.vam_cross_fields(p_season) then
    raise exception 'CROSS_FIELDS_CHANGED: Danh mục vừa được người khác sửa. Vui lòng tải lại trang rồi sửa lại.';
  end if;
  select coalesce(array_agg(btrim(normalize(coalesce(u.name, ''), NFC)) order by u.pos), '{}'::text[]) into v_names
    from unnest(p_names) with ordinality as u(name, pos);
  if cardinality(v_names) = 0 then
    raise exception 'CROSS_FIELDS_INVALID: Danh mục phải còn ít nhất 1 lĩnh vực.';
  end if;
  if exists (select 1 from unnest(v_names) as n where n = '' or char_length(n) > 200) then
    raise exception 'CROSS_FIELDS_INVALID: Tên lĩnh vực không được để trống và tối đa 200 ký tự.';
  end if;
  if (select count(distinct lower(n)) from unnest(v_names) as n) <> cardinality(v_names) then
    raise exception 'CROSS_FIELDS_INVALID: Danh mục có hai lĩnh vực trùng tên.';
  end if;
  insert into public.cross_field_lists (season_id, names, updated_by) values (p_season, v_names, p_actor)
    on conflict (season_id) do update set names = excluded.names, updated_by = excluded.updated_by, updated_at = now();
  return v_names;
end
$$;

-- "Đã nhận / tối đa" tháng này của mọi mentor trong mùa, cho danh sách chọn mentor.
create or replace function public.vam_cross_mentor_usage(p_season uuid)
returns table (mentor_registration_id uuid, used integer, max_groups integer)
language sql
stable
set search_path = ''
as $$
  select r.id, public.vam_cross_quota_used(r.id, public.vam_cross_month()), r.max_groups_per_month::integer
    from public.cross_mentor_registrations r
   where r.season_id = p_season
$$;

-- ── Quyền gọi hàm + tự kiểm ─────────────────────────────────────────────────

do $grants$
declare
  v_fn regprocedure;
begin
  for v_fn in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'vam\_cross\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to service_role', v_fn);
  end loop;
end
$grants$;

do $check$
declare
  v_table text;
  v_fn regprocedure;
  v_count integer := 0;
begin
  foreach v_table in array array['cross_mentee_registrations', 'cross_mentor_registrations', 'cross_groups',
                                 'cross_group_members', 'cross_group_logs', 'cross_field_lists']
  loop
    if not (select relrowsecurity from pg_class where oid = format('public.%I', v_table)::regclass) then
      raise exception 'SELF_CHECK: % chưa bật RLS', v_table;
    end if;
    if has_table_privilege('anon', 'public.' || v_table, 'select, insert, update, delete')
       or has_table_privilege('authenticated', 'public.' || v_table, 'select, insert, update, delete') then
      raise exception 'SELF_CHECK: anon/authenticated còn quyền trên %', v_table;
    end if;
    if not has_table_privilege('service_role', 'public.' || v_table, 'select')
       or not has_table_privilege('service_role', 'public.' || v_table, 'insert') then
      raise exception 'SELF_CHECK: máy chủ chưa đọc/ghi được %', v_table;
    end if;
    if not exists (select 1 from pg_trigger where tgrelid = format('public.%I', v_table)::regclass and tgname = 'zz_vam_sandbox_deny') then
      raise exception 'SELF_CHECK: % chưa gắn khu thử', v_table;
    end if;
  end loop;
  if has_table_privilege('service_role', 'public.cross_group_logs', 'update, delete') then
    raise exception 'SELF_CHECK: lịch sử nhóm không được sửa / xoá từ ứng dụng';
  end if;
  if to_regclass('public.cross_group_members_one_group_key') is null then
    raise exception 'SELF_CHECK: thiếu unique một đăng ký một nhóm';
  end if;
  for v_fn in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'vam\_cross\_%'
  loop
    v_count := v_count + 1;
    if has_function_privilege('anon', v_fn, 'execute') or has_function_privilege('authenticated', v_fn, 'execute') then
      raise exception 'SELF_CHECK: anon/authenticated còn gọi được %', v_fn;
    end if;
  end loop;
  if v_count <> 24 then
    raise exception 'SELF_CHECK: cần 24 hàm vam_cross_*, thấy %', v_count;
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';
