-- =====================================================================
-- BỔ SUNG: NGHỈ DẠY – DẠY BÙ và BIÊN BẢN HỌP
-- Chạy sau schema.sql. Có thể chạy lại an toàn.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. ĐĂNG KÝ NGHỈ DẠY – DẠY BÙ
--    Giảng viên đăng ký -> Trưởng bộ môn cùng bộ môn duyệt (đơn của Trưởng BM
--    do Lãnh đạo khoa duyệt) -> Giáo vụ khoa nắm thông tin, theo dõi dạy bù.
-- ---------------------------------------------------------------------
create table if not exists public.leave_requests (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  department        text,
  course            text not null,                 -- học phần
  class_name        text not null,                 -- lớp
  leave_date        date not null,
  periods           text not null default '',      -- tiết, ví dụ 1-3
  room              text not null default '',
  reason            text not null default '',
  makeup_date       date,
  makeup_periods    text not null default '',
  makeup_room       text not null default '',
  status            text not null default 'pending'
                    check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by       uuid references public.profiles(id),
  reviewed_at       timestamptz,
  review_note       text not null default '',
  makeup_status     text not null default 'unscheduled'
                    check (makeup_status in ('unscheduled','scheduled','done','not_required')),
  makeup_checked_by uuid references public.profiles(id),
  makeup_checked_at timestamptz,
  academic_note     text not null default '',
  academic_seen_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists leave_user_idx on public.leave_requests(user_id);
create index if not exists leave_date_idx on public.leave_requests(leave_date);

create or replace function public.is_academic() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_academic_affairs or is_admin) from profiles where id = auth.uid()), false)
$$;

-- Người duyệt: Trưởng BM cùng bộ môn (không tự duyệt), Lãnh đạo khoa, Quản trị
create or replace function public.can_review_leave(p_user uuid, p_dept text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select me.active and p_user <> me.id and (
      me.is_dean or me.is_admin
      or (me.is_head and me.department = p_dept
          and not coalesce((select is_head from profiles where id = p_user), false))
    )
    from profiles me where me.id = auth.uid()), false)
$$;

alter table public.leave_requests enable row level security;
revoke all on public.leave_requests from anon;
grant select on public.leave_requests to authenticated;
revoke insert, update, delete on public.leave_requests from authenticated;

drop policy if exists leave_select on public.leave_requests;
create policy leave_select on public.leave_requests for select to authenticated
  using (user_id = auth.uid() or public.is_academic() or public.can_review_leave(user_id, department)
         or exists (select 1 from profiles me where me.id = auth.uid() and me.active and me.is_head and me.department = leave_requests.department));

