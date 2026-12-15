-- Báo ban tổ chức — Mentoring issue (anh Hoàng 16/12/2026).
--
-- Sau tháng đầu ghép cặp, nhiều cặp chưa có buổi gặp đầu tiên. Hai link CÔNG KHAI, không đăng nhập:
--   /mentor/bao-btc-mentoring-issue  — mentor báo vấn đề về mentee  (vai_nguoi_bao = 'mentor')
--   /mentee/bao-btc-mentoring-issue  — mentee báo vấn đề về mentor  (vai_nguoi_bao = 'mentee')
-- Core team + Support team + admin + super admin xem ở Vận hành › Issue và trong "Công việc của tôi".
--
-- MỘT bảng cho cả hai chiều. Tên ghi ĐÚNG như người điền gõ; việc dò khớp với mentor/mentee/cặp ghép
-- làm lúc đọc ở máy chủ, không lưu vào đây (người điền là bên thứ ba, tên gõ sai không được chặn gửi).
--
-- Mã vấn đề KHÔNG liệt kê trong ràng buộc: danh sách nằm ở lib/mentoring-issue-options.ts và được máy chủ
-- kiểm lại; database chỉ giữ hình dạng (chữ thường + gạch dưới). Thêm một mục vấn đề vì thế không cần
-- migration mới — viết đè một danh sách đóng ở đây là chỗ để một lần thêm quên chép lại mục cũ.
--
-- Chỉ máy chủ (service_role) đọc/ghi SAU KHI tự kiểm quyền ở lib/mentoring-issues.ts. anon/authenticated
-- không có quyền gì: khoá công khai nằm sẵn trong mã trang web, và bảng mang tên người thật.
--
-- Bản thu âm: kho RIÊNG TƯ 'mentoring-issue-audio'. Trình duyệt tải thẳng lên kho bằng link ký sẵn do
-- máy chủ cấp (không qua thân request của Vercel, trần 4,5 MB); máy chủ đọc byte đầu để quyết loại tệp
-- trước khi ghi đường dẫn vào bảng. Nghe lại bằng link ký ngắn hạn, chỉ cấp sau cổng quyền.

create table if not exists public.mentoring_issue_reports (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons(id) on delete set null,
  vai_nguoi_bao text not null check (vai_nguoi_bao in ('mentor', 'mentee')),
  ten_nguoi_bao text not null check (char_length(btrim(ten_nguoi_bao)) between 2 and 120),
  ten_doi_phuong text not null check (char_length(btrim(ten_doi_phuong)) between 2 and 120),
  van_de text[] not null check (
    cardinality(van_de) between 1 and 20
    and array_to_string(van_de, ',') ~ '^[a-z_]{2,40}(,[a-z_]{2,40})*$'
  ),
  noi_dung_khac text check (char_length(noi_dung_khac) <= 2000),
  noi_dung_khac_am_thanh text check (char_length(noi_dung_khac_am_thanh) <= 200),
  de_xuat text check (char_length(de_xuat) <= 2000),
  de_xuat_am_thanh text check (char_length(de_xuat_am_thanh) <= 200),
  -- Băm địa chỉ IP (không lưu IP thô): chỉ để giới hạn tần suất gửi.
  ip_bam text check (char_length(ip_bam) <= 64),
  gui_luc timestamptz not null default now(),
  trang_thai text not null default 'moi' check (trang_thai in ('moi', 'dang_xu_ly', 'da_xu_ly')),
  nguoi_xu_ly uuid references public.admin_users(id) on delete set null,
  ghi_chu_noi_bo text check (char_length(ghi_chu_noi_bo) <= 4000),
  xu_ly_luc timestamptz,
  cap_nhat_luc timestamptz not null default now(),
  -- Chọn "Nội dung khác" thì phải có chữ hoặc bản thu. Máy chủ đã kiểm; đây là lưới cuối.
  constraint mentoring_issue_reports_khac_can_noi_dung check (
    not ('noi_dung_khac' = any (van_de))
    or char_length(btrim(coalesce(noi_dung_khac, ''))) > 0
    or noi_dung_khac_am_thanh is not null
  )
);
create index if not exists mentoring_issue_reports_trang_thai_idx
  on public.mentoring_issue_reports (vai_nguoi_bao, trang_thai, gui_luc desc);
create index if not exists mentoring_issue_reports_ip_idx
  on public.mentoring_issue_reports (ip_bam, gui_luc desc);

alter table public.mentoring_issue_reports enable row level security;
revoke all on public.mentoring_issue_reports from public, anon, authenticated, service_role;
grant select, insert, update on public.mentoring_issue_reports to service_role;

