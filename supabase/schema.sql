-- =====================================================================
-- HỆ THỐNG GIAO VIỆC KHOA CÔNG NGHỆ THÔNG TIN
-- Chạy toàn bộ file này một lần trong Supabase > SQL Editor.
-- File có thể chạy lại an toàn (idempotent) khi cần cập nhật.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. HỒ SƠ NGƯỜI DÙNG
--    Mọi người dùng đều là Giảng viên; các chức danh là cờ bổ sung.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  email               text not null,
  full_name           text not null default '',
  title               text not null default '',          -- ThS., TS., PGS.TS. ...
  department          text check (department in ('PPT','HTTT','KHMT')),
  is_dean             boolean not null default false,    -- Lãnh đạo khoa
  is_head             boolean not null default false,    -- Trưởng bộ môn (của department)
  is_youth_secretary  boolean not null default false,    -- Bí thư Liên chi đoàn
  is_union_chair      boolean not null default false,    -- Chủ tịch Công đoàn
  is_academic_affairs boolean not null default false,    -- Giáo vụ khoa
  is_office_assistant boolean not null default false,    -- Trợ lý văn phòng khoa
  in_youth_union      boolean not null default false,    -- Thành viên Liên chi đoàn
  in_trade_union      boolean not null default true,     -- Công đoàn viên
  is_admin            boolean not null default false,    -- Quản trị hệ thống
  active              boolean not null default false,    -- Đã được duyệt
  created_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. CÔNG VIỆC
-- ---------------------------------------------------------------------
create table if not exists public.tasks (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (length(btrim(title)) > 0),
  description        text not null default '',
  deadline           timestamptz not null,
  requires_evidence  boolean not null default false,
  assigned_as        text not null,
  created_by         uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists tasks_deadline_idx on public.tasks(deadline);
create index if not exists tasks_created_by_idx on public.tasks(created_by);

-- Người thực hiện (một việc có thể nhiều người)
create table if not exists public.task_assignees (
  task_id   uuid not null references public.tasks(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  done_at   timestamptz,
  note      text not null default '',
  primary key (task_id, user_id)
);
create index if not exists task_assignees_user_idx on public.task_assignees(user_id);

-- Minh chứng (mỗi người có thể nộp nhiều tệp)
create table if not exists public.evidences (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  path         text not null unique,      -- đường dẫn trong bucket "evidence"
  name         text not null,
  size         bigint not null default 0,
  uploaded_at  timestamptz not null default now(),
  foreign key (task_id, user_id) references public.task_assignees(task_id, user_id) on delete cascade
);
create index if not exists evidences_task_idx on public.evidences(task_id);

-- Bắt buộc đổi mật khẩu ở lần đăng nhập đầu (tài khoản do quản trị tạo sẵn)
alter table public.profiles add column if not exists must_change_password boolean not null default false;
alter table public.profiles add column if not exists is_academic_affairs boolean not null default false;
alter table public.profiles add column if not exists is_office_assistant boolean not null default false;
alter table public.tasks drop constraint if exists tasks_assigned_as_check;
alter table public.tasks add constraint tasks_assigned_as_check
  check (assigned_as in ('dean','head','youth','union','academic','office','admin'));

-- ---------------------------------------------------------------------
-- 3. HÀM KIỂM TRA QUYỀN (security definer để tránh đệ quy RLS)
-- ---------------------------------------------------------------------
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and is_admin from profiles where id = auth.uid()), false)
$$;

-- Người có quyền giao việc = người quản lý, được xem bảng việc toàn khoa
create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select active and (is_dean or is_head or is_youth_secretary or is_union_chair
                       or is_academic_affairs or is_office_assistant or is_admin)
    from profiles where id = auth.uid()), false)
$$;

create or replace function public.has_role(uid uuid, r text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select active and case r
      when 'dean'  then is_dean
      when 'head'  then is_head
      when 'youth' then is_youth_secretary
      when 'union' then is_union_chair
      when 'academic' then is_academic_affairs
      when 'office' then is_office_assistant
      when 'admin' then is_admin
      else false end
    from profiles where id = uid), false)
