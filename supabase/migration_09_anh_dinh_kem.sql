-- =====================================================================
-- MIGRATION 09 — ẢNH / TỆP ĐÍNH KÈM KHI GIAO VIỆC (ảnh chụp màn hình dán Ctrl+V)
--   Người giao đính kèm; người được giao và người quản lý xem được.
--   Kho "taskfiles" riêng tư, tối đa 10 MB/tệp, đường dẫn <năm>/<sha256>.<đuôi> (trùng ảnh ⇒ dùng chung).
-- =====================================================================
create table if not exists public.task_files (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  path        text not null,
  name        text not null default '',
  size        bigint not null default 0,
  mime        text not null default '',
  created_by  uuid not null default auth.uid() references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists task_files_task_idx on public.task_files(task_id);

alter table public.task_files enable row level security;
revoke all on public.task_files from anon, authenticated;
grant select, insert, delete on public.task_files to authenticated;

drop policy if exists tf_select on public.task_files;
create policy tf_select on public.task_files for select to authenticated
  using (public.is_task_creator(task_id) or public.is_assigned(task_id) or public.is_manager());
drop policy if exists tf_insert on public.task_files;
create policy tf_insert on public.task_files for insert to authenticated
  with check (created_by = auth.uid() and (public.is_task_creator(task_id) or public.is_admin()));
drop policy if exists tf_delete on public.task_files;
create policy tf_delete on public.task_files for delete to authenticated
  using (public.is_task_creator(task_id) or public.is_admin());

create or replace function public.task_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from task_files f where f.path = p_name
                 and (public.is_task_creator(f.task_id) or public.is_assigned(f.task_id) or public.is_manager()))
$$;

insert into storage.buckets (id, name, public, file_size_limit)
values ('taskfiles', 'taskfiles', false, 10485760)
on conflict (id) do nothing;

drop policy if exists taskfiles_insert on storage.objects;
create policy taskfiles_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'taskfiles' and public.is_manager());
drop policy if exists taskfiles_select on storage.objects;
create policy taskfiles_select on storage.objects for select to authenticated
  using (bucket_id = 'taskfiles' and (public.is_manager() or public.task_file_readable(name)));
drop policy if exists taskfiles_delete on storage.objects;
create policy taskfiles_delete on storage.objects for delete to authenticated
  using (bucket_id = 'taskfiles' and public.is_admin());

-- Nhật ký xoá cho ảnh đính kèm
drop trigger if exists zz_audit_trg on public.task_files;
create trigger zz_audit_trg after update or delete on public.task_files
  for each row execute function public.audit_row();
