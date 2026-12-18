-- =====================================================================
-- MIGRATION 13 — GÓP Ý KHI DUYỆT KẾT QUẢ (nội dung dài + tệp đính kèm, có lịch sử)
--   • Mỗi lần duyệt (Đạt / Cần làm lại) lưu một bản góp ý: nội dung + danh sách tệp.
--   • Người thực hiện đọc được góp ý và tải tệp góp ý của chính mình; người giao, người quản lý xem tất cả.
--   • Tệp góp ý lưu trong kho "taskfiles".
-- =====================================================================
create table if not exists public.review_feedback (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  user_id     uuid not null references public.profiles(id),
  decision    text not null check (decision in ('approved','returned')),
  note        text not null default '',
  files       jsonb not null default '[]'::jsonb,   -- [{path, name, size, mime}]
  created_by  uuid not null default auth.uid() references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists review_feedback_task_idx on public.review_feedback(task_id, user_id);

alter table public.review_feedback enable row level security;
revoke all on public.review_feedback from anon, authenticated;
grant select on public.review_feedback to authenticated;
drop policy if exists rf_select on public.review_feedback;
create policy rf_select on public.review_feedback for select to authenticated
  using (user_id = auth.uid() or public.is_task_creator(task_id) or public.is_manager());

-- Duyệt kèm góp ý (thay cho review_result khi có nội dung dài / tệp)
create or replace function public.review_result_fb(p_task uuid, p_users uuid[], p_ok boolean, p_note text, p_files jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int; u uuid;
begin
  if coalesce(jsonb_array_length(p_files), 0) > 0 and not p_ok and coalesce(trim(p_note), '') = '' then
    p_note := 'Xem tệp góp ý đính kèm.';
  end if;
  n := public.review_result(p_task, p_users, p_ok, p_note);
  if n > 0 then
    foreach u in array p_users loop
      insert into review_feedback (task_id, user_id, decision, note, files)
      values (p_task, u, case when p_ok then 'approved' else 'returned' end, coalesce(p_note, ''), coalesce(p_files, '[]'::jsonb));
    end loop;
  end if;
  return n;
end $$;
revoke all on function public.review_result_fb(uuid, uuid[], boolean, text, jsonb) from public, anon;
grant execute on function public.review_result_fb(uuid, uuid[], boolean, text, jsonb) to authenticated;

-- Quyền đọc tệp trong kho taskfiles: thêm tệp góp ý
create or replace function public.task_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from task_files f where f.path = p_name
                 and (public.is_task_creator(f.task_id) or public.is_assigned(f.task_id) or public.is_manager()))
      or exists (select 1 from review_feedback r where r.files @> jsonb_build_array(jsonb_build_object('path', p_name))
                 and (r.user_id = auth.uid() or public.is_task_creator(r.task_id) or public.is_manager()))
$$;