$$;

create or replace function public.is_assigned(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from task_assignees where task_id = t and user_id = auth.uid())
$$;

create or replace function public.is_task_creator(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tasks where id = t and created_by = auth.uid())
$$;

-- Chuyển chuỗi thành uuid an toàn (dùng cho chính sách storage)
create or replace function public.try_uuid(s text) returns uuid
language plpgsql immutable as $$
begin
  return s::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 4. TRIGGER
-- ---------------------------------------------------------------------

-- Tạo hồ sơ khi có tài khoản mới. Người đăng ký đầu tiên là quản trị.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  insert into profiles (id, email, full_name, title, is_admin, active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'title', ''),
    first_user,
    first_user
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Kiểm tra "giao với tư cách" khớp chức danh; khóa người tạo; cập nhật thời gian
create or replace function public.tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  if not public.has_role(new.created_by, new.assigned_as) then
    raise exception 'Bạn không có chức danh tương ứng để giao việc với tư cách này';
  end if;
  return new;
end $$;

drop trigger if exists tasks_guard_trg on public.tasks;
create trigger tasks_guard_trg
  before insert or update on public.tasks
  for each row execute function public.tasks_guard();

-- Đánh dấu hoàn thành: dùng giờ máy chủ; việc cần minh chứng thì phải có tệp
create or replace function public.assignee_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare need boolean;
begin
  if new.done_at is not null and old.done_at is null then
    select requires_evidence into need from tasks where id = new.task_id;
    if need and not exists (
      select 1 from evidences where task_id = new.task_id and user_id = new.user_id
    ) then
      raise exception 'Việc này yêu cầu tải minh chứng trước khi hoàn thành';
    end if;
    new.done_at := now();
  elsif new.done_at is not null and old.done_at is not null then
    new.done_at := old.done_at;   -- không cho sửa thời điểm hoàn thành
  end if;
  return new;
end $$;

drop trigger if exists assignee_guard_trg on public.task_assignees;
create trigger assignee_guard_trg
  before update on public.task_assignees
  for each row execute function public.assignee_guard();

-- Tải minh chứng lên => tự động tick hoàn thành
create or replace function public.evidence_autodone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update task_assignees set done_at = now()
     where task_id = new.task_id and user_id = new.user_id and done_at is null;
    return new;
  else
    -- Xóa hết minh chứng của việc bắt buộc minh chứng => bỏ tick
    if exists (select 1 from tasks where id = old.task_id and requires_evidence)
       and not exists (select 1 from evidences where task_id = old.task_id and user_id = old.user_id) then
      update task_assignees set done_at = null
       where task_id = old.task_id and user_id = old.user_id;
    end if;
    return old;
  end if;
end $$;

drop trigger if exists evidence_autodone_ins on public.evidences;
create trigger evidence_autodone_ins
  after insert on public.evidences
  for each row execute function public.evidence_autodone();

drop trigger if exists evidence_autodone_del on public.evidences;
create trigger evidence_autodone_del
  after delete on public.evidences
  for each row execute function public.evidence_autodone();

-- ---------------------------------------------------------------------
-- 5. QUYỀN TRUY CẬP CỘT
-- ---------------------------------------------------------------------
revoke all on public.profiles, public.tasks, public.task_assignees, public.evidences from anon;

grant select on public.profiles to authenticated;
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, title) on public.profiles to authenticated;

grant select, insert, update, delete on public.tasks to authenticated;

grant select, insert, delete on public.task_assignees to authenticated;
revoke update on public.task_assignees from authenticated;
grant update (done_at, note) on public.task_assignees to authenticated;

grant select, insert, delete on public.evidences to authenticated;
revoke update on public.evidences from authenticated;

