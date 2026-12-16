-- VAM00058 đợt 1 · "Xem như Mentor" (chỉ đọc, chỉ Admin).
-- Chỉ CỘNG THÊM hai loại thao tác vào admin_audit_log_action_type_check:
--   mentor_preview_start · mentor_preview_stop
-- Chưa áp: bật chế độ bị từ chối (nhật ký vào chế độ là bắt buộc), mọi thứ khác chạy như cũ.
do $audit$
declare
  v_value text;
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
  foreach v_value in array array['mentor_preview_start', 'mentor_preview_stop'] loop
    select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
     where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_type_check';
    if v_def is null or position(quote_literal(v_value) in v_def) > 0 then
      continue;
    end if;
    select array_agg(m[1] order by m[1]) into v_before_values
      from regexp_matches(v_def, '''([^'']*)''::text', 'g') as m;
    v_quotes := length(v_def) - length(replace(v_def, '''', ''));
    if v_before_values is null or v_quotes <> cardinality(v_before_values) * 2 then
      raise exception 'SCHEMA_CONTRACT_VIOLATION: đọc được % giá trị nhưng đếm được % dấu nháy',
        coalesce(cardinality(v_before_values), 0), v_quotes;
    end if;
    v_rebuilt := regexp_replace(v_def, '(\]\)+)$', ', ' || quote_literal(v_value) || '::text\1');
    if v_rebuilt = v_def then
      raise exception 'Không nối thêm được loại thao tác vào: %', v_def;
    end if;
    execute 'alter table public.admin_audit_log drop constraint admin_audit_log_action_type_check';
    execute 'alter table public.admin_audit_log add constraint admin_audit_log_action_type_check ' || replace(v_rebuilt, 'CHECK ', 'check ');
    select pg_get_constraintdef(c.oid) into v_after from pg_constraint c
     where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_type_check';
    select array_agg(m[1] order by m[1]) into v_after_values
      from regexp_matches(v_after, '''([^'']*)''::text', 'g') as m;
    if coalesce(cardinality(v_after_values), 0) <> cardinality(v_before_values) + 1
       or not (v_after_values @> v_before_values)
       or not (v_value = any (v_after_values)) then
      raise exception 'SCHEMA_CONTRACT_VIOLATION: trước % giá trị + 1 → sau % giá trị',
        cardinality(v_before_values), coalesce(cardinality(v_after_values), 0);
    end if;
  end loop;
end
$audit$;
