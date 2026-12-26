-- VAM00061 giai đoạn 4: gửi mail kết quả ghép nhóm Cross Mentoring. Chạy SAU 20261226090000 (cross_luu_nhom).
--
-- CHỈ CỘNG THÊM: 3 bảng, 6 hàm, 3 trigger trên bảng cross_*, và 2 loại thư trong outbound_emails_kind_check.
--
--   cross_mail_templates   mẫu mail Admin đã sửa, mỗi vai một dòng; chưa có dòng = mẫu mặc định trong
--                          lib/cross-mail-core.ts. Dùng chung mọi mùa: tên mùa là ô điền {{mua}}.
--   cross_group_mails      mỗi LẦN gửi một người = một dòng. group_id / registration_id không có khoá ngoại vì
--                          nhóm chưa gửi được thư nào vẫn xoá được mà nhật ký phải còn.
--   cross_profile_links    link hồ sơ /ho-so/<mã> trong mail Cross. match_profile_links buộc phải có match_id
--                          (cặp Mentoring chính) nên không chứa được. Chỉ lưu sha256 của mã.
--
-- CHỐNG GỬI TRÙNG: máy chủ phải "xin chỗ" (claim) trước từng thư.
--   - Đang có thư của người này chưa rõ kết quả → từ chối (unique index là lưới cuối).
--   - Thư không rõ kết quả (hết giờ chờ nhà cung cấp, lượt gửi bị ngắt) là 'failed' kèm uncertain = true: CÓ THỂ đã đi,
--     nên màn hình không tick sẵn để gửi lại, và nhóm không xoá được nữa (mã nhóm có thể đã tới tay người nhận).
--   - Người bấm nói mình đang thấy lá thư đã đi hoặc có thể đã đi gần nhất nào (p_expected_sent); khác với sổ nghĩa là
--     vừa có lượt khác gửi → từ chối. Nhờ vậy gửi lại có chủ ý vẫn được, còn bấm hai lần thì lần sau dừng.
--   - Nhóm vừa đổi thành viên / Mentor / lĩnh vực so với bản xem trước (p_version = updated_at) → từ chối.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regprocedure('public.vam_cross_open_group(uuid, uuid)') is null
     or to_regprocedure('public.vam_cross_log(uuid, uuid, text, jsonb, jsonb, text)') is null then
    raise exception 'PREREQ_MISSING: cần migration 20261222090000 (cross_mentoring)';
  end if;
  if to_regclass('public.outbound_emails') is null
     or not exists (select 1 from pg_constraint
                     where conrelid = 'public.outbound_emails'::regclass and conname = 'outbound_emails_kind_check') then
    raise exception 'PREREQ_MISSING: không thấy outbound_emails_kind_check';
  end if;
end
$preflight$;

-- ── Bảng ────────────────────────────────────────────────────────────────────