-- ---------------------------------------------------------------------
-- 6. CHÍNH SÁCH RLS
-- ---------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.tasks          enable row level security;
alter table public.task_assignees enable row level security;
alter table public.evidences      enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.me_active());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- tasks
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated
  using (public.is_manager() or created_by = auth.uid() or public.is_assigned(id));

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.is_manager() and created_by = auth.uid());

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- task_assignees
drop policy if exists ta_select on public.task_assignees;
create policy ta_select on public.task_assignees for select to authenticated
  using (public.is_manager() or user_id = auth.uid()
         or public.is_assigned(task_id) or public.is_task_creator(task_id));

drop policy if exists ta_insert on public.task_assignees;
create policy ta_insert on public.task_assignees for insert to authenticated
  with check (public.is_task_creator(task_id) or public.is_admin());

drop policy if exists ta_delete on public.task_assignees;
create policy ta_delete on public.task_assignees for delete to authenticated
  using (public.is_task_creator(task_id) or public.is_admin());

drop policy if exists ta_update_self on public.task_assignees;
create policy ta_update_self on public.task_assignees for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- evidences
drop policy if exists ev_select on public.evidences;
create policy ev_select on public.evidences for select to authenticated
  using (public.is_manager() or user_id = auth.uid()
         or public.is_assigned(task_id) or public.is_task_creator(task_id));

drop policy if exists ev_insert on public.evidences;
create policy ev_insert on public.evidences for insert to authenticated
  with check (user_id = auth.uid() and public.is_assigned(task_id));

drop policy if exists ev_delete on public.evidences;
create policy ev_delete on public.evidences for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 7. HÀM NGHIỆP VỤ (RPC)
-- ---------------------------------------------------------------------

-- Giao việc mới cùng danh sách người thực hiện (một giao dịch)
create or replace function public.create_task(
  p_title text, p_description text, p_deadline timestamptz,
  p_requires_evidence boolean, p_assigned_as text, p_assignees uuid[]
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(array_length(p_assignees, 1), 0) = 0 then
    raise exception 'Cần chọn ít nhất một người thực hiện';
  end if;
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by)
  values (btrim(p_title), coalesce(p_description, ''), p_deadline,
          coalesce(p_requires_evidence, false), p_assigned_as, auth.uid())
  returning id into v_id;

  insert into task_assignees (task_id, user_id)
  select distinct v_id, u from unnest(p_assignees) as u
  where exists (select 1 from profiles where id = u and active);

  return v_id;
end $$;

-- Sửa việc; giữ nguyên trạng thái của người thực hiện cũ
create or replace function public.update_task(
  p_id uuid, p_title text, p_description text, p_deadline timestamptz,
  p_requires_evidence boolean, p_assigned_as text, p_assignees uuid[]
) returns void
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if coalesce(array_length(p_assignees, 1), 0) = 0 then
    raise exception 'Cần chọn ít nhất một người thực hiện';
  end if;
  update tasks set title = btrim(p_title), description = coalesce(p_description, ''),
         deadline = p_deadline, requires_evidence = coalesce(p_requires_evidence, false),
         assigned_as = p_assigned_as
   where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Không có quyền sửa việc này'; end if;

  delete from task_assignees where task_id = p_id and not (user_id = any(p_assignees));
  insert into task_assignees (task_id, user_id)
  select distinct p_id, u from unnest(p_assignees) as u
  where exists (select 1 from profiles where id = u and active)
  on conflict do nothing;
end $$;

