-- =====================================================================
-- BỔ SUNG: VĂN BẢN TRIỂN KHAI, LƯU TRỮ THEO NĂM, BÁO CÁO EMAIL
-- Chạy sau migration_02. Có thể chạy lại an toàn.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. VĂN BẢN
--    Tệp lưu theo mã băm SHA-256 (cùng một tệp chỉ lưu một lần),
--    hoặc chỉ lưu đường liên kết (Google Drive, email...) để không tốn dung lượng.
--    Nội dung trích xuất chỉ giữ đoạn đầu để tìm kiếm, tránh phình CSDL.
-- ---------------------------------------------------------------------
create table if not exists public.documents (
  id            uuid primary key default gen_random_uuid(),
  doc_type      text not null default '',              -- Công văn, Quyết định, Kế hoạch...
  number        text not null default '',              -- số hiệu
  issued_date   date,
  issuer        text not null default '',              -- cơ quan ban hành
  summary       text not null check (length(btrim(summary)) > 0),  -- trích yếu
  excerpt       text not null default '' check (length(excerpt) <= 3000),
  file_path     text,                                  -- docs/<năm>/<sha256>.<ext>
  file_hash     text,
  file_name     text not null default '',
  file_size     bigint not null default 0,
  external_url  text not null default '',
  audience      text[] not null default '{all}',       -- nhóm nhận (để hiển thị)
  recipients    uuid[] not null default '{}',          -- danh sách người nhận đã phân giải
  require_ack   boolean not null default false,
  due_date      date,
  archived_at   timestamptz,                           -- tệp đã chuyển ra lưu trữ ngoài
  created_by    uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at    timestamptz not null default now()
);
create index if not exists documents_issued_idx on public.documents(issued_date desc, created_at desc);
create index if not exists documents_hash_idx on public.documents(file_hash);
create index if not exists documents_recipients_idx on public.documents using gin(recipients);

create table if not exists public.document_reads (
  document_id     uuid not null references public.documents(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  read_at         timestamptz not null default now(),
  acknowledged_at timestamptz,
  primary key (document_id, user_id)
);

alter table public.documents enable row level security;
alter table public.document_reads enable row level security;
revoke all on public.documents, public.document_reads from anon;
grant select, insert, update, delete on public.documents to authenticated;
grant select on public.document_reads to authenticated;
revoke insert, update, delete on public.document_reads from authenticated;

drop policy if exists doc_select on public.documents;
create policy doc_select on public.documents for select to authenticated
  using (public.is_manager() or auth.uid() = any(recipients) or created_by = auth.uid());
drop policy if exists doc_insert on public.documents;
create policy doc_insert on public.documents for insert to authenticated
  with check (public.is_manager() and created_by = auth.uid());
drop policy if exists doc_update on public.documents;
create policy doc_update on public.documents for update to authenticated
  using (created_by = auth.uid() or public.is_admin()) with check (true);
drop policy if exists doc_delete on public.documents;
create policy doc_delete on public.documents for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

drop policy if exists docread_select on public.document_reads;
create policy docread_select on public.document_reads for select to authenticated
  using (user_id = auth.uid() or public.is_manager()
         or exists (select 1 from documents d where d.id = document_id and d.created_by = auth.uid()));

create or replace function public.doc_mark_read(p_doc uuid, p_ack boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from documents where id = p_doc and (auth.uid() = any(recipients) or public.is_manager())) then
    return;
  end if;
  insert into document_reads (document_id, user_id, acknowledged_at)
  values (p_doc, auth.uid(), case when p_ack then now() end)
  on conflict (document_id, user_id) do update
    set acknowledged_at = coalesce(document_reads.acknowledged_at, excluded.acknowledged_at);
end $$;

-- Số văn bản chưa đọc của tôi
create or replace function public.doc_unread_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from documents d
  where auth.uid() = any(d.recipients)
    and not exists (select 1 from document_reads r where r.document_id = d.id and r.user_id = auth.uid())
$$;

grant execute on function public.doc_mark_read(uuid, boolean) to authenticated;
grant execute on function public.doc_unread_count() to authenticated;

-- Kho tệp văn bản: đọc được khi có văn bản (mình được xem) trỏ tới tệp
insert into storage.buckets (id, name, public, file_size_limit)
values ('docs', 'docs', false, 26214400)
on conflict (id) do nothing;

drop policy if exists docs_insert on storage.objects;
create policy docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'docs' and public.is_manager());
drop policy if exists docs_select on storage.objects;
create policy docs_select on storage.objects for select to authenticated
  using (bucket_id = 'docs' and (public.is_manager()
    or exists (select 1 from public.documents d where d.file_path = storage.objects.name and auth.uid() = any(d.recipients))));
