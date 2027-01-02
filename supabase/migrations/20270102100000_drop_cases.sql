-- Drop Case (VAM00066): theo dõi và phân công xử lý một cặp đã dừng.
--
-- MỘT cặp = MỘT case (chủ chốt 02/01/2027): match_id là duy nhất. Bảng chỉ giữ thứ CRM chưa có — trạng thái
-- xử lý, người phụ trách, hạn, kết quả cuối. Lịch sử liên hệ vẫn nằm ở crm_notes (crm_notes.match_id), không
-- chép sang đây. Không trigger nào tự tạo case khi cặp dừng: Admin / Core Team / Support Team chủ động tạo.
--
-- Hai trạng thái riêng, không suy ra lẫn nhau:
--   trang_thai — của case: chua_lien_he | dang_xu_ly | da_dong
--   viec       — của người phụ trách trong "Công việc của tôi": can_lam | dang_lam | hoan_tat
-- Liên kết duy nhất là đóng case thì việc hoàn tất (chủ chốt), và ràng buộc bên dưới giữ đúng điều đó.
--
-- Mã kết quả dùng chung danh sách Mentoring issue (lib/mentoring-issue-options.ts); database chỉ giữ hình dạng,
-- nên thêm một lý do không cần migration.

create table if not exists public.drop_cases (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches(id) on delete restrict,
  season_id uuid references public.seasons(id) on delete set null,
  ben_drop text not null check (ben_drop in ('mentor', 'mentee', 'ca_hai')),
  trang_thai text not null default 'chua_lien_he' check (trang_thai in ('chua_lien_he', 'dang_xu_ly', 'da_dong')),
  phu_trach uuid references public.admin_users(id) on delete set null,
  han date,
  viec text not null default 'can_lam' check (viec in ('can_lam', 'dang_lam', 'hoan_tat')),
  ket_qua text check (ket_qua ~ '^[a-z_]{2,40}$'),
  ket_qua_khac text check (char_length(ket_qua_khac) <= 1000),
  tao_boi uuid references public.admin_users(id) on delete set null,
  tao_luc timestamptz not null default now(),
  dong_boi uuid references public.admin_users(id) on delete set null,
  dong_luc timestamptz,
  cap_nhat_luc timestamptz not null default now(),
  constraint drop_cases_dong_du_ket_qua check (
    (trang_thai = 'da_dong' and ket_qua is not null and dong_luc is not null and viec = 'hoan_tat')
    or (trang_thai <> 'da_dong' and ket_qua is null and ket_qua_khac is null and dong_luc is null and viec <> 'hoan_tat')
  ),
  constraint drop_cases_ly_do_khac_co_chu check (
    ket_qua is distinct from 'noi_dung_khac' or char_length(btrim(coalesce(ket_qua_khac, ''))) > 0
  )
);
create index if not exists drop_cases_phu_trach_idx on public.drop_cases (phu_trach, trang_thai);

alter table public.drop_cases enable row level security;
revoke all on public.drop_cases from public, anon, authenticated, service_role;
grant select, insert, update on public.drop_cases to service_role;

-- NỐI THÊM một giá trị vào ràng buộc danh sách đang có (không viết đè): thư giao case, và sổ thao tác quản trị.
do $noi$
declare
  r record;
  v_def text;
  v_rebuilt text;
  v_after text;
  v_before_values text[];
  v_after_values text[];
begin
  for r in
    select * from (values
      ('public.outbound_emails', 'outbound_emails_kind_check', 'drop_case_assigned'),
      ('public.admin_audit_log', 'admin_audit_log_action_type_check', 'drop_case_update')
    ) as x(bang, rang_buoc, gia_tri)
  loop
    if to_regclass(r.bang) is null then
      continue;
    end if;
    select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
     where c.conrelid = r.bang::regclass and c.conname = r.rang_buoc;
    if v_def is null or position(quote_literal(r.gia_tri) in v_def) > 0 then
      continue;
    end if;
    select array_agg(m[1] order by m[1]) into v_before_values
      from regexp_matches(v_def, '''([^'']*)''::text', 'g') as m;
    if v_before_values is null
       or length(v_def) - length(replace(v_def, '''', '')) <> cardinality(v_before_values) * 2 then
      raise exception 'SCHEMA_CONTRACT_VIOLATION: % có dạng lạ: %', r.rang_buoc, v_def;
    end if;
    v_rebuilt := regexp_replace(v_def, '(\]\)+)$', ', ' || quote_literal(r.gia_tri) || '::text\1');
    if v_rebuilt = v_def then
      raise exception 'Không nối thêm được % vào %', r.gia_tri, v_def;
    end if;
    execute format('alter table %s drop constraint %I', r.bang, r.rang_buoc);
    execute format('alter table %s add constraint %I %s', r.bang, r.rang_buoc, v_rebuilt);
    select pg_get_constraintdef(c.oid) into v_after from pg_constraint c
     where c.conrelid = r.bang::regclass and c.conname = r.rang_buoc;
    select array_agg(m[1] order by m[1]) into v_after_values
      from regexp_matches(v_after, '''([^'']*)''::text', 'g') as m;
    if coalesce(cardinality(v_after_values), 0) <> cardinality(v_before_values) + 1
       or not (v_after_values @> v_before_values) or not (r.gia_tri = any (v_after_values)) then
      raise exception 'SCHEMA_CONTRACT_VIOLATION: % mất giá trị cũ hoặc thừa giá trị lạ', r.rang_buoc;
    end if;
  end loop;
end
$noi$;

do $check$
declare
  t constant text := 'public.drop_cases';
  p text;
  v_def text;
begin
  if not exists (select 1 from pg_class where oid = t::regclass and relrowsecurity) then
    raise exception 'SELF_CHECK: drop_cases chưa bật RLS';
  end if;
  foreach p in array array['select', 'insert', 'update', 'delete'] loop
    if has_table_privilege('anon', t, p) or has_table_privilege('authenticated', t, p) then
      raise exception 'SELF_CHECK: anon/authenticated còn quyền % trên drop_cases', p;
    end if;
    if has_table_privilege('service_role', t, p) is distinct from (p <> 'delete') then
      raise exception 'SELF_CHECK: quyền % của máy chủ trên drop_cases sai', p;
    end if;
  end loop;
  if (select count(*) from pg_constraint where conrelid = t::regclass
        and conname in ('drop_cases_dong_du_ket_qua', 'drop_cases_ly_do_khac_co_chu', 'drop_cases_match_id_key')) <> 3 then
    raise exception 'SELF_CHECK: drop_cases thiếu ràng buộc';
  end if;
  if to_regclass('public.outbound_emails') is not null then
    select pg_get_constraintdef(oid) into v_def from pg_constraint
     where conrelid = 'public.outbound_emails'::regclass and conname = 'outbound_emails_kind_check';
    if v_def is not null and position('''drop_case_assigned''' in v_def) = 0 then
      raise exception 'SELF_CHECK: outbound_emails_kind_check thiếu drop_case_assigned';
    end if;
  end if;
  if to_regclass('public.admin_audit_log') is not null then
    select pg_get_constraintdef(oid) into v_def from pg_constraint
     where conrelid = 'public.admin_audit_log'::regclass and conname = 'admin_audit_log_action_type_check';
    if v_def is not null and position('''drop_case_update''' in v_def) = 0 then
      raise exception 'SELF_CHECK: admin_audit_log_action_type_check thiếu drop_case_update';
    end if;
  end if;
  raise notice 'Drop Case: sẵn sàng';
end
$check$;

notify pgrst, 'reload schema';