-- Quản trị cập nhật hồ sơ, chức danh, kích hoạt tài khoản
drop function if exists public.admin_update_profile(uuid, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
create or replace function public.admin_update_profile(
  p_id uuid, p_full_name text, p_title text, p_department text,
  p_is_dean boolean, p_is_head boolean, p_is_youth_secretary boolean,
  p_is_union_chair boolean, p_is_academic_affairs boolean, p_is_office_assistant boolean,
  p_in_youth_union boolean, p_in_trade_union boolean,
  p_is_admin boolean, p_active boolean
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Chỉ quản trị viên được thực hiện thao tác này';
  end if;
  if p_id = auth.uid() and (not p_is_admin or not p_active) then
    raise exception 'Không thể tự gỡ quyền quản trị hoặc khóa tài khoản của chính mình';
  end if;
  update profiles set
    full_name = p_full_name, title = coalesce(p_title, ''),
    department = nullif(p_department, ''),
    is_dean = p_is_dean, is_head = p_is_head,
    is_youth_secretary = p_is_youth_secretary, is_union_chair = p_is_union_chair,
    is_academic_affairs = p_is_academic_affairs, is_office_assistant = p_is_office_assistant,
    in_youth_union = p_in_youth_union, in_trade_union = p_in_trade_union,
    is_admin = p_is_admin, active = p_active
  where id = p_id;
end $$;

-- Người dùng xác nhận đã đổi mật khẩu
create or replace function public.clear_must_change_password() returns void
language sql security definer set search_path = public as $$
  update profiles set must_change_password = false where id = auth.uid();
$$;

grant execute on function public.clear_must_change_password() to authenticated;
grant execute on function public.create_task(text, text, timestamptz, boolean, text, uuid[]) to authenticated;
grant execute on function public.update_task(uuid, text, text, timestamptz, boolean, text, uuid[]) to authenticated;
grant execute on function public.admin_update_profile(uuid, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 8. KHO LƯU TRỮ MINH CHỨNG
--    Đường dẫn tệp: <task_id>/<user_id>/<tên tệp>, tối đa 20 MB/tệp
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidence', 'evidence', false, 20971520)
on conflict (id) do nothing;

drop policy if exists evidence_insert on storage.objects;
create policy evidence_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_assigned(public.try_uuid((storage.foldername(name))[1]))
  );

drop policy if exists evidence_select on storage.objects;
create policy evidence_select on storage.objects for select to authenticated
  using (
    bucket_id = 'evidence' and (
      public.is_manager()
      or (storage.foldername(name))[2] = auth.uid()::text
      or public.is_assigned(public.try_uuid((storage.foldername(name))[1]))
      or public.is_task_creator(public.try_uuid((storage.foldername(name))[1]))
    )
  );

drop policy if exists evidence_delete on storage.objects;
create policy evidence_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'evidence' and (
      (storage.foldername(name))[2] = auth.uid()::text
      or public.is_task_creator(public.try_uuid((storage.foldername(name))[1]))
      or public.is_admin()
    )
  );

-- ---------------------------------------------------------------------
-- 9. KÍCH HOẠT TÀI KHOẢN TẠO SẴN
--    Tài khoản do quản trị tạo sẵn chưa có mật khẩu. Giảng viên xác minh bằng
--    email + số di động (bảng staff_roster, không ai đọc được qua API), rồi tự đặt mật khẩu.
-- ---------------------------------------------------------------------
create table if not exists public.staff_roster (
  email      text primary key,
  phone      text not null,
  activated  boolean not null default false
);
alter table public.staff_roster enable row level security;
revoke all on public.staff_roster from anon, authenticated;

create or replace function public.activate_account(p_email text, p_phone text, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_phone text; v_done boolean;
begin
  select phone, activated into v_phone, v_done from staff_roster where email = lower(btrim(p_email));
  if v_phone is null or regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') <> v_phone then
    raise exception 'Email hoặc số di động không khớp với danh sách giảng viên';
  end if;
  if v_done then
    raise exception 'Tài khoản đã được kích hoạt. Hãy đăng nhập, hoặc dùng Quên mật khẩu';
  end if;
  if length(coalesce(p_password, '')) < 8 or p_password ~ '^[0-9]+$' then
    raise exception 'Mật khẩu tối thiểu 8 ký tự và không được chỉ gồm chữ số';
  end if;
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then raise exception 'Chưa có tài khoản cho email này'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
   where id = v_id;
  update staff_roster set activated = true where email = lower(btrim(p_email));
  update profiles set must_change_password = false where id = v_id;
end $$;

revoke all on function public.activate_account(text, text, text) from public;
grant execute on function public.activate_account(text, text, text) to anon, authenticated;