drop policy if exists docs_delete on storage.objects;
create policy docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'docs' and public.is_admin());

-- Văn bản gắn với việc được giao
alter table public.tasks add column if not exists document_id uuid references public.documents(id) on delete set null;

-- ---------------------------------------------------------------------
-- 2. THỐNG KÊ DUNG LƯỢNG và LƯU TRỮ THEO NĂM (Quản trị)
-- ---------------------------------------------------------------------
alter table public.evidences add column if not exists archived_at timestamptz;

create or replace function public.storage_usage() returns table(kind text, year int, files bigint, bytes bigint)
language sql stable security definer set search_path = public as $$
  select 'docs', extract(year from coalesce(issued_date, created_at::date))::int, count(*), coalesce(sum(file_size), 0)
    from documents where file_path is not null and public.is_admin() group by 2
  union all
  select 'evidence', extract(year from uploaded_at)::int, count(*), coalesce(sum(size), 0)
    from evidences where archived_at is null and public.is_admin() group by 2
  order by 1, 2
$$;
grant execute on function public.storage_usage() to authenticated;

-- Sau khi quản trị đã tải bản lưu trữ (zip), đánh dấu văn bản đã chuyển ra ngoài
create or replace function public.doc_mark_archived(p_ids uuid[], p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  update documents set archived_at = now(), file_path = null,
    external_url = case when external_url = '' then coalesce(p_note, '') else external_url end
  where id = any(p_ids);
end $$;
grant execute on function public.doc_mark_archived(uuid[], text) to authenticated;

-- Minh chứng: đánh dấu đã chuyển lưu trữ
create or replace function public.evidence_mark_archived(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  -- Không xóa dòng minh chứng nên trạng thái hoàn thành được giữ nguyên
  update evidences set archived_at = now() where id = any(p_ids);
end $$;
grant execute on function public.evidence_mark_archived(uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 3. BÁO CÁO EMAIL KHI HOÀN THÀNH
--    report_mode: all = khi tất cả hoàn thành, each = mỗi người hoàn thành, none = không gửi
-- ---------------------------------------------------------------------
alter table public.tasks add column if not exists report_mode text not null default 'all';
alter table public.tasks drop constraint if exists tasks_report_mode_check;
alter table public.tasks add constraint tasks_report_mode_check check (report_mode in ('all','each','none'));
alter table public.tasks add column if not exists report_sent_at timestamptz;
alter table public.task_assignees add column if not exists report_sent_at timestamptz;

-- Giành quyền gửi báo cáo (chỉ một lần): trả về 'all' / 'each' / null
create or replace function public.claim_report(p_task uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t tasks; n int;
begin
  select * into t from tasks where id = p_task;
  if t.id is null or not exists (select 1 from task_assignees where task_id = p_task and user_id = auth.uid() and done_at is not null) then
    return null;
  end if;
  if t.report_mode = 'each' then
    update task_assignees set report_sent_at = now()
     where task_id = p_task and user_id = auth.uid() and report_sent_at is null;
    get diagnostics n = row_count;
    return case when n > 0 then 'each' end;
  elsif t.report_mode = 'all' then
    if exists (select 1 from task_assignees where task_id = p_task and done_at is null) then return null; end if;
    update tasks set report_sent_at = now() where id = p_task and report_sent_at is null;
    get diagnostics n = row_count;
    return case when n > 0 then 'all' end;
  end if;
  return null;
end $$;

-- Gửi lỗi thì trả lại quyền để lần sau gửi lại
create or replace function public.release_report(p_task uuid, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_mode = 'each' then
    update task_assignees set report_sent_at = null where task_id = p_task and user_id = auth.uid();
  elsif p_mode = 'all' and exists (select 1 from task_assignees where task_id = p_task and user_id = auth.uid()) then
    update tasks set report_sent_at = null where id = p_task;
  end if;
end $$;

grant execute on function public.claim_report(uuid) to authenticated;
grant execute on function public.release_report(uuid, text) to authenticated;

-- Bỏ tick thì cho phép báo cáo lại khi hoàn thành lần nữa
create or replace function public.assignee_report_reset() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.done_at is null and old.done_at is not null then
    new.report_sent_at := null;
    update tasks set report_sent_at = null where id = new.task_id;
  end if;
  return new;
end $$;
drop trigger if exists assignee_report_reset_trg on public.task_assignees;
create trigger assignee_report_reset_trg before update on public.task_assignees
  for each row execute function public.assignee_report_reset();

-- create_task / update_task nhận thêm chế độ báo cáo và văn bản gắn kèm
create or replace function public.task_set_extra(p_id uuid, p_report_mode text, p_document uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update tasks set report_mode = coalesce(p_report_mode, report_mode), document_id = p_document where id = p_id;
end $$;
grant execute on function public.task_set_extra(uuid, text, uuid) to authenticated;

-- Danh sách văn bản chưa đọc của tôi (phục vụ bộ lọc "Chưa đọc")
create or replace function public.doc_unread_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select d.id from documents d
  where auth.uid() = any(d.recipients)
    and not exists (select 1 from document_reads r where r.document_id = d.id and r.user_id = auth.uid())
  order by d.created_at desc limit 1000
$$;
grant execute on function public.doc_unread_ids() to authenticated;

-- ---------------------------------------------------------------------
-- 4. CUỘC HỌP -> BIÊN BẢN
--    Chủ trì (Lãnh đạo khoa, Trưởng BM, Chủ tịch Công đoàn, Bí thư LCĐ) tạo cuộc họp,
--    chỉ định thư ký (bất kỳ). Thư ký soạn biên bản; chủ trì chốt biên bản.
--    status: scheduled (đã lên lịch) -> draft (đang soạn) -> final (đã chốt)
-- ---------------------------------------------------------------------
alter table public.minutes add column if not exists chair_id uuid references public.profiles(id);
alter table public.minutes add column if not exists secretary_id uuid references public.profiles(id);
alter table public.minutes add column if not exists status text not null default 'scheduled';
alter table public.minutes drop constraint if exists minutes_status_check;
alter table public.minutes add constraint minutes_status_check check (status in ('scheduled','draft','final'));
update public.minutes set chair_id = coalesce(chair_id, created_by), status = case when content <> '' then 'final' else status end
 where chair_id is null;

create or replace function public.can_chair() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_dean or is_head or is_union_chair or is_youth_secretary or is_admin)
                   from profiles where id = auth.uid()), false)
$$;
grant execute on function public.can_chair() to authenticated;

drop policy if exists minutes_insert on public.minutes;
create policy minutes_insert on public.minutes for insert to authenticated
  with check (public.can_chair() and created_by = auth.uid() and chair_id = auth.uid());
drop policy if exists minutes_update on public.minutes;
create policy minutes_update on public.minutes for update to authenticated
  using (chair_id = auth.uid() or secretary_id = auth.uid() or public.is_admin()) with check (true);
drop policy if exists minutes_delete on public.minutes;
create policy minutes_delete on public.minutes for delete to authenticated
  using (chair_id = auth.uid() or public.is_admin());

-- Thư ký chỉ sửa phần nội dung biên bản, không đổi chủ trì / thư ký / thông tin cuộc họp, không tự chốt
create or replace function public.minutes_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  if not (old.chair_id = auth.uid() or public.is_admin()) then
    new.chair_id := old.chair_id; new.secretary_id := old.secretary_id;
    new.scope := old.scope; new.title := old.title; new.meeting_type := old.meeting_type;
    new.meeting_at := old.meeting_at; new.location := old.location; new.chair := old.chair; new.secretary := old.secretary;
    if old.status = 'final' then raise exception 'Biên bản đã được chủ trì chốt, không thể sửa'; end if;
    if new.status = 'final' then new.status := 'draft'; end if;
  end if;
  return new;
end $$;