create table if not exists public.cross_mail_templates (
  role text primary key check (role in ('mentee', 'mentor')),
  subject text not null check (btrim(subject) <> '' and char_length(subject) <= 200),
  body text not null check (btrim(body) <> '' and char_length(body) <= 8000),
  version integer not null default 1,
  updated_by uuid references public.admin_users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.cross_group_mails (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  season_id uuid not null references public.seasons(id),
  role text not null check (role in ('mentee', 'mentor')),
  registration_id uuid not null,
  to_name text not null,
  to_email text not null,
  subject text not null,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error text,
  uncertain boolean not null default false,
  sent_by uuid references public.admin_users(id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint cross_group_mails_finish_check check ((status = 'sending') = (finished_at is null)),
  constraint cross_group_mails_uncertain_check check (not uncertain or status = 'failed')
);
create unique index if not exists cross_group_mails_one_sending_key
  on public.cross_group_mails (group_id, role, registration_id) where status = 'sending';
create index if not exists cross_group_mails_group_idx on public.cross_group_mails (group_id, created_at);

create table if not exists public.cross_profile_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cross_groups(id) on delete cascade,
  -- Vai của người ĐƯỢC xem. 'mentor': mentee mở hồ sơ Mentor; 'mentee': Mentor mở hồ sơ mentee.
  subject_role text not null check (subject_role in ('mentor', 'mentee')),
  viewer_registration_id uuid not null,
  subject_registration_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  first_viewed_at timestamptz,
  last_viewed_at timestamptz
);
create index if not exists cross_profile_links_group_idx on public.cross_profile_links (group_id);

alter table public.cross_mail_templates enable row level security;
alter table public.cross_group_mails enable row level security;
alter table public.cross_profile_links enable row level security;
revoke all on public.cross_mail_templates, public.cross_group_mails, public.cross_profile_links
  from public, anon, authenticated, service_role;
grant select, insert, update on public.cross_mail_templates, public.cross_group_mails, public.cross_profile_links to service_role;

-- Nới outbound_emails_kind_check theo lối cộng thêm (khuôn 20261022120000).
do $kind$
declare
  v_existing text;
  v_rebuilt text;
  v_missing text := '';
  k text;
begin
  select pg_get_constraintdef(c.oid) into v_existing
    from pg_constraint c
   where c.conrelid = 'public.outbound_emails'::regclass and c.conname = 'outbound_emails_kind_check';
  foreach k in array array['cross_group_mentee', 'cross_group_mentor'] loop
    if position(quote_literal(k) in v_existing) = 0 then
      v_missing := v_missing || ', ' || quote_literal(k) || '::text';
    end if;
  end loop;
  if v_missing = '' then
    return;
  end if;
  v_rebuilt := regexp_replace(v_existing, '(\]\)+)$', v_missing || '\1');
  if v_rebuilt = v_existing then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: không tìm thấy đuôi mảng của outbound_emails_kind_check: %', v_existing;
  end if;
  execute 'alter table public.outbound_emails drop constraint outbound_emails_kind_check';
  execute 'alter table public.outbound_emails add constraint outbound_emails_kind_check ' || replace(v_rebuilt, 'CHECK ', 'check ');
end
$kind$;

-- ── Nhóm đủ thư ─────────────────────────────────────────────────────────────

-- Mọi người ĐANG trong nhóm (Mentor + mentee) đều có một thư đã gửi → "Đã gửi mail". Nhóm chưa đủ thì để nguyên.
create or replace function public.vam_cross_mail_settle(p_group uuid)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
begin
  update public.cross_groups g set status = 'sent', sent_at = now()
   where g.id = p_group and g.status = 'finalized' and g.first_mail_at is not null
     and exists (
       select 1 from public.cross_group_mails s
        where s.group_id = g.id and s.role = 'mentor' and s.registration_id = g.mentor_registration_id and s.status = 'sent')
     and not exists (
       select 1 from public.cross_group_members m
        where m.group_id = g.id and m.ended_at is null
          and not exists (
            select 1 from public.cross_group_mails s
             where s.group_id = g.id and s.role = 'mentee' and s.registration_id = m.registration_id and s.status = 'sent'));
  return found;
end
$$;

-- Bỏ đúng người bị lỗi mail khỏi nhóm thì những người còn lại đã đủ thư. Trì hoãn tới cuối giao dịch: đổi người là
-- "bỏ rồi thêm" trong một giao dịch, xét ngay ở giữa sẽ thấy nhóm đủ thư trong khi người mới chưa nhận gì.
create or replace function public.vam_cross_members_settle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.vam_cross_mail_settle(new.group_id);
  return null;
end
$$;
drop trigger if exists cross_group_members_settle on public.cross_group_members;
create constraint trigger cross_group_members_settle after update on public.cross_group_members
  deferrable initially deferred for each row
  when (old.ended_at is null and new.ended_at is not null and new.end_kind = 'removed')
  execute function public.vam_cross_members_settle();

-- Đang có thư trên đường đi thì không đổi, xoá, hủy nhóm: thư đầu tiên vừa đi mà nhóm bị xoá là mã nhóm được cấp lại
-- cho nhóm khác trong khi người nhận đã cầm mã đó.
create or replace function public.vam_cross_mail_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_group uuid;
begin
  if tg_table_name = 'cross_groups' then
    v_group := old.id;
  else
    v_group := new.group_id;
  end if;
  if exists (select 1 from public.cross_group_mails where group_id = v_group and status = 'sending') then
    raise exception 'CROSS_MAIL_SENDING: Nhóm đang có mail được gửi. Chờ ít phút; nếu vẫn báo như vậy, bấm Gửi mail của nhóm này để hệ thống kiểm lại kết quả.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;
drop trigger if exists cross_groups_mail_guard on public.cross_groups;
create trigger cross_groups_mail_guard
  before delete or update of field, mentor_registration_id, cancelled_at on public.cross_groups
  for each row execute function public.vam_cross_mail_guard();
drop trigger if exists cross_group_members_mail_guard on public.cross_group_members;
create trigger cross_group_members_mail_guard before insert or update on public.cross_group_members
  for each row execute function public.vam_cross_mail_guard();

-- ── Hàm máy chủ gọi ─────────────────────────────────────────────────────────

-- Xin chỗ gửi MỘT thư. Địa chỉ và tên lấy từ đăng ký, không nhận từ nơi gọi.
create or replace function public.vam_cross_mail_claim(
  p_actor uuid, p_group uuid, p_version timestamptz, p_role text, p_registration uuid, p_expected_sent uuid, p_subject text
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group public.cross_groups%rowtype;
  v_name text;
  v_email text;
  v_last uuid;
  v_id uuid;
begin
  v_group := public.vam_cross_open_group(p_actor, p_group);
  if v_group.status not in ('finalized', 'sent') then
    raise exception 'CROSS_BAD_STATUS: Chỉ gửi được mail cho nhóm Đã chốt.';
  end if;
  if v_group.updated_at is distinct from p_version then
    raise exception 'CROSS_MAIL_STALE: Nhóm vừa được sửa sau khi bạn mở bản xem trước. Vui lòng mở lại để xem nội dung mới.';
  end if;
  if p_role = 'mentor' then
    select r.full_name, r.email into v_name, v_email from public.cross_mentor_registrations r
     where r.id = p_registration and r.id = v_group.mentor_registration_id;
  elsif p_role = 'mentee' then
    select q.full_name, q.email into v_name, v_email
      from public.cross_group_members m join public.cross_mentee_registrations q on q.id = m.registration_id
     where m.group_id = p_group and m.registration_id = p_registration and m.ended_at is null;
  end if;
  if v_email is null then
    raise exception 'CROSS_MAIL_RECIPIENT: Người nhận không còn trong nhóm. Vui lòng mở lại bản xem trước.';
  end if;
  if exists (select 1 from public.cross_group_mails
              where group_id = p_group and role = p_role and registration_id = p_registration and status = 'sending') then
    raise exception 'CROSS_MAIL_SENDING: Mail của % đang được gửi ở một lượt khác.', v_name;
  end if;
  select id into v_last from public.cross_group_mails
   where group_id = p_group and role = p_role and registration_id = p_registration and (status = 'sent' or uncertain)
   order by finished_at desc, id desc limit 1;
  if v_last is distinct from p_expected_sent then
    raise exception 'CROSS_MAIL_ALREADY: % vừa được gửi mail ở một lượt khác, nên không gửi thêm. Mở lại bản xem trước để xem kết quả.', v_name;
  end if;
  insert into public.cross_group_mails (group_id, season_id, role, registration_id, to_name, to_email, subject, sent_by)
    values (p_group, v_group.season_id, p_role, p_registration, v_name, v_email, p_subject, p_actor)
    returning id into v_id;
  return jsonb_build_object('id', v_id, 'email', v_email, 'name', v_name);
end
$$;

-- Chốt kết quả một thư. p_uncertain: gửi lỗi nhưng thư có thể đã đi. Gọi lại lần hai không đổi gì. Không đụng updated_at: đó là phiên bản nội dung nhóm mà các thư
-- còn lại của cùng lượt đang so.
create or replace function public.vam_cross_mail_finish(p_mail uuid, p_sent boolean, p_error text default null, p_uncertain boolean default false)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_mail public.cross_group_mails%rowtype;
  v_status text;
begin
  perform public.vam_cross_lock();
  update public.cross_group_mails
     set status = case when p_sent then 'sent' else 'failed' end,
         error = case when p_sent then null else left(coalesce(nullif(btrim(p_error), ''), 'Gửi thất bại'), 500) end,
         uncertain = not p_sent and coalesce(p_uncertain, false),
         finished_at = clock_timestamp()
   where id = p_mail and status = 'sending'
   returning * into v_mail;
  if not found then
    return null;
  end if;
  if p_sent or v_mail.uncertain then
    update public.cross_groups set first_mail_at = coalesce(first_mail_at, now()) where id = v_mail.group_id;
  end if;
  perform public.vam_cross_log(
    v_mail.sent_by, v_mail.group_id, case when p_sent then 'mail_sent' else 'mail_failed' end,
    null, public.vam_cross_group_json(v_mail.group_id),
    format('%s %s (%s)%s', case v_mail.role when 'mentor' then 'Mentor' else 'Mentee' end, v_mail.to_name, v_mail.to_email,
           case when p_sent then '' else ': ' || v_mail.error end));
  if p_sent and public.vam_cross_mail_settle(v_mail.group_id) then
    perform public.vam_cross_log(v_mail.sent_by, v_mail.group_id, 'mail_complete', null, public.vam_cross_group_json(v_mail.group_id));
  end if;
  select status into v_status from public.cross_groups where id = v_mail.group_id;
  return v_status;
end
$$;

-- Lượt gửi chết giữa chừng (máy chủ khởi động lại) để lại dòng 'sending'. Quá 10 phút thì tra sổ thư chung: thư đã đi
-- thì ghi nhận, không thì là lỗi KHÔNG RÕ KẾT QUẢ: sổ thư ghi sau khi gửi nên thiếu dòng không có nghĩa là thư chưa đi.
create or replace function public.vam_cross_mail_recover(p_groups uuid[])
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  perform public.vam_cross_lock();
  for v_id in
    select id from public.cross_group_mails
     where group_id = any (p_groups) and status = 'sending' and created_at < now() - interval '10 minutes'
  loop
    perform public.vam_cross_mail_finish(
      v_id,
      exists (select 1 from public.outbound_emails o
               where o.related_table = 'cross_group_mails' and o.related_id = v_id and o.status = 'sent'),
      'Lượt gửi bị ngắt giữa chừng, không rõ thư đã đi chưa',
      true);
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

-- p_expected_version: bản người sửa đang nhìn thấy; 0 = đang thấy mẫu mặc định.
create or replace function public.vam_cross_set_mail_template(
  p_actor uuid, p_role text, p_subject text, p_body text, p_expected_version integer
) returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_version integer;
begin
  if not public.vam_cross_is_admin(p_actor) then
    raise exception 'CROSS_FORBIDDEN: Chỉ Admin được sửa mẫu mail.' using errcode = '42501';
  end if;
  perform public.vam_cross_lock();
  select version into v_version from public.cross_mail_templates where role = p_role;
  if coalesce(v_version, 0) is distinct from p_expected_version then
    raise exception 'CROSS_TEMPLATE_CHANGED: Mẫu mail vừa được người khác sửa. Vui lòng mở lại rồi sửa tiếp.';
  end if;
  insert into public.cross_mail_templates as t (role, subject, body, updated_by) values (p_role, p_subject, p_body, p_actor)
    on conflict (role) do update
      set subject = excluded.subject, body = excluded.body, updated_by = excluded.updated_by, updated_at = now(), version = t.version + 1
    returning t.version into v_version;
  return v_version;
end
$$;

-- ── Quyền gọi hàm + tự kiểm ─────────────────────────────────────────────────

do $check$
declare
  v_name text;
  v_fn regprocedure;
  v_table text;
  k text;
begin
  foreach v_name in array array['vam_cross_mail_settle', 'vam_cross_members_settle', 'vam_cross_mail_guard', 'vam_cross_mail_claim',
                                'vam_cross_mail_finish', 'vam_cross_mail_recover', 'vam_cross_set_mail_template']
  loop
    select p.oid::regprocedure into strict v_fn from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = v_name;
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to service_role', v_fn);
    if has_function_privilege('anon', v_fn, 'execute') or has_function_privilege('authenticated', v_fn, 'execute') then
      raise exception 'SELF_CHECK: anon/authenticated còn gọi được %', v_fn;
    end if;
  end loop;
  foreach v_table in array array['cross_mail_templates', 'cross_group_mails', 'cross_profile_links'] loop
    if not (select relrowsecurity from pg_class where oid = format('public.%I', v_table)::regclass) then
      raise exception 'SELF_CHECK: % chưa bật RLS', v_table;
    end if;
    if has_table_privilege('anon', 'public.' || v_table, 'select, insert, update, delete')
       or has_table_privilege('authenticated', 'public.' || v_table, 'select, insert, update, delete') then
      raise exception 'SELF_CHECK: anon/authenticated còn quyền trên %', v_table;
    end if;
    if not has_table_privilege('service_role', 'public.' || v_table, 'select')
       or not has_table_privilege('service_role', 'public.' || v_table, 'insert')
       or not has_table_privilege('service_role', 'public.' || v_table, 'update') then
      raise exception 'SELF_CHECK: máy chủ chưa đọc/ghi được %', v_table;
    end if;
  end loop;
  foreach k in array array['cross_group_mentee', 'cross_group_mentor', 'mentor_mentee_package'] loop
    if position(quote_literal(k) in (select pg_get_constraintdef(oid) from pg_constraint
         where conrelid = 'public.outbound_emails'::regclass and conname = 'outbound_emails_kind_check')) = 0 then
      raise exception 'SELF_CHECK: outbound_emails_kind_check thiếu %', k;
    end if;
  end loop;
end
$check$;

commit;

notify pgrst, 'reload schema';
