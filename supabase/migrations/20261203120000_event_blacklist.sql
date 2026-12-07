-- ============================================================
-- Black list sự kiện (đề xuất VAM00045, 03/12/2026)
-- ============================================================
--
-- Admin đưa một lượt VẮNG (đăng ký còn hiệu lực, sự kiện đã kết thúc, không check-in) vào black list
-- và đặt N = số sự kiện kế tiếp bị chặn đăng ký. Hệ thống không tự đưa ai vào; vắng mặt được tính lúc
-- xem trang (lib/event-blacklist-core.ts), không có job.
--
-- Phạm vi chặn (hàm vam_event_blacklist_scope, khớp blacklistScope trong TypeScript):
--   - sự kiện vắng thuộc chuỗi: N buổi kế tiếp theo starts_at trong CHÍNH chuỗi đó; còn ít hơn N thì
--     chặn phần còn lại, không chuyển sang chuỗi khác;
--   - sự kiện lẻ: N sự kiện lẻ kế tiếp; không chặn sự kiện thuộc chuỗi.
--   Sự kiện đã huỷ không chiếm chỗ. Phạm vi tính động: buổi / sự kiện lẻ tạo sau vẫn vào phạm vi.
--
-- Chốt chặn nằm ở trigger trên event_registrations để MỌI đường ghi đều qua: form đăng ký công khai,
-- form tuỳ chỉnh gắn sự kiện (hàm vam_custom_form_event_register), check-in vãng lai. BTC nhập tay
-- (admin_input) và import KHÔNG bị chặn: đó là quyết định có chủ ý của admin.
-- Khớp người theo email (không phân biệt hoa thường) HOẶC linked_person_id.
--
-- Mỗi lần vắng là một lượt riêng: một đăng ký vắng chỉ có tối đa một lượt CHƯA gỡ; gỡ rồi thì đưa lại
-- được, lượt cũ giữ nguyên.
--
-- Bảng chỉ máy chủ đọc/ghi: bật RLS, không policy, thu hồi quyền anon/authenticated.
-- Không sửa dòng dữ liệu nào đang có. Chạy lại nhiều lần vô hại.
-- ============================================================

begin;

set local lock_timeout = '10s';

do $prereq$
begin
  if to_regclass('public.events') is null or to_regclass('public.event_registrations') is null then
    raise exception 'PREREQ_MISSING: cần public.events và public.event_registrations';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'events' and column_name = 'series_id') then
    raise exception 'PREREQ_MISSING: cần events.series_id';
  end if;
end;
$prereq$;

create table if not exists public.event_blacklist_entries (
  id uuid primary key default gen_random_uuid(),
  absent_event_id uuid not null references public.events(id) on delete cascade,
  absent_registration_id uuid null references public.event_registrations(id) on delete set null,
  person_id uuid null references public.people(id) on delete set null,
  email text not null,
  full_name text not null,
  reason text not null default 'Mentee đã đăng ký nhưng không tham dự Event',
  blocked_count integer not null,
  created_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz null,
  removed_by uuid null,
  constraint event_blacklist_entries_blocked_count_check check (blocked_count between 1 and 100),
  constraint event_blacklist_entries_email_check check (email = lower(btrim(email)) and email <> ''),
  constraint event_blacklist_entries_reason_check check (btrim(reason) <> '' and length(reason) <= 1000)
);

create unique index if not exists event_blacklist_entries_open_registration_uidx
  on public.event_blacklist_entries(absent_registration_id)
  where removed_at is null and absent_registration_id is not null;

create index if not exists event_blacklist_entries_email_idx
  on public.event_blacklist_entries(email) where removed_at is null;

create index if not exists event_blacklist_entries_person_idx
  on public.event_blacklist_entries(person_id) where removed_at is null;

alter table public.event_blacklist_entries enable row level security;
revoke all on public.event_blacklist_entries from public, anon, authenticated;
grant select, insert, update on public.event_blacklist_entries to service_role;

comment on table public.event_blacklist_entries is
  'VAM00045: mỗi dòng là một lượt vắng admin đưa vào black list, chặn đăng ký N sự kiện kế tiếp (cùng chuỗi, hoặc sự kiện lẻ kế tiếp). Gỡ sớm = ghi removed_at, không xoá dòng.';

