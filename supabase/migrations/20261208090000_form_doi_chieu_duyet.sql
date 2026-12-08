-- ============================================================
-- Duyệt tay dòng "Cần xem xét" ở trang Đối chiếu form (VAM00040 đợt 2, 08/12/2026)
-- ============================================================
--
-- Đợt 1 (PR #325) tách lần nộp chỉ trùng MỘT PHẦN với danh sách mentee/mentor ra nhóm "Cần xem xét"
-- và không tự chọn ứng viên. Đợt 2: admin chốt từng dòng, quyết định được lưu ở đây:
--   - 'nguoi'    : lần nộp này là của người person_id (một ứng viên trong danh sách vai đang xem)
--                  → tính là đã nộp;
--   - 'vai_khac' : người nộp là mentor khi đang xem mentee (hoặc ngược lại) → ngoài danh sách;
--   - 'ngoai'    : người ngoài hệ thống → ngoài danh sách.
-- Mỗi lần nộp có tối đa một quyết định cho mỗi vai (mentee / mentor): cùng một câu trả lời có thể
-- được xem ở cả hai trang đối chiếu. Bỏ duyệt = xoá dòng (dòng quay về "Cần xem xét").
--
-- Bảng chỉ máy chủ đọc/ghi (service role): bật RLS, không policy, thu hồi quyền anon/authenticated.
-- Không sửa dòng dữ liệu nào đang có. Chạy lại nhiều lần vô hại.
-- ============================================================

begin;

set local lock_timeout = '10s';

do $prereq$
begin
  if to_regclass('public.custom_forms') is null or to_regclass('public.custom_form_responses') is null
     or to_regclass('public.people') is null then
    raise exception 'PREREQ_MISSING: cần public.custom_forms, public.custom_form_responses, public.people';
  end if;
end;
$prereq$;

create table if not exists public.custom_form_roster_decisions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.custom_forms(id) on delete cascade,
  response_id uuid not null references public.custom_form_responses(id) on delete cascade,
  role text not null,
  decision text not null,
  person_id uuid null references public.people(id) on delete cascade,
  decided_by uuid null,
  decided_at timestamptz not null default now(),
  constraint custom_form_roster_decisions_role_check check (role in ('mentee', 'mentor')),
  constraint custom_form_roster_decisions_decision_check check (decision in ('nguoi', 'vai_khac', 'ngoai')),
  constraint custom_form_roster_decisions_person_check check ((decision = 'nguoi') = (person_id is not null))
);

create unique index if not exists custom_form_roster_decisions_response_role_uidx
  on public.custom_form_roster_decisions(response_id, role);

create index if not exists custom_form_roster_decisions_form_idx
  on public.custom_form_roster_decisions(form_id, role);

alter table public.custom_form_roster_decisions enable row level security;
revoke all on public.custom_form_roster_decisions from public, anon, authenticated;
grant select, insert, update, delete on public.custom_form_roster_decisions to service_role;

comment on table public.custom_form_roster_decisions is
  'VAM00040 đợt 2: quyết định tay cho lần nộp form chỉ trùng một phần với danh sách mentee/mentor (nguoi / vai_khac / ngoai). Bỏ duyệt = xoá dòng.';

-- ------------------------------------------------------------
-- Tự kiểm
-- ------------------------------------------------------------
do $contract$
begin
  if to_regclass('public.custom_form_roster_decisions') is null then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu bảng custom_form_roster_decisions';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.custom_form_roster_decisions'::regclass) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: custom_form_roster_decisions chưa bật RLS';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'custom_form_roster_decisions') then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: custom_form_roster_decisions có policy';
  end if;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name = 'custom_form_roster_decisions'
                and grantee in ('anon', 'authenticated', 'PUBLIC')) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: anon/authenticated còn quyền trên custom_form_roster_decisions';
  end if;
  if to_regclass('public.custom_form_roster_decisions_response_role_uidx') is null then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu chỉ mục duy nhất (response_id, role)';
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.custom_form_roster_decisions'::regclass
                    and conname = 'custom_form_roster_decisions_person_check') then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: thiếu ràng buộc person_check';
  end if;
end;
$contract$;

notify pgrst, 'reload schema';

commit;
