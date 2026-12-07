-- =============================================================================
-- Form Confirm cho Sự kiện (đề xuất VAM00046, 03/12/2026)
-- =============================================================================
-- CẦN ÁP TRƯỚC KHI MERGE PR: mã mới đọc custom_forms.event_link_type, events.capacity_basis,
-- event_registrations.event_confirmed_at và gọi vam_custom_form_event_confirm().
--
-- Thêm:
--   custom_forms.event_link_type          'registration' (mặc định — mọi liên kết cũ giữ hành vi cũ) | 'confirm'
--   events.capacity_basis                 'registration' (mặc định, như cũ) | 'confirm'
--   event_registrations.event_confirmed_at, event_confirm_form_id
--                                         "Đã Confirm" qua form Confirm. KHÁC confirmed_at (BTC duyệt đăng ký).
--   vam_custom_form_event_register()      thay bản 20261030120000: chỉ khác ở chỗ không chặn sức chứa khi
--                                         capacity_basis = 'confirm'
--   vam_custom_form_event_confirm()       đối chiếu đăng ký theo email (cơ chế nhận diện sẵn có), đánh dấu
--                                         Đã Confirm một lần, kiểm sức chứa theo Confirm — dưới khoá theo sự kiện
--
-- Chạy lại lần hai không sao.
-- =============================================================================

do $prereq$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'custom_forms' and column_name = 'event_id') then
    raise exception 'PREREQ_MISSING: cần migration 20261030120000 (form ↔ sự kiện) chạy trước';
  end if;
end
$prereq$;

alter table public.custom_forms
  add column if not exists event_link_type text not null default 'registration';
alter table public.events
  add column if not exists capacity_basis text not null default 'registration';
alter table public.event_registrations
  add column if not exists event_confirmed_at timestamptz null,
  add column if not exists event_confirm_form_id uuid null references public.custom_forms(id) on delete set null;

do $checks$
begin
  if not exists (select 1 from pg_constraint where conname = 'custom_forms_event_link_type_check') then
    alter table public.custom_forms
      add constraint custom_forms_event_link_type_check check (event_link_type in ('registration', 'confirm'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'events_capacity_basis_check') then
    alter table public.events
      add constraint events_capacity_basis_check check (capacity_basis in ('registration', 'confirm'));
  end if;
end
$checks$;

create index if not exists event_registrations_event_confirmed_idx
  on public.event_registrations (event_id) where event_confirmed_at is not null;

-- ---------------------------------------------------------------------------
-- Đăng ký từ form (bản 20261030120000, thêm capacity_basis).
-- ---------------------------------------------------------------------------
create or replace function public.vam_custom_form_event_register(
  p_event_id uuid,
  p_form_id uuid,
  p_form_limit integer,
  p_payload jsonb
)
returns jsonb
language plpgsql
set search_path = public
as $fn$
declare
  v_event record;
  v_existing record;
  v_seats integer;
  v_form_seats integer;
  v_full boolean;
  v_status text;
  v_payload jsonb;
  v_cols text;
  v_id uuid;
  v_email text := lower(btrim(coalesce(p_payload ->> 'email', '')));
begin
  if v_email = '' then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('event_registration:' || p_event_id::text, 0));

  select id, status, capacity_limit_enabled, capacity_limit, waitlist_enabled, approval_required,
         coalesce(capacity_basis, 'registration') as capacity_basis
    into v_event from public.events where id = p_event_id;
  if not found or coalesce(v_event.status, 'active') = 'cancelled' then
    return jsonb_build_object('status', 'event_closed');
  end if;

  select id, full_name, registration_status into v_existing
    from public.event_registrations
   where event_id = p_event_id and lower(email) = v_email and registration_status <> 'cancelled'
   limit 1;
  if found then
    return jsonb_build_object('status', 'existing', 'id', v_existing.id, 'full_name', v_existing.full_name,
                              'registration_status', v_existing.registration_status);
  end if;

  select count(*) into v_seats from public.event_registrations
   where event_id = p_event_id and registration_status in ('registered', 'pending_review', 'confirmed');
  if p_form_limit is not null then
    select count(*) into v_form_seats from public.event_registrations
     where event_id = p_event_id and custom_form_id = p_form_id
       and registration_status in ('registered', 'pending_review', 'confirmed');
    if v_form_seats >= p_form_limit then
      return jsonb_build_object('status', 'form_full');
    end if;
  end if;
  -- VAM00046: sức chứa tính theo số Confirm thì đăng ký không giữ ghế; chặn ở bước Confirm.
  v_full := v_event.capacity_basis = 'registration' and coalesce(v_event.capacity_limit_enabled, false) and v_event.capacity_limit is not null
            and v_seats >= v_event.capacity_limit;
  if v_full and not coalesce(v_event.waitlist_enabled, false) then
    return jsonb_build_object('status', 'event_full');
  end if;
  v_status := case when v_full then 'waitlisted'
                   when coalesce(v_event.approval_required, false) then 'pending_review'
                   else 'registered' end;

  v_payload := (p_payload - 'id' - 'registration_status' - 'event_id' - 'custom_form_id')
    || jsonb_build_object('event_id', p_event_id, 'custom_form_id', p_form_id, 'registration_status', v_status,
                          'email', v_email);
  select string_agg(quote_ident(k), ', ') into v_cols
    from jsonb_object_keys(v_payload) as k
   where exists (select 1 from information_schema.columns c
                  where c.table_schema = 'public' and c.table_name = 'event_registrations' and c.column_name = k);
  begin
    execute format(
      'insert into public.event_registrations (%1$s) select %1$s from jsonb_populate_record(null::public.event_registrations, $1) returning id',
      v_cols)
      using v_payload into v_id;
  exception when unique_violation then
    -- Một đường đăng ký khác (form Sự kiện) vừa ghi cùng email ngoài khoá này.
    select id, full_name, registration_status into v_existing
      from public.event_registrations
     where event_id = p_event_id and lower(email) = v_email and registration_status <> 'cancelled'
     limit 1;
    return jsonb_build_object('status', 'existing', 'id', v_existing.id, 'full_name', v_existing.full_name,
                              'registration_status', v_existing.registration_status);
  end;
  return jsonb_build_object('status', 'inserted', 'id', v_id, 'registration_status', v_status);