create or replace function public.leave_submit(
  p_course text, p_class text, p_date date, p_periods text, p_room text, p_reason text,
  p_makeup_date date, p_makeup_periods text, p_makeup_room text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_dept text;
begin
  if not public.me_active() then raise exception 'Tài khoản chưa được kích hoạt'; end if;
  if btrim(coalesce(p_course, '')) = '' or btrim(coalesce(p_class, '')) = '' or p_date is null then
    raise exception 'Cần nhập học phần, lớp và ngày nghỉ';
  end if;
  select department into v_dept from profiles where id = auth.uid();
  insert into leave_requests (user_id, department, course, class_name, leave_date, periods, room, reason,
    makeup_date, makeup_periods, makeup_room, makeup_status)
  values (auth.uid(), v_dept, btrim(p_course), btrim(p_class), p_date, coalesce(p_periods, ''), coalesce(p_room, ''),
    coalesce(p_reason, ''), p_makeup_date, coalesce(p_makeup_periods, ''), coalesce(p_makeup_room, ''),
    case when p_makeup_date is null then 'unscheduled' else 'scheduled' end)
  returning id into v_id;
  return v_id;
end $$;

-- Sửa đơn: khi chờ duyệt sửa được tất cả; khi đã duyệt chỉ cập nhật lịch dạy bù
create or replace function public.leave_update(
  p_id uuid, p_course text, p_class text, p_date date, p_periods text, p_room text, p_reason text,
  p_makeup_date date, p_makeup_periods text, p_makeup_room text
) returns void
language plpgsql security definer set search_path = public as $$
declare r leave_requests;
begin
  select * into r from leave_requests where id = p_id;
  if r.id is null or r.user_id <> auth.uid() then raise exception 'Không có quyền sửa đơn này'; end if;
  if r.status = 'pending' then
    update leave_requests set course = btrim(p_course), class_name = btrim(p_class), leave_date = p_date,
      periods = coalesce(p_periods, ''), room = coalesce(p_room, ''), reason = coalesce(p_reason, ''),
      makeup_date = p_makeup_date, makeup_periods = coalesce(p_makeup_periods, ''), makeup_room = coalesce(p_makeup_room, ''),
      makeup_status = case when p_makeup_date is null then 'unscheduled' else 'scheduled' end, updated_at = now()
    where id = p_id;
  elsif r.status = 'approved' and r.makeup_status in ('unscheduled','scheduled') then
    update leave_requests set makeup_date = p_makeup_date, makeup_periods = coalesce(p_makeup_periods, ''),
      makeup_room = coalesce(p_makeup_room, ''),
      makeup_status = case when p_makeup_date is null then 'unscheduled' else 'scheduled' end,
      academic_seen_at = null, updated_at = now()
    where id = p_id;
  else
    raise exception 'Đơn này không còn sửa được';
  end if;
end $$;

create or replace function public.leave_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update leave_requests set status = 'cancelled', updated_at = now()
   where id = p_id and user_id = auth.uid() and status in ('pending','approved') and makeup_status <> 'done';
  if not found then raise exception 'Không thể hủy đơn này'; end if;
end $$;

create or replace function public.leave_review(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r leave_requests;
begin
  select * into r from leave_requests where id = p_id;
  if r.id is null or r.status <> 'pending' then raise exception 'Đơn không ở trạng thái chờ duyệt'; end if;
  if not public.can_review_leave(r.user_id, r.department) then raise exception 'Bạn không có quyền duyệt đơn này'; end if;
  update leave_requests set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = coalesce(p_note, ''), updated_at = now()
  where id = p_id;
end $$;

-- Giáo vụ: xác nhận đã nắm thông tin / cập nhật tình trạng dạy bù
create or replace function public.leave_academic(p_id uuid, p_makeup_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_academic() then raise exception 'Chỉ Giáo vụ khoa thực hiện thao tác này'; end if;
  if p_makeup_status is not null and p_makeup_status not in ('unscheduled','scheduled','done','not_required') then
    raise exception 'Trạng thái dạy bù không hợp lệ';
  end if;
  update leave_requests set
    makeup_status = coalesce(p_makeup_status, makeup_status),
    academic_note = coalesce(p_note, academic_note),
    academic_seen_at = coalesce(academic_seen_at, now()),
    makeup_checked_by = case when p_makeup_status is not null then auth.uid() else makeup_checked_by end,
    makeup_checked_at = case when p_makeup_status is not null then now() else makeup_checked_at end,
    updated_at = now()
  where id = p_id and status = 'approved';
  if not found then raise exception 'Chỉ xử lý được đơn đã duyệt'; end if;
end $$;

grant execute on function public.leave_submit(text, text, date, text, text, text, date, text, text) to authenticated;
grant execute on function public.leave_update(uuid, text, text, date, text, text, text, date, text, text) to authenticated;
grant execute on function public.leave_cancel(uuid) to authenticated;
grant execute on function public.leave_review(uuid, boolean, text) to authenticated;
grant execute on function public.leave_academic(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. BIÊN BẢN HỌP
-- ---------------------------------------------------------------------
create table if not exists public.minutes (
  id            uuid primary key default gen_random_uuid(),
  scope         text not null default 'khoa'
                check (scope in ('khoa','PPT','HTTT','KHMT','union','youth','other')),
  meeting_type  text not null default '',
  title         text not null check (length(btrim(title)) > 0),
  meeting_at    timestamptz not null,
  ended_at      timestamptz,
  location      text not null default '',
  chair         text not null default '',
  secretary     text not null default '',
  attendees     uuid[] not null default '{}',
  guests        text not null default '',
  absent        text not null default '',
  agenda        text not null default '',
  content       text not null default '',
  conclusions   text not null default '',
  created_by    uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists minutes_meeting_idx on public.minutes(meeting_at);

create or replace function public.minutes_touch() returns trigger
language plpgsql as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists minutes_touch_trg on public.minutes;
create trigger minutes_touch_trg before update on public.minutes
  for each row execute function public.minutes_touch();

alter table public.minutes enable row level security;
revoke all on public.minutes from anon;
grant select, insert, update, delete on public.minutes to authenticated;

drop policy if exists minutes_select on public.minutes;
create policy minutes_select on public.minutes for select to authenticated using (public.me_active());
drop policy if exists minutes_insert on public.minutes;
create policy minutes_insert on public.minutes for insert to authenticated
  with check (public.me_active() and created_by = auth.uid());
drop policy if exists minutes_update on public.minutes;
create policy minutes_update on public.minutes for update to authenticated
  using (created_by = auth.uid() or public.is_admin()) with check (true);
drop policy if exists minutes_delete on public.minutes;
create policy minutes_delete on public.minutes for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------
-- 3. GIA HẠN CÔNG VIỆC
--    Hạn riêng của từng người (extended_deadline). Người thực hiện xin gia hạn,
--    người giao việc (hoặc Quản trị) duyệt; người giao việc cũng có thể gia hạn trực tiếp.
-- ---------------------------------------------------------------------
alter table public.task_assignees add column if not exists extended_deadline timestamptz;

create table if not exists public.extension_requests (
  id                 uuid primary key default gen_random_uuid(),
  task_id            uuid not null references public.tasks(id) on delete cascade,
  user_id            uuid not null references public.profiles(id) on delete cascade,
  requested_deadline timestamptz not null,
  reason             text not null default '',
  status             text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by        uuid references public.profiles(id),
  reviewed_at        timestamptz,
  review_note        text not null default '',
  created_at         timestamptz not null default now()
);
create index if not exists ext_task_idx on public.extension_requests(task_id);

alter table public.extension_requests enable row level security;
revoke all on public.extension_requests from anon;
grant select on public.extension_requests to authenticated;
revoke insert, update, delete on public.extension_requests from authenticated;
drop policy if exists ext_select on public.extension_requests;
create policy ext_select on public.extension_requests for select to authenticated
  using (user_id = auth.uid() or public.is_task_creator(task_id) or public.is_manager());

create or replace function public.request_extension(p_task uuid, p_deadline timestamptz, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from task_assignees where task_id = p_task and user_id = auth.uid() and done_at is null) then
    raise exception 'Chỉ người đang thực hiện (chưa hoàn thành) mới xin gia hạn được';
  end if;
  if p_deadline is null or p_deadline <= now() then raise exception 'Hạn mới phải sau thời điểm hiện tại'; end if;
  if exists (select 1 from extension_requests where task_id = p_task and user_id = auth.uid() and status = 'pending') then
    raise exception 'Bạn đã có một yêu cầu gia hạn đang chờ duyệt';
  end if;
  insert into extension_requests (task_id, user_id, requested_deadline, reason)
  values (p_task, auth.uid(), p_deadline, coalesce(p_reason, ''));
end $$;

create or replace function public.review_extension(p_id uuid, p_approve boolean, p_deadline timestamptz, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r extension_requests;
begin
  select * into r from extension_requests where id = p_id;
  if r.id is null or r.status <> 'pending' then raise exception 'Yêu cầu không ở trạng thái chờ duyệt'; end if;
  if not (public.is_task_creator(r.task_id) or public.is_admin()) then raise exception 'Chỉ người giao việc mới duyệt gia hạn'; end if;
  update extension_requests set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = coalesce(p_note, '')
  where id = p_id;
  if p_approve then
    update task_assignees set extended_deadline = coalesce(p_deadline, r.requested_deadline)
    where task_id = r.task_id and user_id = r.user_id;
  end if;
end $$;

-- Người giao việc gia hạn trực tiếp cho một hoặc nhiều người (null = bỏ gia hạn)
create or replace function public.extend_deadline(p_task uuid, p_users uuid[], p_deadline timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_task_creator(p_task) or public.is_admin()) then raise exception 'Chỉ người giao việc mới gia hạn được'; end if;
  update task_assignees set extended_deadline = p_deadline
  where task_id = p_task and user_id = any(p_users);
  update extension_requests set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = 'Gia hạn trực tiếp'
  where task_id = p_task and user_id = any(p_users) and status = 'pending' and p_deadline is not null;
end $$;

grant execute on function public.request_extension(uuid, timestamptz, text) to authenticated;
grant execute on function public.review_extension(uuid, boolean, timestamptz, text) to authenticated;
grant execute on function public.extend_deadline(uuid, uuid[], timestamptz) to authenticated;