-- ------------------------------------------------------------
-- Phạm vi chặn của một lượt
-- ------------------------------------------------------------
create or replace function public.vam_event_blacklist_scope(p_absent_event uuid, p_count integer)
returns setof uuid
language sql
stable
set search_path = public
as $fn$
  select e.id
    from public.events a
    join public.events e
      on e.id <> a.id
     and coalesce(e.status, 'active') <> 'cancelled'
     and e.starts_at is not null
     and ((a.series_id is not null and e.series_id = a.series_id)
          or (a.series_id is null and e.series_id is null))
     and (e.starts_at, e.id) > (a.starts_at, a.id)
   where a.id = p_absent_event
     and a.starts_at is not null
   order by e.starts_at, e.id
   limit greatest(coalesce(p_count, 0), 0);
$fn$;

revoke all on function public.vam_event_blacklist_scope(uuid, integer) from public, anon, authenticated;
grant execute on function public.vam_event_blacklist_scope(uuid, integer) to service_role;

-- ------------------------------------------------------------
-- Trigger chặn đăng ký
-- ------------------------------------------------------------
create or replace function public.vam_enforce_event_blacklist()
returns trigger
language plpgsql
set search_path = public
as $fn$
declare
  v_email text;
  v_entry uuid;
begin
  -- BTC nhập tay và import là quyết định của admin: không chặn.
  if coalesce(new.registration_source, '') not in ('public_form', 'walk_in') and not coalesce(new.is_walk_in, false) then
    return new;
  end if;
  -- Huỷ / bị từ chối không giữ chỗ nào.
  if coalesce(new.registration_status, '') in ('cancelled', 'rejected') then
    return new;
  end if;
  v_email := lower(btrim(coalesce(new.email, '')));

  if tg_op = 'UPDATE' then
    -- Sửa một đăng ký đang còn hiệu lực ở cùng buổi, cùng email: không phải lượt đăng ký mới.
    if coalesce(old.registration_status, '') not in ('cancelled', 'rejected')
       and lower(btrim(coalesce(old.email, ''))) = v_email
       and old.event_id = new.event_id then
      return new;
    end if;
  end if;

  select b.id into v_entry
    from public.event_blacklist_entries b
   where b.removed_at is null
     and ((v_email <> '' and b.email = v_email)
          or (new.linked_person_id is not null and b.person_id = new.linked_person_id))
     and new.event_id in (select public.vam_event_blacklist_scope(b.absent_event_id, b.blocked_count))
   limit 1;

  if v_entry is not null then
    raise exception 'EVENT_REGISTRATION_BLACKLISTED'
      using detail = format('entry=%s', v_entry);
  end if;
  return new;
end
$fn$;

create or replace trigger event_registrations_blacklist
  before insert or update of email, registration_status, event_id, linked_person_id
  on public.event_registrations
  for each row
  execute function public.vam_enforce_event_blacklist();

revoke all on function public.vam_enforce_event_blacklist() from public, anon, authenticated;

-- ------------------------------------------------------------
-- Tự kiểm
-- ------------------------------------------------------------
do $contract$
begin
  if to_regclass('public.event_blacklist_entries') is null then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu bảng event_blacklist_entries';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.event_blacklist_entries'::regclass) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: event_blacklist_entries chưa bật RLS';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'event_blacklist_entries') then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: event_blacklist_entries có policy';
  end if;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name = 'event_blacklist_entries'
                and grantee in ('anon', 'authenticated', 'PUBLIC')) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: anon/authenticated còn quyền trên event_blacklist_entries';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.event_registrations'::regclass
      and tgname = 'event_registrations_blacklist'
      and tgfoid = 'public.vam_enforce_event_blacklist()'::regprocedure
      and not tgisinternal
  ) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu trigger event_registrations_blacklist';
  end if;
  if has_function_privilege('anon', 'public.vam_event_blacklist_scope(uuid, integer)', 'execute')
     or has_function_privilege('authenticated', 'public.vam_enforce_event_blacklist()', 'execute') then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: anon/authenticated gọi được hàm black list';
  end if;
end;
$contract$;

notify pgrst, 'reload schema';

commit;
