-- VAM00061 giai đoạn 3: lưu cửa sổ nhóm trong MỘT giao dịch. Chạy SAU 20261224090000 (cross_nhan_dang_ky).
--
-- CHỈ THÊM 1 HÀM, không đổi bảng hay hàm đang có. Cửa sổ tạo / sửa nhóm đổi cùng lúc thành viên, lĩnh vực, Mentor rồi
-- mới Lưu hoặc Chốt. Gọi lần lượt từng hàm của giai đoạn 1 thì hỏng giữa chừng (Mentor vừa đủ chỗ, đăng ký vừa vào nhóm
-- khác) sẽ để lại nhóm lưu dở và chiếm một mã. Gộp lại: một bước lỗi là không có gì được ghi.
--
-- Mọi luật, khoá, quyền và lịch sử vẫn nằm trong các hàm cũ; hàm này chỉ gọi chúng theo thứ tự.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if to_regprocedure('public.vam_cross_create_group(uuid, uuid, text, uuid[], text)') is null
     or to_regprocedure('public.vam_cross_change_members(uuid, uuid, uuid[], uuid[], text, text)') is null
     or to_regprocedure('public.vam_cross_set_field(uuid, uuid, text)') is null
     or to_regprocedure('public.vam_cross_assign_mentor(uuid, uuid, uuid, boolean)') is null
     or to_regprocedure('public.vam_cross_finalize_group(uuid, uuid, boolean, text)') is null then
    raise exception 'PREREQ_MISSING: cần migration 20261222090000 (cross_mentoring)';
  end if;
end
$preflight$;

-- p_group rỗng = tạo nhóm mới. p_set_field / p_set_mentor: chỉ đổi mục người dùng đã sửa, để không ghi đè thay đổi của
-- người khác bằng giá trị cũ đang nằm trên màn hình (rỗng là giá trị hợp lệ ở nhóm nháp nên phải có cờ riêng).
create or replace function public.vam_cross_save_group(
  p_actor uuid,
  p_season uuid,
  p_group uuid default null,
  p_add uuid[] default '{}',
  p_remove uuid[] default '{}',
  p_remove_reason text default null,
  p_over_limit_reason text default null,
  p_set_field boolean default false,
  p_field text default null,
  p_set_mentor boolean default false,
  p_mentor uuid default null,
  p_confirm_over_quota boolean default false,
  p_finalize boolean default false
) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_group uuid := p_group;
  v_open public.cross_groups%rowtype;
begin
  if v_group is null then
    v_group := (public.vam_cross_create_group(
      p_actor, p_season, case when p_set_field then p_field end, p_add, p_over_limit_reason) ->> 'id')::uuid;
  else
    v_open := public.vam_cross_open_group(p_actor, v_group);
    if v_open.season_id <> p_season then
      raise exception 'CROSS_GROUP_NOT_FOUND: Nhóm không thuộc mùa đang chọn. Vui lòng tải lại trang.';
    end if;
    if p_set_field then
      perform public.vam_cross_set_field(p_actor, v_group, p_field);
    end if;
    if cardinality(coalesce(p_add, '{}'::uuid[])) > 0 or cardinality(coalesce(p_remove, '{}'::uuid[])) > 0
       or btrim(coalesce(p_over_limit_reason, '')) <> '' then
      perform public.vam_cross_change_members(p_actor, v_group, p_add, p_remove, p_remove_reason, p_over_limit_reason);
    end if;
  end if;
  if p_set_mentor then
    perform public.vam_cross_assign_mentor(p_actor, v_group, p_mentor, p_confirm_over_quota);
  end if;
  if p_finalize then
    -- Lý do vượt 4 đã ghi ở bước trên; đưa lại lần nữa là ghi lịch sử hai lần.
    perform public.vam_cross_finalize_group(p_actor, v_group, p_confirm_over_quota, null);
  end if;
  return public.vam_cross_group_json(v_group);
end
$$;

do $check$
declare
  v_fn regprocedure := 'public.vam_cross_save_group(uuid, uuid, uuid, uuid[], uuid[], text, text, boolean, text, boolean, uuid, boolean, boolean)';
begin
  execute format('revoke all on function %s from public, anon, authenticated', v_fn);
  execute format('grant execute on function %s to service_role', v_fn);
  if has_function_privilege('anon', v_fn, 'execute') or has_function_privilege('authenticated', v_fn, 'execute') then
    raise exception 'SELF_CHECK: anon/authenticated còn gọi được %', v_fn;
  end if;
  if not has_function_privilege('service_role', v_fn, 'execute') then
    raise exception 'SELF_CHECK: máy chủ chưa gọi được %', v_fn;
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';
