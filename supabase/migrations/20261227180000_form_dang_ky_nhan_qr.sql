-- =============================================================================
-- Form "Đăng ký nhận QR" và trần 300 trường (đề xuất VAM00065, 27/12/2026)
-- =============================================================================
-- CẦN ÁP TRƯỚC KHI MERGE PR: mã mới ghi event_link_type = 'registration_qr', lưu form trên 60 trường và
-- gọi vam_custom_form_event_register_qr(). Mã đang chạy không bị ảnh hưởng khi áp trước.
--
-- 1. custom_forms.event_link_type nhận thêm 'registration_qr' (hai loại cũ giữ nguyên).
-- 2. custom_forms.fields: trần 60 → 300 trường (lý do con số: CUSTOM_FORM_LIMITS.fields).
-- 3. vam_custom_form_event_register_qr(): đăng ký rồi Confirm trong MỘT giao dịch, gọi lại đúng hai hàm
--    đang dùng nên luật chỗ ngồi, danh sách chờ, black list… không có bản thứ hai.
--
-- Không sửa dòng dữ liệu nào. Chạy lại lần hai không sao.
-- Khôi phục: đóng / đổi loại các form 'registration_qr' và form trên 60 trường, đặt lại hai CHECK cũ, drop hàm.
-- =============================================================================

do $prereq$
begin
  if to_regprocedure('public.vam_custom_form_event_confirm(uuid, uuid, text)') is null
     or to_regprocedure('public.vam_custom_form_event_register(uuid, uuid, integer, jsonb)') is null then
    raise exception 'PREREQ_MISSING: cần migration 20261203130000 (form Confirm) chạy trước';
  end if;
end
$prereq$;

-- Nới theo lối cộng thêm: đọc định nghĩa đang có rồi nối, không chép lại danh sách giá trị.
do $link_type$
declare
  v_def text;
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.custom_forms'::regclass and conname = 'custom_forms_event_link_type_check';
  if v_def is null then
    raise exception 'PREREQ_MISSING: không thấy custom_forms_event_link_type_check';
  end if;
  if position('registration_qr' in v_def) = 0 then
    alter table public.custom_forms drop constraint custom_forms_event_link_type_check;
    execute 'alter table public.custom_forms add constraint custom_forms_event_link_type_check check (('
      || regexp_replace(v_def, '^CHECK ', '') || ') or event_link_type = ''registration_qr'')';
  end if;
end
$link_type$;

alter table public.custom_forms drop constraint if exists custom_forms_fields_check;
alter table public.custom_forms add constraint custom_forms_fields_check
  check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 300);

-- ---------------------------------------------------------------------------
-- Đăng ký + Confirm một bước:
--   - đăng ký mới được nhận ngay (registered) → Confirm luôn, trả {status: inserted, confirmed: true, ...};
--   - đăng ký mới phải chờ duyệt / vào danh sách chờ → trả {status: inserted, confirmed: false, ...};
--   - Confirm không được (đủ sức chứa tính theo Confirm) → bỏ cả đăng ký vừa ghi, trả trạng thái của Confirm:
--     người điền thấy "đã đủ" thì không được nằm lại trong danh sách;
--   - email đã đăng ký từ trước → trả nguyên {status: existing}, KHÔNG Confirm: máy chủ phải so họ tên trước,
--     nếu không ai biết email của người khác cũng Confirm hộ được.
-- ---------------------------------------------------------------------------
create or replace function public.vam_custom_form_event_register_qr(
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
  v_reg jsonb;
  v_confirm jsonb;
begin
  begin
    v_reg := public.vam_custom_form_event_register(p_event_id, p_form_id, p_form_limit, p_payload);
    if v_reg ->> 'status' <> 'inserted' then
      return v_reg;
    end if;
    if v_reg ->> 'registration_status' <> 'registered' then
      return v_reg || jsonb_build_object('confirmed', false);
    end if;
    v_confirm := public.vam_custom_form_event_confirm(p_event_id, p_form_id, p_payload ->> 'email');
    if v_confirm ->> 'status' <> 'confirmed' then
      raise exception using errcode = 'VQR01', message = 'confirm_refused';
    end if;
    return v_reg || jsonb_build_object('confirmed', true);
  exception when sqlstate 'VQR01' then
    -- Khối này lùi cả lệnh ghi đăng ký ở trên; biến v_confirm vẫn giữ giá trị.
    return jsonb_build_object('status', v_confirm ->> 'status');
  end;
end
$fn$;

revoke all on function public.vam_custom_form_event_register_qr(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.vam_custom_form_event_register_qr(uuid, uuid, integer, jsonb) to service_role;

do $check$
declare
  v_link text;
  v_fields text;
begin
  select pg_get_constraintdef(oid) into v_link from pg_constraint
   where conrelid = 'public.custom_forms'::regclass and conname = 'custom_forms_event_link_type_check';
  select pg_get_constraintdef(oid) into v_fields from pg_constraint
   where conrelid = 'public.custom_forms'::regclass and conname = 'custom_forms_fields_check';
  if v_link is null or position('registration_qr' in v_link) = 0 or position('confirm' in v_link) = 0 then
    raise exception 'SELF_CHECK: event_link_type chưa nhận đủ ba loại';
  end if;
  if v_fields is null or position('300' in v_fields) = 0 then
    raise exception 'SELF_CHECK: trần số trường chưa lên 300';
  end if;
  if has_function_privilege('anon', 'public.vam_custom_form_event_register_qr(uuid, uuid, integer, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.vam_custom_form_event_register_qr(uuid, uuid, integer, jsonb)', 'execute') then
    raise exception 'SELF_CHECK: anon/authenticated gọi được hàm đăng ký nhận QR';
  end if;
  raise notice 'Form Đăng ký nhận QR: sẵn sàng';
end
$check$;

notify pgrst, 'reload schema';