end
$fn$;

-- ---------------------------------------------------------------------------
-- Confirm từ form, dưới cùng khoá theo sự kiện với đăng ký:
--   - không có đăng ký còn hiệu lực theo email → {status: not_registered}
--   - đăng ký đang chờ duyệt / danh sách chờ / bị từ chối → {status: not_eligible}
--   - đã Confirm rồi → {status: already_confirmed} (không ghi gì, không gửi lại QR)
--   - capacity_basis = 'confirm' và số Confirm đã đủ → {status: event_full}
--   - còn lại đặt event_confirmed_at → {status: confirmed, id, full_name}
-- ---------------------------------------------------------------------------
create or replace function public.vam_custom_form_event_confirm(p_event_id uuid, p_form_id uuid, p_email text)
returns jsonb
language plpgsql
set search_path = public
as $fn$
declare
  v_event record;
  v_reg record;
  v_count integer;
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email = '' then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('event_registration:' || p_event_id::text, 0));

  select id, status, capacity_limit_enabled, capacity_limit, coalesce(capacity_basis, 'registration') as capacity_basis
    into v_event from public.events where id = p_event_id;
  if not found or coalesce(v_event.status, 'active') = 'cancelled' then
    return jsonb_build_object('status', 'event_closed');
  end if;

  select id, full_name, registration_status, event_confirmed_at into v_reg
    from public.event_registrations
   where event_id = p_event_id and lower(email) = v_email and registration_status <> 'cancelled'
   order by created_at asc
   limit 1;
  if not found then
    return jsonb_build_object('status', 'not_registered');
  end if;
  if v_reg.event_confirmed_at is not null then
    return jsonb_build_object('status', 'already_confirmed', 'id', v_reg.id, 'full_name', v_reg.full_name);
  end if;
  if v_reg.registration_status not in ('registered', 'confirmed') then
    return jsonb_build_object('status', 'not_eligible', 'id', v_reg.id, 'registration_status', v_reg.registration_status);
  end if;

  if v_event.capacity_basis = 'confirm' and coalesce(v_event.capacity_limit_enabled, false)
     and v_event.capacity_limit is not null then
    select count(*) into v_count from public.event_registrations
     where event_id = p_event_id and event_confirmed_at is not null
       and registration_status not in ('cancelled', 'rejected');
    if v_count >= v_event.capacity_limit then
      return jsonb_build_object('status', 'event_full');
    end if;
  end if;

  update public.event_registrations
     set event_confirmed_at = now(), event_confirm_form_id = p_form_id, updated_at = now()
   where id = v_reg.id;
  return jsonb_build_object('status', 'confirmed', 'id', v_reg.id, 'full_name', v_reg.full_name,
                            'registration_status', v_reg.registration_status);
end
$fn$;

revoke all on function public.vam_custom_form_event_register(uuid, uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.vam_custom_form_event_confirm(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.vam_custom_form_event_register(uuid, uuid, integer, jsonb) to service_role;
grant execute on function public.vam_custom_form_event_confirm(uuid, uuid, text) to service_role;

do $check$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'event_registrations' and column_name = 'event_confirmed_at')
     or not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'events' and column_name = 'capacity_basis')
     or not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'custom_forms' and column_name = 'event_link_type') then
    raise exception 'SELF_CHECK: thiếu cột Form Confirm';
  end if;
  if exists (select 1 from public.custom_forms where event_link_type is distinct from 'registration' and event_link_type <> 'confirm') then
    raise exception 'SELF_CHECK: event_link_type sai giá trị';
  end if;
  if has_function_privilege('anon', 'public.vam_custom_form_event_confirm(uuid, uuid, text)', 'execute') then
    raise exception 'SELF_CHECK: anon gọi được hàm Confirm';
  end if;
  raise notice 'Form Confirm sự kiện: sẵn sàng';
end
$check$;

notify pgrst, 'reload schema';
