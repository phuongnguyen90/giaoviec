-- =====================================================================
-- MIGRATION 12 — MỌI GIẢNG VIÊN XEM ĐƯỢC BẢNG VIỆC TOÀN KHOA (chỉ xem)
--   • Xem: tên việc, hạn, người thực hiện và trạng thái hoàn thành.
--   • Tệp minh chứng, ảnh đính kèm: vẫn chỉ người giao, người thực hiện và người quản lý.
--   • Tài khoản ngoài khoa không bị ảnh hưởng (me_active() = false).
-- =====================================================================
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated
  using (public.me_active() or created_by = auth.uid() or public.is_assigned(id));

drop policy if exists ta_select on public.task_assignees;
create policy ta_select on public.task_assignees for select to authenticated
  using (public.me_active() or user_id = auth.uid());
