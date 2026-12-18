-- 15. Giao việc phân cấp: người phụ trách chính (đôn đốc, báo cáo kết quả) và các thành viên thực hiện
alter table public.task_assignees add column if not exists is_lead boolean not null default false;

-- Người giao (hoặc quản trị) chọn người phụ trách chính trong số người được giao
create or replace function public.task_set_leads(p_task uuid, p_users uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from tasks where id = p_task and (created_by = auth.uid() or public.is_admin())) then
    raise exception 'Chỉ người giao việc mới chọn được người phụ trách chính';
  end if;
  update task_assignees set is_lead = (user_id = any(coalesce(p_users, '{}')))
   where task_id = p_task and is_lead is distinct from (user_id = any(coalesce(p_users, '{}')));
end $$;
revoke all on function public.task_set_leads(uuid, uuid[]) from public;
grant execute on function public.task_set_leads(uuid, uuid[]) to authenticated;