-- Sổ link tải bản thu: MỖI link máy chủ cấp là một dòng, ghi TRƯỚC khi trả link (ghi hỏng → không cấp).
-- Vì sao cần sổ riêng: cấp link ký sẵn không tạo tệp nào trong kho, nên đếm tệp trong kho để giới hạn thì
-- người lạ xin N link liền tay vẫn thấy đếm = 0 và nhận đủ N link (mỗi link sống 2 giờ, mỗi tệp 5 MB).
-- Giới hạn tần suất đếm trên bảng này (theo IP băm và trần chung). da_don_luc: máy chủ đã xét dọn bản thu
-- mồ côi của dòng này (tệp không báo cáo nào trỏ tới sau 3 giờ bị xoá khỏi kho) — đánh dấu, không xoá dòng.
create table if not exists public.mentoring_issue_audio_links (
  id uuid primary key default gen_random_uuid(),
  ip_bam text not null check (char_length(ip_bam) <= 64),
  path text not null unique check (char_length(path) <= 200),
  cap_luc timestamptz not null default now(),
  da_don_luc timestamptz
);
create index if not exists mentoring_issue_audio_links_ip_idx
  on public.mentoring_issue_audio_links (ip_bam, cap_luc desc);
create index if not exists mentoring_issue_audio_links_cap_luc_idx
  on public.mentoring_issue_audio_links (cap_luc);

alter table public.mentoring_issue_audio_links enable row level security;
revoke all on public.mentoring_issue_audio_links from public, anon, authenticated, service_role;
grant select, insert, update on public.mentoring_issue_audio_links to service_role;

