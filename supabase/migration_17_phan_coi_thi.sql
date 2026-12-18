-- 17. Phân lịch coi thi ngay trên hệ thống (không cần file)
--   Đợt thi → các buổi (ngày, buổi, số lượt CBCT, môn/phòng) → người coi thi.
--   Giáo vụ khoa / Lãnh đạo khoa / quản trị soạn và chốt; mọi người trong khoa xem được.

create or replace function public.can_exam() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_academic_affairs or is_dean or is_admin) from profiles where id = auth.uid()), false)
$$;

create table if not exists public.exam_rounds (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  place       text not null default '',
  note        text not null default '',
  t_sang      time not null default '07:00',
  t_chieu     time not null default '13:30',
  t_toi       time not null default '18:00',
  pool        uuid[] not null default '{}',     -- những người tham gia coi thi đợt này (rỗng = mọi giảng viên)
  published_at timestamptz,
  created_by  uuid not null default auth.uid() references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table if not exists public.exam_sessions (
  id        uuid primary key default gen_random_uuid(),
  round_id  uuid not null references public.exam_rounds(id) on delete cascade,
  exam_date date not null,
  session   text not null default 'sáng' check (session in ('sáng', 'chiều', 'tối')),
  need      int  not null default 2 check (need between 1 and 60),
  subject   text not null default '',
  room      text not null default '',
  task_id   uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists exam_sessions_round on public.exam_sessions(round_id, exam_date);

create table if not exists public.exam_proctors (
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  primary key (session_id, user_id)
);

alter table public.exam_rounds   enable row level security;
alter table public.exam_sessions enable row level security;
alter table public.exam_proctors enable row level security;

drop policy if exists er_select on public.exam_rounds;
drop policy if exists er_write on public.exam_rounds;
create policy er_select on public.exam_rounds for select using (public.me_active());
create policy er_write on public.exam_rounds for all using (public.can_exam()) with check (public.can_exam());

drop policy if exists es_select on public.exam_sessions;
drop policy if exists es_write on public.exam_sessions;
create policy es_select on public.exam_sessions for select using (public.me_active());
create policy es_write on public.exam_sessions for all using (public.can_exam()) with check (public.can_exam());

drop policy if exists ep_select on public.exam_proctors;
drop policy if exists ep_write on public.exam_proctors;
create policy ep_select on public.exam_proctors for select using (public.me_active());
create policy ep_write on public.exam_proctors for all using (public.can_exam()) with check (public.can_exam());

grant select, insert, update, delete on public.exam_rounds, public.exam_sessions, public.exam_proctors to authenticated;

-- Nhật ký sửa / xoá
do $$ begin
  if exists (select 1 from pg_proc where proname = 'audit_row') then
    drop trigger if exists zz_audit_trg on public.exam_sessions;
    create trigger zz_audit_trg after update or delete on public.exam_sessions for each row execute function public.audit_row();
    drop trigger if exists zz_audit_trg on public.exam_rounds;
    create trigger zz_audit_trg after update or delete on public.exam_rounds for each row execute function public.audit_row();
  end if;
end $$;
