-- =====================================================================
-- MIGRATION 07 — DUYỆT KẾT QUẢ CÔNG VIỆC
--   • Việc quan trọng (có minh chứng) có thể bật "Cần duyệt kết quả".
--   • Người thực hiện nộp minh chứng ⇒ trạng thái "Chờ duyệt".
--   • Người giao: Đạt ⇒ hoàn thành; Trả lại (ghi lý do) ⇒ người thực hiện làm lại, nộp lại.
--   • Kết quả đã duyệt thì người thực hiện không tự bỏ hoàn thành hay xoá minh chứng được nữa.
-- =====================================================================

alter table public.tasks add column if not exists requires_approval boolean not null default false;
alter table public.task_assignees add column if not exists review_status text check (review_status in ('pending','approved','returned'));
alter table public.task_assignees add column if not exists reviewed_at timestamptz;
alter table public.task_assignees add column if not exists reviewed_by uuid references public.profiles(id);
alter table public.task_assignees add column if not exists review_note text not null default '';
alter table public.task_assignees add column if not exists return_count int not null default 0;

-- Trạng thái duyệt đi theo thao tác hoàn thành của người thực hiện
create or replace function public.ta_review_state() returns trigger
language plpgsql security definer set search_path = public as $$
declare need boolean; by_reviewer boolean := coalesce(current_setting('app.review', true), '') = '1';
begin
  select requires_approval into need from tasks where id = new.task_id;
  if not coalesce(need, false) or by_reviewer then return new; end if;
  -- các cột duyệt chỉ đổi được qua hàm duyệt
  new.review_status := old.review_status; new.reviewed_at := old.reviewed_at; new.reviewed_by := old.reviewed_by;
  new.review_note := old.review_note; new.return_count := old.return_count;
  if old.review_status = 'approved' and new.done_at is distinct from old.done_at then
    raise exception 'Kết quả đã được người giao duyệt, không thể thay đổi';
  end if;
  if old.done_at is null and new.done_at is not null then
    new.review_status := 'pending';            -- nộp (lại) kết quả ⇒ chờ duyệt
  elsif old.done_at is not null and new.done_at is null and old.review_status = 'pending' then
    new.review_status := null;                 -- tự rút lại trước khi được duyệt
  end if;
  return new;
end $$;
drop trigger if exists ta_review_state_trg on public.task_assignees;
create trigger ta_review_state_trg before update on public.task_assignees
  for each row execute function public.ta_review_state();

-- Không xoá minh chứng khi kết quả đã được duyệt
create or replace function public.evidence_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from task_assignees a join tasks t on t.id = a.task_id
             where a.task_id = old.task_id and a.user_id = old.user_id and t.requires_approval and a.review_status = 'approved')
     and coalesce(current_setting('app.review', true), '') <> '1'
     and exists (select 1 from tasks where id = old.task_id) then
    raise exception 'Minh chứng thuộc kết quả đã được duyệt, không thể xoá';
  end if;
  return old;
end $$;
drop trigger if exists evidence_lock_trg on public.evidences;
create trigger evidence_lock_trg before delete on public.evidences
  for each row execute function public.evidence_lock();

-- Bật/tắt yêu cầu duyệt (người giao)
create or replace function public.task_set_approval(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_task_creator(p_id) or public.is_admin()) then raise exception 'Chỉ người giao việc được thay đổi'; end if;
  perform set_config('app.review', '1', true);
  update tasks set requires_approval = p_on, requires_evidence = requires_evidence or p_on where id = p_id;
  if p_on then
    update task_assignees set review_status = 'pending' where task_id = p_id and done_at is not null and review_status is null;
  end if;
end $$;

-- Duyệt: Đạt / Trả lại
create or replace function public.review_result(p_task uuid, p_users uuid[], p_ok boolean, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (public.is_task_creator(p_task) or public.is_admin()) then raise exception 'Chỉ người giao việc được duyệt kết quả'; end if;
  if not p_ok and coalesce(trim(p_note), '') = '' then raise exception 'Cần ghi lý do trả lại để người thực hiện biết cần làm gì'; end if;
  perform set_config('app.review', '1', true);
  if p_ok then
    update task_assignees set review_status = 'approved', reviewed_at = now(), reviewed_by = auth.uid(), review_note = coalesce(p_note, '')
     where task_id = p_task and user_id = any(p_users) and done_at is not null and coalesce(review_status, 'pending') in ('pending','approved');
  else
    update task_assignees set review_status = 'returned', reviewed_at = now(), reviewed_by = auth.uid(), review_note = p_note,
           done_at = null, return_count = return_count + 1, report_sent_at = null
     where task_id = p_task and user_id = any(p_users) and done_at is not null and coalesce(review_status, 'pending') in ('pending','approved');
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.task_set_approval(uuid, boolean) from public, anon;
revoke all on function public.review_result(uuid, uuid[], boolean, text) from public, anon;
grant execute on function public.task_set_approval(uuid, boolean) to authenticated;
grant execute on function public.review_result(uuid, uuid[], boolean, text) to authenticated;