-- Kho âm thanh riêng. Không policy nào cho anon/authenticated: tải lên bằng link ký sẵn, nghe bằng link
-- ký sẵn, cả hai do máy chủ cấp. Bọc điều kiện để môi trường thử không có schema storage vẫn chạy.
do $bucket$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('mentoring-issue-audio', 'mentoring-issue-audio', false, 5242880,
              array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav'])
      on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
  end if;
end
$bucket$;

-- Sổ thao tác quản trị: NỐI THÊM loại mentoring_issue_update vào ràng buộc hiện có (nếu có ràng buộc).
do $audit$
declare
  v_def text;
  v_rebuilt text;
  v_after text;
  v_before_values text[];
  v_after_values text[];
  v_quotes integer;
begin
  if to_regclass('public.admin_audit_log') is null then
    return;
  end if;
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
   where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_type_check';
  if v_def is null or position(quote_literal('mentoring_issue_update') in v_def) > 0 then
    return;
  end if;
  -- Đếm giá trị TRƯỚC khi nối (khuôn 20260920060000): số dấu nháy phải đúng gấp đôi số giá trị đọc được,
  -- không thì định nghĩa có dạng lạ và phép nối bên dưới không chắc giữ nguyên danh sách cũ.
  select array_agg(m[1] order by m[1]) into v_before_values
    from regexp_matches(v_def, '''([^'']*)''::text', 'g') as m;
  v_quotes := length(v_def) - length(replace(v_def, '''', ''));
  if v_before_values is null or v_quotes <> cardinality(v_before_values) * 2 then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: đọc được % giá trị nhưng đếm được % dấu nháy',
      coalesce(cardinality(v_before_values), 0), v_quotes;
  end if;
  v_rebuilt := regexp_replace(v_def, '(\]\)+)$', ', ''mentoring_issue_update''::text\1');
  if v_rebuilt = v_def then
    raise exception 'Không nối thêm được loại thao tác vào: %', v_def;
  end if;
  execute 'alter table public.admin_audit_log drop constraint admin_audit_log_action_type_check';
  execute 'alter table public.admin_audit_log add constraint admin_audit_log_action_type_check ' || replace(v_rebuilt, 'CHECK ', 'check ');
  -- Sau khi nối: đúng các giá trị cũ + đúng một giá trị mới. Mất một loại cũ nghĩa là những dòng nhật ký
  -- loại đó lặng lẽ ngừng ghi được — lỗi chỉ lộ ra lúc cần nhật ký nhất.
  select pg_get_constraintdef(c.oid) into v_after from pg_constraint c
   where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_type_check';
  select array_agg(m[1] order by m[1]) into v_after_values
    from regexp_matches(v_after, '''([^'']*)''::text', 'g') as m;
  if coalesce(cardinality(v_after_values), 0) <> cardinality(v_before_values) + 1
     or not (v_after_values @> v_before_values)
     or not ('mentoring_issue_update' = any (v_after_values)) then
    raise exception 'SCHEMA_CONTRACT_VIOLATION: trước % giá trị + 1 → sau % giá trị (mất giá trị cũ hoặc thừa giá trị lạ)',
      cardinality(v_before_values), coalesce(cardinality(v_after_values), 0);
  end if;
end
$audit$;

do $check$
declare
  t constant text := 'public.mentoring_issue_reports';
  l constant text := 'public.mentoring_issue_audio_links';
  v_def text;
begin
  if to_regclass(t) is null then
    raise exception 'SELF_CHECK: thiếu bảng mentoring_issue_reports';
  end if;
  if not exists (select 1 from pg_class where oid = t::regclass and relrowsecurity) then
    raise exception 'SELF_CHECK: mentoring_issue_reports chưa bật RLS';
  end if;
  if has_table_privilege('anon', t, 'select') or has_table_privilege('anon', t, 'insert')
     or has_table_privilege('anon', t, 'update') or has_table_privilege('authenticated', t, 'select')
     or has_table_privilege('authenticated', t, 'insert') or has_table_privilege('authenticated', t, 'update') then
    raise exception 'SELF_CHECK: anon/authenticated còn đọc hoặc ghi được mentoring_issue_reports';
  end if;
  if not has_table_privilege('service_role', t, 'select') or not has_table_privilege('service_role', t, 'insert')
     or not has_table_privilege('service_role', t, 'update') then
    raise exception 'SELF_CHECK: máy chủ chưa đọc/ghi được mentoring_issue_reports';
  end if;
  if has_table_privilege('service_role', t, 'delete') then
    raise exception 'SELF_CHECK: mentoring_issue_reports không được xoá từ ứng dụng';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = t::regclass and conname = 'mentoring_issue_reports_khac_can_noi_dung') then
    raise exception 'SELF_CHECK: thiếu ràng buộc Nội dung khác';
  end if;
  -- Sổ link tải bản thu: thiếu nó thì máy chủ không cấp được link nào (fail-closed), nhưng phải biết ngay.
  if to_regclass(l) is null then
    raise exception 'SELF_CHECK: thiếu bảng mentoring_issue_audio_links';
  end if;
  if not exists (select 1 from pg_class where oid = l::regclass and relrowsecurity) then
    raise exception 'SELF_CHECK: mentoring_issue_audio_links chưa bật RLS';
  end if;
  if has_table_privilege('anon', l, 'select') or has_table_privilege('anon', l, 'insert')
     or has_table_privilege('anon', l, 'update') or has_table_privilege('anon', l, 'delete')
     or has_table_privilege('authenticated', l, 'select') or has_table_privilege('authenticated', l, 'insert')
     or has_table_privilege('authenticated', l, 'update') or has_table_privilege('authenticated', l, 'delete') then
    raise exception 'SELF_CHECK: anon/authenticated còn đọc hoặc ghi được mentoring_issue_audio_links';
  end if;
  if not has_table_privilege('service_role', l, 'select') or not has_table_privilege('service_role', l, 'insert')
     or not has_table_privilege('service_role', l, 'update') then
    raise exception 'SELF_CHECK: máy chủ chưa đọc/ghi được mentoring_issue_audio_links';
  end if;
  if has_table_privilege('service_role', l, 'delete') then
    raise exception 'SELF_CHECK: mentoring_issue_audio_links không được xoá từ ứng dụng';
  end if;
  if to_regclass('public.mentoring_issue_audio_links_ip_idx') is null
     or to_regclass('public.mentoring_issue_audio_links_cap_luc_idx') is null then
    raise exception 'SELF_CHECK: thiếu chỉ mục của mentoring_issue_audio_links';
  end if;
  if to_regclass('public.admin_audit_log') is not null then
    select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
     where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_type_check';
    if v_def is not null and position(quote_literal('mentoring_issue_update') in v_def) = 0 then
      raise exception 'SELF_CHECK: admin_audit_log_action_type_check thiếu mentoring_issue_update';
    end if;
  end if;
  -- Lồng hai tầng: biểu thức nhắc storage.buckets hỏng ngay khi schema storage không có (môi trường thử).
  if to_regclass('storage.buckets') is not null then
    if not exists (select 1 from storage.buckets where id = 'mentoring-issue-audio' and public = false) then
      raise exception 'SELF_CHECK: thiếu kho âm thanh riêng mentoring-issue-audio';
    end if;
  end if;
  raise notice 'Mentoring issue: sẵn sàng';
end
$check$;

notify pgrst, 'reload schema';
