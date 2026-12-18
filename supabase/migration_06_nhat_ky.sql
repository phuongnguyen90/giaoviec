-- =====================================================================
-- MIGRATION 06 — NHẬT KÝ SỬA / XOÁ DỮ LIỆU
--   • Mọi thao tác SỬA và XOÁ trên các bảng nghiệp vụ được ghi tự động bằng trigger,
--     kể cả khi thao tác qua hàm hay trực tiếp trên CSDL.
--   • Sửa: lưu từng trường thay đổi (giá trị cũ → mới). Xoá: lưu toàn bộ bản ghi đã xoá.
--   • Nhật ký chỉ được thêm, không ai sửa hay xoá được (kể cả quản trị viên qua ứng dụng).
--   • Người xem: Quản trị viên và Lãnh đạo khoa.
-- =====================================================================

create table if not exists public.audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  action      text not null check (action in ('update','delete')),
  table_name  text not null,
  row_id      text not null default '',
  label       text not null default '',        -- tên/tiêu đề bản ghi để dễ nhận biết
  actor       uuid,                            -- người thao tác (null: thao tác hệ thống)
  actor_name  text not null default '',
  changes     jsonb not null default '{}'::jsonb, -- sửa: {cột: [cũ, mới]}
  old_row     jsonb                            -- xoá: bản ghi đầy đủ trước khi xoá
);
create index if not exists audit_log_at_idx on public.audit_log(at desc);
create index if not exists audit_log_table_idx on public.audit_log(table_name, row_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (public.is_admin() or exists (select 1 from profiles where id = auth.uid() and active and is_dean));

-- Không cho sửa / xoá nhật ký
create or replace function public.audit_immutable() returns trigger
language plpgsql as $$ begin raise exception 'Nhật ký thay đổi không thể sửa hoặc xoá'; end $$;
drop trigger if exists audit_immutable_trg on public.audit_log;
create trigger audit_immutable_trg before update or delete on public.audit_log
  for each row execute function public.audit_immutable();

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb;
  ch jsonb := '{}'::jsonb;
  k text;
  v_label text;
  v_name text := '';
  ignore text[] := array['updated_at','created_at','last_seen_at'];
begin
  v_label := left(coalesce(o->>'title', o->>'summary', o->>'full_name', o->>'name', o->>'course', o->>'code', o->>'number', o->>'email', ''), 200);
  if auth.uid() is not null then
    select coalesce(nullif(full_name, ''), email) into v_name from profiles where id = auth.uid();
  end if;
  if tg_op = 'UPDATE' then
    n := to_jsonb(new);
    for k in select jsonb_object_keys(n) loop
      if k = any(ignore) then continue; end if;
      if (o->k) is distinct from (n->k) then
        ch := ch || jsonb_build_object(k, jsonb_build_array(o->k, n->k));
      end if;
    end loop;
    if ch = '{}'::jsonb then return new; end if;
    -- tiêu đề theo giá trị mới nếu tiêu đề bị đổi
    v_label := left(coalesce(n->>'title', n->>'summary', n->>'full_name', n->>'name', n->>'course', n->>'code', n->>'number', n->>'email', v_label), 200);
    insert into audit_log (action, table_name, row_id, label, actor, actor_name, changes)
    values ('update', tg_table_name, coalesce(n->>'id', o->>'id', ''), v_label, auth.uid(), coalesce(v_name, ''), ch);
    return new;
  else
    insert into audit_log (action, table_name, row_id, label, actor, actor_name, old_row)
    values ('delete', tg_table_name, coalesce(o->>'id', ''), v_label, auth.uid(), coalesce(v_name, ''), o);
    return old;
  end if;
end $$;

-- Bảng task_assignees không có cột id: dùng task_id:user_id làm mã bản ghi, tiêu đề là tên việc + người
create or replace function public.audit_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb := to_jsonb(old); n jsonb; ch jsonb := '{}'::jsonb; k text; v_name text := ''; v_label text;
begin
  -- xoá dây chuyền khi xoá cả công việc: bản ghi xoá công việc đã đủ, không ghi lặp từng người
  if tg_op = 'DELETE' and not exists (select 1 from tasks where id = old.task_id) then return old; end if;
  select left(t.title, 150) || ' — ' || coalesce(p.full_name, '') into v_label
    from tasks t, profiles p where t.id = old.task_id and p.id = old.user_id;
  if auth.uid() is not null then select coalesce(nullif(full_name, ''), email) into v_name from profiles where id = auth.uid(); end if;
  if tg_op = 'UPDATE' then
    n := to_jsonb(new);
    for k in select jsonb_object_keys(n) loop
      if k in ('report_sent_at') then continue; end if;
      if (o->k) is distinct from (n->k) then ch := ch || jsonb_build_object(k, jsonb_build_array(o->k, n->k)); end if;
    end loop;
    if ch = '{}'::jsonb then return new; end if;
    insert into audit_log (action, table_name, row_id, label, actor, actor_name, changes)
    values ('update', tg_table_name, old.task_id || ':' || old.user_id, coalesce(v_label, ''), auth.uid(), coalesce(v_name, ''), ch);
    return new;
  else
    -- khi xoá cả công việc thì đã có bản ghi xoá của công việc; vẫn lưu để biết danh sách người bị gỡ
    insert into audit_log (action, table_name, row_id, label, actor, actor_name, old_row)
    values ('delete', tg_table_name, old.task_id || ':' || old.user_id, coalesce(v_label, ''), auth.uid(), coalesce(v_name, ''), o);
    return old;
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['tasks','evidences','documents','minutes','leave_requests','extension_requests','profiles',
                           'conferences','papers','paper_files','reviews'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_audit_trg on public.%I', t);
      execute format('create trigger zz_audit_trg after update or delete on public.%I for each row execute function public.audit_row()', t);
    end if;
  end loop;
end $$;
drop trigger if exists zz_audit_trg on public.task_assignees;
create trigger zz_audit_trg after update or delete on public.task_assignees
  for each row execute function public.audit_assignee();

