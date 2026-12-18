-- =====================================================================
-- MIGRATION 04 — TỔ CHỨC HỘI THẢO KHOA HỌC + QUY TRÌNH PHẢN BIỆN
--   • Hội thảo cấp khoa / cấp bộ môn; chủ trì = Lãnh đạo khoa hoặc Trưởng bộ môn
--   • Chủ trì chỉ định thư ký nhận bài; thư ký (hoặc chủ trì) chọn phản biện
--   • Tác giả trong khoa dùng tài khoản sẵn có; tác giả/phản biện ngoài khoa tự đăng ký
--     tài khoản "ngoài khoa": chỉ vào được phần hội thảo, không thấy công việc khác
--   • Mọi tệp (bài, bản sửa, bản hoàn chỉnh, mẫu bài, mẫu phản biện, phiếu phản biện) qua hệ thống
-- Chạy sau schema.sql, migration_02, migration_03. Chạy lại nhiều lần không sao.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TÀI KHOẢN NGOÀI KHOA
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists is_external boolean not null default false;
alter table public.profiles add column if not exists affiliation text not null default '';

-- Tài khoản ngoài khoa: active = false ⇒ mọi chính sách nội bộ (me_active, is_manager, …) đều chặn.
-- Đăng ký với metadata external = true ⇒ dùng được ngay cho phần hội thảo, không cần duyệt.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean; ext boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  ext := coalesce((new.raw_user_meta_data->>'external')::boolean, false) and not first_user;
  insert into profiles (id, email, full_name, title, is_admin, active, is_external, affiliation)
  values (
    new.id, coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'title', ''),
    first_user, first_user, ext,
    left(coalesce(new.raw_user_meta_data->>'affiliation', ''), 200)
  )
  on conflict (id) do nothing;
  return new;
end $$;

grant update (full_name, title, affiliation) on public.profiles to authenticated;

-- Người dùng hệ thống (đang hoạt động, hoặc tài khoản ngoài khoa) — được dùng phần hội thảo
create or replace function public.conf_user() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active or is_external from profiles where id = auth.uid()), false)
$$;

-- Không cho giao việc / gửi văn bản tới tài khoản ngoài khoa
create or replace function public.no_external_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.user_id and is_external) then
    raise exception 'Không thể giao việc cho tài khoản ngoài khoa';
  end if;
  return new;
end $$;
drop trigger if exists no_external_assignee_trg on public.task_assignees;
create trigger no_external_assignee_trg before insert on public.task_assignees
  for each row execute function public.no_external_assignee();

-- Tài khoản ngoài khoa không bao giờ được kích hoạt thành người dùng nội bộ qua admin_update_profile
create or replace function public.external_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_external and new.active then
    raise exception 'Tài khoản ngoài khoa chỉ dùng cho hội thảo, không kích hoạt làm tài khoản nội bộ';
  end if;
  if old.is_external is distinct from new.is_external and not public.is_admin() then
    new.is_external := old.is_external;
  end if;
  return new;
end $$;
drop trigger if exists external_guard_trg on public.profiles;
create trigger external_guard_trg before update on public.profiles
  for each row execute function public.external_guard();

-- ---------------------------------------------------------------------
-- 2. BẢNG
-- ---------------------------------------------------------------------
create table if not exists public.conferences (
  id                   uuid primary key default gen_random_uuid(),
  title                text not null,
  short_name           text not null default '',
  level                text not null default 'khoa' check (level in ('khoa','PPT','HTTT','KHMT')),
  chair_id             uuid not null references public.profiles(id),
  secretary_id         uuid references public.profiles(id),
  status               text not null default 'draft' check (status in ('draft','open','reviewing','done','cancelled')),
  call_text            text not null default '',     -- thông báo viết bài
  topics               text not null default '',     -- chủ đề / lĩnh vực
  venue                text not null default '',     -- địa điểm dự kiến
  held_at              timestamptz,                  -- thời gian tổ chức dự kiến
  submission_deadline  timestamptz,                  -- hạn nộp bài
  review_deadline      timestamptz,                  -- hạn phản biện
  notify_date          timestamptz,                  -- ngày thông báo kết quả
  final_deadline       timestamptz,                  -- hạn nộp bản hoàn chỉnh
  reviewers_per_paper  int not null default 2 check (reviewers_per_paper between 1 and 5),
  blind                boolean not null default true, -- phản biện kín: phản biện không thấy tên tác giả
  template_path        text, template_name text,     -- mẫu trình bày bài viết
  review_form_path     text, review_form_name text,  -- mẫu phiếu phản biện
  created_by           uuid not null default auth.uid() references public.profiles(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.papers (
  id             uuid primary key default gen_random_uuid(),
  conference_id  uuid not null references public.conferences(id) on delete cascade,
  code           text not null default '',
  author_id      uuid not null references public.profiles(id),
  title          text not null,
  authors        text not null default '',   -- danh sách tác giả (mỗi dòng: Họ tên – Đơn vị – Email)
  affiliation    text not null default '',
  abstract       text not null default '',
  keywords       text not null default '',
  status         text not null default 'submitted' check (status in
                   ('submitted','under_review','reviewed','revision','revised','accepted','rejected','camera_ready','withdrawn')),
  decision_note  text not null default '',
  decided_by     uuid references public.profiles(id),
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists papers_conf_idx on public.papers(conference_id);
create index if not exists papers_author_idx on public.papers(author_id);

create table if not exists public.paper_files (
  id          uuid primary key default gen_random_uuid(),
  paper_id    uuid not null references public.papers(id) on delete cascade,
  kind        text not null check (kind in ('submission','revision','response','camera_ready')),
  path        text not null,
  name        text not null default '',
  size        bigint not null default 0,
  uploaded_by uuid not null references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists paper_files_paper_idx on public.paper_files(paper_id);

create table if not exists public.reviews (
  id               uuid primary key default gen_random_uuid(),
  paper_id         uuid not null references public.papers(id) on delete cascade,
  reviewer_id      uuid not null references public.profiles(id),
  round            int not null default 1,
  assigned_by      uuid references public.profiles(id),
  assigned_at      timestamptz not null default now(),
  due_at           timestamptz,
  status           text not null default 'assigned' check (status in ('assigned','accepted','declined','submitted')),
  responded_at     timestamptz,
  recommendation   text check (recommendation in ('accept','minor','major','reject')),
  scores           jsonb not null default '{}'::jsonb,   -- {relevance, novelty, quality, presentation}: 1–5
  comments_author  text not null default '',
  comments_chair   text not null default '',             -- ý kiến riêng gửi Ban tổ chức
  file_path        text, file_name text,
  submitted_at     timestamptz,
  unique (paper_id, reviewer_id, round)
);
create index if not exists reviews_paper_idx on public.reviews(paper_id);
create index if not exists reviews_reviewer_idx on public.reviews(reviewer_id);

create table if not exists public.paper_events (
  id        bigserial primary key,
  paper_id  uuid not null references public.papers(id) on delete cascade,
  at        timestamptz not null default now(),
  actor     uuid references public.profiles(id),
  kind      text not null,
  note      text not null default '',
  internal  boolean not null default false   -- true: chỉ Ban tổ chức thấy
);
create index if not exists paper_events_paper_idx on public.paper_events(paper_id);

-- ---------------------------------------------------------------------
-- 3. HÀM QUYỀN
-- ---------------------------------------------------------------------
create or replace function public.can_chair_conf(p_level text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_admin or is_dean or (is_head and department = p_level))
                   from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_conf_staff(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from conferences where id = c
           and (chair_id = auth.uid() or secretary_id = auth.uid() or created_by = auth.uid()))
$$;

create or replace function public.paper_conf(p uuid) returns uuid
language sql stable security definer set search_path = public as $$ select conference_id from papers where id = p $$;

create or replace function public.is_paper_author(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from papers where id = p and author_id = auth.uid())
$$;

create or replace function public.is_paper_reviewer(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from reviews where paper_id = p and reviewer_id = auth.uid() and status <> 'declined')
$$;

-- Kết quả phản biện được công bố cho tác giả khi Ban tổ chức đã ra quyết định
create or replace function public.reviews_released(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from papers where id = p and status in ('revision','revised','accepted','rejected','camera_ready'))
$$;

create or replace function public.paper_log(p uuid, k text, n text default '', i boolean default false) returns void
language sql security definer set search_path = public as $$
  insert into paper_events (paper_id, actor, kind, note, internal) values (p, auth.uid(), k, coalesce(n, ''), i)
$$;
revoke all on function public.paper_log(uuid, text, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. QUYỀN TRUY CẬP BẢNG (chỉ đọc; mọi thay đổi qua hàm RPC bên dưới)
-- ---------------------------------------------------------------------
alter table public.conferences enable row level security;
alter table public.papers enable row level security;
alter table public.paper_files enable row level security;
alter table public.reviews enable row level security;
alter table public.paper_events enable row level security;

revoke all on public.conferences, public.papers, public.paper_files, public.reviews, public.paper_events from anon, authenticated;
grant select on public.conferences to anon, authenticated;
grant select on public.papers, public.paper_files, public.reviews, public.paper_events to authenticated;

drop policy if exists conf_public on public.conferences;
create policy conf_public on public.conferences for select to anon
  using (status in ('open','reviewing','done'));
drop policy if exists conf_select on public.conferences;
create policy conf_select on public.conferences for select to authenticated
  using (status <> 'draft' and (public.me_active() or status in ('open','reviewing','done')
           or exists (select 1 from papers p where p.conference_id = conferences.id and p.author_id = auth.uid())
           or exists (select 1 from reviews r join papers p on p.id = r.paper_id where p.conference_id = conferences.id and r.reviewer_id = auth.uid()))
         or public.is_conf_staff(id));

drop policy if exists paper_select on public.papers;
create policy paper_select on public.papers for select to authenticated
  using (author_id = auth.uid() or public.is_conf_staff(conference_id));

drop policy if exists pfile_select on public.paper_files;
create policy pfile_select on public.paper_files for select to authenticated
  using (public.is_paper_author(paper_id) or public.is_conf_staff(public.paper_conf(paper_id)));

drop policy if exists review_select on public.reviews;
create policy review_select on public.reviews for select to authenticated
  using (reviewer_id = auth.uid() or public.is_conf_staff(public.paper_conf(paper_id)));

drop policy if exists pevent_select on public.paper_events;
create policy pevent_select on public.paper_events for select to authenticated
  using (public.is_conf_staff(public.paper_conf(paper_id)) or (not internal and public.is_paper_author(paper_id)));

-- Hồ sơ: tài khoản ngoài khoa chỉ thấy chính mình (đã đúng do me_active() = false).
-- Ban tổ chức cần thấy hồ sơ tác giả & phản biện ngoài khoa của hội thảo mình:
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.me_active());

-- ---------------------------------------------------------------------
-- 5. HỘI THẢO — tạo / sửa / xoá
-- ---------------------------------------------------------------------
create or replace function public.conf_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.try_uuid(p->>'id'); v_old conferences; v_level text := coalesce(nullif(p->>'level',''), 'khoa');
        v_chair uuid := coalesce(public.try_uuid(p->>'chair_id'), auth.uid()); v_sec uuid := public.try_uuid(p->>'secretary_id');
begin
  if v_id is not null then
    select * into v_old from conferences where id = v_id;
    if not found then raise exception 'Không tìm thấy hội thảo'; end if;
    if not public.is_conf_staff(v_id) then raise exception 'Bạn không phụ trách hội thảo này'; end if;
    -- thư ký chỉ sửa nội dung thông báo/thời hạn; đổi chủ trì, thư ký, cấp chỉ chủ trì làm
    if v_old.chair_id <> auth.uid() and v_old.created_by <> auth.uid() and not public.is_admin() then
      v_level := v_old.level; v_chair := v_old.chair_id; v_sec := v_old.secretary_id;
    end if;
  elsif not public.can_chair_conf(v_level) then
    raise exception 'Chỉ Lãnh đạo khoa hoặc Trưởng bộ môn (đúng bộ môn) được tổ chức hội thảo';
  end if;
  if not exists (select 1 from profiles where id = v_chair and active and (is_dean or is_admin or (is_head and (v_level = 'khoa' or department = v_level)))) then
    raise exception 'Chủ trì phải là Lãnh đạo khoa hoặc Trưởng bộ môn';
  end if;
  if v_sec is not null and not exists (select 1 from profiles where id = v_sec and active) then
    raise exception 'Thư ký nhận bài phải là cán bộ trong khoa';
  end if;
  if coalesce(trim(p->>'title'), '') = '' then raise exception 'Chưa nhập tên hội thảo'; end if;

  if v_id is null then
    insert into conferences (title, short_name, level, chair_id, secretary_id, status, call_text, topics, venue, held_at,
      submission_deadline, review_deadline, notify_date, final_deadline, reviewers_per_paper, blind)
    values (trim(p->>'title'), coalesce(p->>'short_name',''), v_level, v_chair, v_sec, coalesce(nullif(p->>'status',''),'draft'),
      coalesce(p->>'call_text',''), coalesce(p->>'topics',''), coalesce(p->>'venue',''), nullif(p->>'held_at','')::timestamptz,
      nullif(p->>'submission_deadline','')::timestamptz, nullif(p->>'review_deadline','')::timestamptz,
      nullif(p->>'notify_date','')::timestamptz, nullif(p->>'final_deadline','')::timestamptz,
      coalesce(nullif(p->>'reviewers_per_paper','')::int, 2), coalesce((p->>'blind')::boolean, true))
    returning id into v_id;
  else
    update conferences set title = trim(p->>'title'), short_name = coalesce(p->>'short_name',''), level = v_level,
      chair_id = v_chair, secretary_id = v_sec, status = coalesce(nullif(p->>'status',''), status),
      call_text = coalesce(p->>'call_text',''), topics = coalesce(p->>'topics',''), venue = coalesce(p->>'venue',''),
      held_at = nullif(p->>'held_at','')::timestamptz, submission_deadline = nullif(p->>'submission_deadline','')::timestamptz,
      review_deadline = nullif(p->>'review_deadline','')::timestamptz, notify_date = nullif(p->>'notify_date','')::timestamptz,
      final_deadline = nullif(p->>'final_deadline','')::timestamptz,
      reviewers_per_paper = coalesce(nullif(p->>'reviewers_per_paper','')::int, reviewers_per_paper),
      blind = coalesce((p->>'blind')::boolean, blind), updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end $$;

-- Gắn tệp mẫu (mẫu bài viết / mẫu phiếu phản biện) sau khi tải lên kho
create or replace function public.conf_set_file(p_conf uuid, p_kind text, p_path text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_conf_staff(p_conf) then raise exception 'Bạn không phụ trách hội thảo này'; end if;
  if p_path is not null and p_path not like p_conf::text || '/t/%' then raise exception 'Đường dẫn tệp không hợp lệ'; end if;
  if p_kind = 'template' then update conferences set template_path = p_path, template_name = p_name, updated_at = now() where id = p_conf;
  elsif p_kind = 'review_form' then update conferences set review_form_path = p_path, review_form_name = p_name, updated_at = now() where id = p_conf;
  else raise exception 'Loại tệp không hợp lệ'; end if;
end $$;

create or replace function public.conf_delete(p_conf uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from conferences where id = p_conf and (chair_id = auth.uid() or created_by = auth.uid() or public.is_admin())) then
    raise exception 'Chỉ chủ trì được xoá hội thảo';
  end if;
  if exists (select 1 from papers where conference_id = p_conf and status <> 'withdrawn') and not public.is_admin() then
    raise exception 'Hội thảo đã có bài nộp — hãy chuyển trạng thái "Huỷ" thay vì xoá';
  end if;
  delete from conferences where id = p_conf;
end $$;

-- ---------------------------------------------------------------------
-- 6. TÁC GIẢ — nộp bài, cập nhật, nộp bản sửa / bản hoàn chỉnh, rút bài
-- ---------------------------------------------------------------------
create or replace function public.paper_submit(p_conf uuid, p_title text, p_authors text, p_affiliation text,
  p_abstract text, p_keywords text, p_path text, p_name text, p_size bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare c conferences; v_id uuid; v_n int;
begin
  if not public.conf_user() then raise exception 'Tài khoản chưa được phép sử dụng'; end if;
  select * into c from conferences where id = p_conf;
  if not found or c.status <> 'open' then raise exception 'Hội thảo hiện không nhận bài'; end if;
  if c.submission_deadline is not null and now() > c.submission_deadline then raise exception 'Đã quá hạn nộp bài'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Chưa nhập tên bài'; end if;
  if p_path is null or p_path not like p_conf::text || '/u/' || auth.uid()::text || '/%' then raise exception 'Chưa tải tệp bài viết'; end if;
  perform pg_advisory_xact_lock(hashtext(p_conf::text));
  select coalesce(max(nullif(regexp_replace(code, '\D', '', 'g'), '')::int), 0) + 1 into v_n from papers where conference_id = p_conf;
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords)
  values (p_conf, 'B' || lpad(v_n::text, 3, '0'), auth.uid(), trim(p_title), coalesce(p_authors,''), coalesce(p_affiliation,''),
          coalesce(p_abstract,''), coalesce(p_keywords,''))
  returning id into v_id;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by) values (v_id, 'submission', p_path, coalesce(p_name,''), coalesce(p_size,0), auth.uid());
  perform public.paper_log(v_id, 'submitted', 'Nộp bài');
  return v_id;
end $$;

create or replace function public.paper_update_info(p_paper uuid, p_title text, p_authors text, p_affiliation text,
  p_abstract text, p_keywords text) returns void
language plpgsql security definer set search_path = public as $$
declare pp papers;
begin
  select * into pp from papers where id = p_paper;
  if not found then raise exception 'Không tìm thấy bài'; end if;
  if pp.author_id <> auth.uid() and not public.is_conf_staff(pp.conference_id) then raise exception 'Không có quyền'; end if;
  if pp.author_id = auth.uid() and not public.is_conf_staff(pp.conference_id)
     and pp.status not in ('submitted','revision','accepted') then
    raise exception 'Bài đang được phản biện/đã có quyết định — không sửa thông tin lúc này';
  end if;
  update papers set title = coalesce(nullif(trim(p_title),''), title), authors = coalesce(p_authors, authors),
    affiliation = coalesce(p_affiliation, affiliation), abstract = coalesce(p_abstract, abstract),
    keywords = coalesce(p_keywords, keywords), updated_at = now() where id = p_paper;
end $$;

create or replace function public.paper_add_file(p_paper uuid, p_kind text, p_path text, p_name text, p_size bigint) returns void
language plpgsql security definer set search_path = public as $$
declare pp papers; c conferences;
begin
  select * into pp from papers where id = p_paper;
  if not found or pp.author_id <> auth.uid() then raise exception 'Chỉ tác giả được nộp tệp cho bài này'; end if;
  select * into c from conferences where id = pp.conference_id;
  if p_path is null or p_path not like pp.conference_id::text || '/u/' || auth.uid()::text || '/%' then raise exception 'Tệp không hợp lệ'; end if;
  if p_kind = 'submission' then
    if pp.status <> 'submitted' then raise exception 'Bài đã chuyển phản biện — không thay tệp được nữa'; end if;
    if c.submission_deadline is not null and now() > c.submission_deadline then raise exception 'Đã quá hạn nộp bài'; end if;
    perform public.paper_log(p_paper, 'replaced', 'Thay tệp bài viết');
  elsif p_kind in ('revision','response') then
    if pp.status not in ('revision','revised') then raise exception 'Bài không ở trạng thái yêu cầu chỉnh sửa'; end if;
    if p_kind = 'revision' then
      update papers set status = 'revised', updated_at = now() where id = p_paper;
      perform public.paper_log(p_paper, 'revised', 'Nộp bản chỉnh sửa');
    else
      perform public.paper_log(p_paper, 'response', 'Nộp bảng giải trình chỉnh sửa');
    end if;
  elsif p_kind = 'camera_ready' then
    if pp.status not in ('accepted','camera_ready') then raise exception 'Chỉ nộp bản hoàn chỉnh khi bài đã được chấp nhận'; end if;
    if c.final_deadline is not null and now() > c.final_deadline + interval '1 day' then raise exception 'Đã quá hạn nộp bản hoàn chỉnh'; end if;
    update papers set status = 'camera_ready', updated_at = now() where id = p_paper;
    perform public.paper_log(p_paper, 'camera_ready', 'Nộp bản hoàn chỉnh');
  else raise exception 'Loại tệp không hợp lệ'; end if;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by) values (p_paper, p_kind, p_path, coalesce(p_name,''), coalesce(p_size,0), auth.uid());
end $$;

create or replace function public.paper_withdraw(p_paper uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update papers set status = 'withdrawn', updated_at = now()
   where id = p_paper and author_id = auth.uid() and status not in ('withdrawn','rejected');
  if not found then raise exception 'Không rút được bài này'; end if;
  update reviews set status = 'declined' where paper_id = p_paper and status in ('assigned','accepted');
  perform public.paper_log(p_paper, 'withdrawn', coalesce(nullif(p_reason,''), 'Tác giả rút bài'));
end $$;

-- ---------------------------------------------------------------------
-- 7. BAN TỔ CHỨC — phân công phản biện, ra quyết định
-- ---------------------------------------------------------------------
create or replace function public.review_assign(p_paper uuid, p_reviewer uuid, p_due timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare pp papers; v_round int; v_id uuid;
begin
  select * into pp from papers where id = p_paper;
  if not found or not public.is_conf_staff(pp.conference_id) then raise exception 'Chỉ chủ trì / thư ký hội thảo được chọn phản biện'; end if;
  if pp.status in ('withdrawn','rejected','accepted','camera_ready') then raise exception 'Bài đã kết thúc quy trình phản biện'; end if;
  if p_reviewer = pp.author_id then raise exception 'Không thể chọn tác giả làm phản biện bài của chính mình'; end if;
  if not exists (select 1 from profiles where id = p_reviewer and (active or is_external)) then raise exception 'Người phản biện không hợp lệ'; end if;
  v_round := case when pp.status in ('revised','revision') then 2 else 1 end;
  if exists (select 1 from reviews where paper_id = p_paper and reviewer_id = p_reviewer and round = v_round) then
    update reviews set status = 'assigned', due_at = p_due, assigned_by = auth.uid(), assigned_at = now(), responded_at = null
     where paper_id = p_paper and reviewer_id = p_reviewer and round = v_round and status = 'declined'
    returning id into v_id;
    if v_id is null then raise exception 'Người này đã được phân công phản biện bài này'; end if;
  else
    insert into reviews (paper_id, reviewer_id, round, assigned_by, due_at)
    values (p_paper, p_reviewer, v_round, auth.uid(), coalesce(p_due, (select review_deadline from conferences where id = pp.conference_id)))
    returning id into v_id;
  end if;
  if pp.status in ('submitted','revised','reviewed') then
    update papers set status = 'under_review', updated_at = now() where id = p_paper;
  end if;
  perform public.paper_log(p_paper, 'review_assigned', 'Bài được gửi phản biện' || case when v_round = 2 then ' (vòng 2)' else '' end);
  perform public.paper_log(p_paper, 'review_assigned_detail', 'Phân công phản biện: ' || (select full_name from profiles where id = p_reviewer), true);
  return v_id;
end $$;

create or replace function public.review_unassign(p_review uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r reviews;
begin
  select * into r from reviews where id = p_review;
  if not found or not public.is_conf_staff(public.paper_conf(r.paper_id)) then raise exception 'Không có quyền'; end if;
  if r.status = 'submitted' then raise exception 'Phản biện đã nộp kết quả, không gỡ được'; end if;
  delete from reviews where id = p_review;
  perform public.paper_log(r.paper_id, 'review_removed', 'Gỡ phân công phản biện: ' || (select full_name from profiles where id = r.reviewer_id), true);
  perform public.paper_refresh_status(r.paper_id);
end $$;

-- Cập nhật trạng thái bài theo tiến độ phản biện
create or replace function public.paper_refresh_status(p_paper uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pp papers; n_active int; n_done int;
begin
  select * into pp from papers where id = p_paper;
  if pp.status not in ('under_review','reviewed') then return; end if;
  select count(*) filter (where status <> 'declined'), count(*) filter (where status = 'submitted')
    into n_active, n_done from reviews where paper_id = p_paper
     and round = (select coalesce(max(round), 1) from reviews where paper_id = p_paper);
  if n_active > 0 and n_active = n_done then
    update papers set status = 'reviewed', updated_at = now() where id = p_paper and status <> 'reviewed';
    if found then perform public.paper_log(p_paper, 'reviewed', 'Đã có đủ kết quả phản biện'); end if;
  elsif pp.status = 'reviewed' and n_done < n_active then
    update papers set status = 'under_review', updated_at = now() where id = p_paper;
  end if;
end $$;
revoke all on function public.paper_refresh_status(uuid) from public, anon, authenticated;

create or replace function public.paper_decide(p_paper uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare pp papers;
begin
  select * into pp from papers where id = p_paper;
  if not found or not public.is_conf_staff(pp.conference_id) then raise exception 'Chỉ chủ trì / thư ký hội thảo được ra quyết định'; end if;
  if p_status not in ('accepted','revision','rejected') then raise exception 'Quyết định không hợp lệ'; end if;
  if pp.status = 'withdrawn' then raise exception 'Bài đã rút'; end if;
  update papers set status = p_status, decision_note = coalesce(p_note,''), decided_by = auth.uid(), decided_at = now(), updated_at = now()
   where id = p_paper;
  perform public.paper_log(p_paper, 'decision_' || p_status,
    case p_status when 'accepted' then 'Bài được chấp nhận' when 'revision' then 'Yêu cầu chỉnh sửa' else 'Bài không được chấp nhận' end
    || case when coalesce(p_note,'') <> '' then ': ' || p_note else '' end);
end $$;

-- ---------------------------------------------------------------------
-- 8. PHẢN BIỆN — nhận/từ chối, nộp kết quả
-- ---------------------------------------------------------------------
create or replace function public.review_respond(p_review uuid, p_accept boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r reviews;
begin
  update reviews set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now(),
         comments_chair = case when p_accept then comments_chair else coalesce(p_reason,'') end
   where id = p_review and reviewer_id = auth.uid() and status in ('assigned','accepted')
  returning * into r;
  if not found then raise exception 'Không cập nhật được phân công này'; end if;
  perform public.paper_log(r.paper_id, case when p_accept then 'review_accepted' else 'review_declined' end,
    (select full_name from profiles where id = auth.uid()) || case when p_accept then ' nhận phản biện' else ' từ chối phản biện' ||
      case when coalesce(p_reason,'') <> '' then ': ' || p_reason else '' end end, true);
  perform public.paper_refresh_status(r.paper_id);
end $$;

create or replace function public.review_submit(p_review uuid, p_recommendation text, p_scores jsonb,
  p_comments_author text, p_comments_chair text, p_path text, p_name text, p_final boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r reviews;
begin
  select * into r from reviews where id = p_review and reviewer_id = auth.uid();
  if not found then raise exception 'Không tìm thấy phân công phản biện'; end if;
  if r.status in ('declined') then raise exception 'Bạn đã từ chối phản biện bài này'; end if;
  if r.status = 'submitted' and not public.is_conf_staff(public.paper_conf(r.paper_id)) then raise exception 'Đã nộp kết quả phản biện'; end if;
  if (select status from papers where id = r.paper_id) in ('withdrawn') then raise exception 'Bài đã rút'; end if;
  if p_path is not null and p_path not like public.paper_conf(r.paper_id)::text || '/u/' || auth.uid()::text || '/%' then raise exception 'Tệp không hợp lệ'; end if;
  if p_final and p_recommendation is null then raise exception 'Chưa chọn kết luận phản biện'; end if;
  update reviews set recommendation = p_recommendation, scores = coalesce(p_scores, '{}'::jsonb),
    comments_author = coalesce(p_comments_author,''), comments_chair = coalesce(p_comments_chair,''),
    file_path = coalesce(p_path, file_path), file_name = coalesce(p_name, file_name),
    status = case when p_final then 'submitted' else 'accepted' end,
    responded_at = coalesce(responded_at, now()),
    submitted_at = case when p_final then now() else submitted_at end
  where id = p_review;
  if p_final then
    perform public.paper_log(r.paper_id, 'review_submitted', 'Phản biện nộp kết quả: ' || (select full_name from profiles where id = auth.uid()), true);
    perform public.paper_refresh_status(r.paper_id);
  end if;
end $$;

-- Danh sách bài được phân công cho người phản biện (ẩn tác giả nếu phản biện kín)
create or replace function public.my_reviews() returns table (
  review_id uuid, paper_id uuid, conference_id uuid, conference_title text, code text, title text, abstract text, keywords text,
  authors text, affiliation text, paper_status text, round int, review_status text, due_at timestamptz, assigned_at timestamptz,
  recommendation text, scores jsonb, comments_author text, comments_chair text, file_path text, file_name text, submitted_at timestamptz,
  review_form_path text, review_form_name text, blind boolean, files jsonb)
language sql stable security definer set search_path = public as $$
  select r.id, p.id, c.id, c.title, p.code, p.title, p.abstract, p.keywords,
         case when c.blind then '' else p.authors end, case when c.blind then '' else p.affiliation end,
         p.status, r.round, r.status, r.due_at, r.assigned_at, r.recommendation, r.scores, r.comments_author, r.comments_chair,
         r.file_path, r.file_name, r.submitted_at, c.review_form_path, c.review_form_name, c.blind,
         coalesce((select jsonb_agg(jsonb_build_object('kind', f.kind, 'path', f.path, 'name', f.name, 'size', f.size, 'created_at', f.created_at) order by f.created_at)
                   from paper_files f where f.paper_id = p.id and f.kind <> 'camera_ready'), '[]'::jsonb)
  from reviews r join papers p on p.id = r.paper_id join conferences c on c.id = p.conference_id
  where r.reviewer_id = auth.uid() and p.status <> 'withdrawn'
  order by r.assigned_at desc
$$;

-- Kết quả phản biện cho tác giả (không lộ danh tính người phản biện, không gồm ý kiến riêng gửi BTC)
create or replace function public.paper_reviews_for_author(p_paper uuid) returns table (
  label text, round int, recommendation text, scores jsonb, comments_author text, file_path text, file_name text, submitted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select 'Phản biện ' || row_number() over (partition by r.round order by r.assigned_at), r.round, r.recommendation, r.scores,
         r.comments_author, r.file_path, r.file_name, r.submitted_at
  from reviews r join papers p on p.id = r.paper_id
  where r.paper_id = p_paper and p.author_id = auth.uid() and r.status = 'submitted' and public.reviews_released(p_paper)
  order by r.round, r.assigned_at
$$;

-- Hồ sơ người dùng cho Ban tổ chức (gồm cả tài khoản ngoài khoa) để chọn phản biện / xem tác giả
create or replace function public.conf_people() returns table (id uuid, full_name text, title text, email text, affiliation text,
  department text, is_external boolean)
language sql stable security definer set search_path = public as $$
  select id, full_name, title, email, affiliation, department, is_external from profiles
  where (active or is_external)
    and (public.is_admin() or exists (select 1 from conferences c where c.chair_id = auth.uid() or c.secretary_id = auth.uid() or c.created_by = auth.uid())
         or public.can_chair_conf('khoa') or public.can_chair_conf((select department from profiles where id = auth.uid())))
  order by is_external, full_name
$$;

-- Số liệu tổng hợp theo hội thảo (ai cũng xem được với hội thảo đã công bố)
create or replace function public.conf_counts() returns table (conference_id uuid, total int, under_review int, accepted int, rejected int, withdrawn int)
language sql stable security definer set search_path = public as $$
  select c.id, count(p.*) filter (where p.status <> 'withdrawn')::int,
         count(p.*) filter (where p.status in ('submitted','under_review','reviewed','revision','revised'))::int,
         count(p.*) filter (where p.status in ('accepted','camera_ready'))::int,
         count(p.*) filter (where p.status = 'rejected')::int,
         count(p.*) filter (where p.status = 'withdrawn')::int
  from conferences c left join papers p on p.conference_id = c.id
  where c.status <> 'draft' or public.is_conf_staff(c.id)
  group by c.id
$$;

-- Thông tin gửi email thông báo (máy chủ gọi bằng phiên của người thao tác — hàm tự kiểm tra quyền)
create or replace function public.conf_mail_payload(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r reviews; pp papers; c conferences; v_to text[];
begin
  if p_kind = 'assigned' then
    select * into r from reviews where id = p_id;
    select * into pp from papers where id = r.paper_id;
    select * into c from conferences where id = pp.conference_id;
    if not public.is_conf_staff(c.id) then return null; end if;
    select array[email] into v_to from profiles where id = r.reviewer_id;
    return jsonb_build_object('to', v_to, 'subject', '[' || coalesce(nullif(c.short_name,''), 'Hội thảo') || '] Mời phản biện bài ' || pp.code,
      'lines', jsonb_build_array('Kính gửi ' || (select full_name from profiles where id = r.reviewer_id) || ',',
        'Ban tổ chức ' || c.title || ' trân trọng mời Quý thầy/cô phản biện bài viết:',
        pp.code || ' – ' || pp.title,
        'Hạn phản biện: ' || coalesce(to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY'), 'theo thông báo'),
        'Vui lòng đăng nhập hệ thống, mục Hội thảo → Phản biện của tôi, để nhận phản biện, tải bài và mẫu phiếu.'),
      'path', '/hoi-thao');
  elsif p_kind = 'decision' then
    select * into pp from papers where id = p_id;
    select * into c from conferences where id = pp.conference_id;
    if not public.is_conf_staff(c.id) then return null; end if;
    select array[email] into v_to from profiles where id = pp.author_id;
    return jsonb_build_object('to', v_to, 'subject', '[' || coalesce(nullif(c.short_name,''), 'Hội thảo') || '] Kết quả xét duyệt bài ' || pp.code,
      'lines', jsonb_build_array('Kính gửi ' || (select full_name from profiles where id = pp.author_id) || ',',
        'Ban tổ chức ' || c.title || ' thông báo kết quả xét duyệt bài viết ' || pp.code || ' – ' || pp.title || ':',
        case pp.status when 'accepted' then 'CHẤP NHẬN đăng và trình bày tại hội thảo.' when 'revision' then 'YÊU CẦU CHỈNH SỬA theo ý kiến phản biện.' else 'KHÔNG CHẤP NHẬN.' end,
        case when pp.decision_note <> '' then 'Ghi chú của Ban tổ chức: ' || pp.decision_note else '' end,
        'Ý kiến phản biện và các bước tiếp theo xem tại hệ thống, mục Hội thảo → Bài của tôi.'),
      'path', '/hoi-thao/bai/' || pp.id);
  elsif p_kind = 'submitted' then
    select * into pp from papers where id = p_id;
    select * into c from conferences where id = pp.conference_id;
    if pp.author_id <> auth.uid() then return null; end if;
    select array_agg(email) into v_to from profiles where id in (c.secretary_id, c.chair_id) and email <> '';
    return jsonb_build_object('to', v_to, 'subject', '[' || coalesce(nullif(c.short_name,''), 'Hội thảo') || '] Bài mới ' || pp.code || ': ' || left(pp.title, 80),
      'lines', jsonb_build_array('Hội thảo ' || c.title || ' vừa nhận bài mới:', pp.code || ' – ' || pp.title,
        'Tác giả: ' || (select full_name || case when affiliation <> '' then ' (' || affiliation || ')' else '' end from profiles where id = pp.author_id),
        'Đăng nhập hệ thống để phân công phản biện.'),
      'path', '/hoi-thao/bai/' || pp.id);
  elsif p_kind = 'reviewed' then
    select * into r from reviews where id = p_id;
    if r.reviewer_id <> auth.uid() or r.status <> 'submitted' then return null; end if;
    select * into pp from papers where id = r.paper_id;
    select * into c from conferences where id = pp.conference_id;
    select array_agg(email) into v_to from profiles where id in (c.secretary_id, c.chair_id) and email <> '';
    return jsonb_build_object('to', v_to, 'subject', '[' || coalesce(nullif(c.short_name,''), 'Hội thảo') || '] Đã có kết quả phản biện bài ' || pp.code,
      'lines', jsonb_build_array('Bài ' || pp.code || ' – ' || pp.title || ' vừa nhận kết quả phản biện.',
        case when pp.status = 'reviewed' then 'Bài đã có đủ kết quả phản biện, chờ Ban tổ chức ra quyết định.' else '' end),
      'path', '/hoi-thao/bai/' || pp.id);
  end if;
  return null;
end $$;

-- Quyền thực thi
do $$ declare f text; begin
  foreach f in array array[
    'conf_save(jsonb)', 'conf_set_file(uuid,text,text,text)', 'conf_delete(uuid)',
    'paper_submit(uuid,text,text,text,text,text,text,text,bigint)', 'paper_update_info(uuid,text,text,text,text,text)',
    'paper_add_file(uuid,text,text,text,bigint)', 'paper_withdraw(uuid,text)',
    'review_assign(uuid,uuid,timestamptz)', 'review_unassign(uuid)', 'paper_decide(uuid,text,text)',
    'review_respond(uuid,boolean,text)', 'review_submit(uuid,text,jsonb,text,text,text,text,boolean)',
    'my_reviews()', 'paper_reviews_for_author(uuid)', 'conf_people()', 'conf_mail_payload(text,uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.conf_counts() from public;
grant execute on function public.conf_counts() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. KHO TỆP "conf" (riêng tư, 30 MB/tệp)
--   <hội thảo>/t/...        mẫu bài viết, mẫu phiếu phản biện — Ban tổ chức tải lên, ai cũng tải về được
--   <hội thảo>/u/<uid>/...  tệp của từng người (bài, bản sửa, phiếu phản biện) — chỉ chủ tệp tải lên
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('conf', 'conf', false, 31457280)
on conflict (id) do nothing;

drop policy if exists conf_obj_insert on storage.objects;
create policy conf_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'conf' and (
    ((storage.foldername(name))[2] = 'u' and (storage.foldername(name))[3] = auth.uid()::text and public.conf_user()
       and exists (select 1 from public.conferences c where c.id = public.try_uuid((storage.foldername(name))[1]) and c.status <> 'draft'))
    or ((storage.foldername(name))[2] = 't' and public.is_conf_staff(public.try_uuid((storage.foldername(name))[1])))));

-- Hàm kiểm tra quyền đọc tệp phản biện/bài viết (security definer vì các bảng liên quan có RLS)
create or replace function public.conf_file_shared(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from paper_files f join reviews r on r.paper_id = f.paper_id
                 where f.path = p_name and f.kind <> 'camera_ready' and r.reviewer_id = auth.uid() and r.status <> 'declined')
      or exists (select 1 from reviews r join papers p on p.id = r.paper_id
                 where r.file_path = p_name and p.author_id = auth.uid() and r.status = 'submitted' and public.reviews_released(p.id))
$$;
create or replace function public.conf_file_locked(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from paper_files f where f.path = p_name)
      or exists (select 1 from reviews r where r.file_path = p_name and r.status = 'submitted')
$$;

drop policy if exists conf_obj_select on storage.objects;
create policy conf_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'conf' and (
    (storage.foldername(name))[2] = 't'
    or ((storage.foldername(name))[2] = 'u' and (storage.foldername(name))[3] = auth.uid()::text)
    or public.is_conf_staff(public.try_uuid((storage.foldername(name))[1]))
    or public.conf_file_shared(name)));

drop policy if exists conf_obj_public on storage.objects;
create policy conf_obj_public on storage.objects for select to anon
  using (bucket_id = 'conf' and (storage.foldername(name))[2] = 't'
         and exists (select 1 from public.conferences c where c.id = public.try_uuid((storage.foldername(name))[1]) and c.status in ('open','reviewing','done')));

drop policy if exists conf_obj_delete on storage.objects;
create policy conf_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'conf' and (
    ((storage.foldername(name))[2] = 't' and public.is_conf_staff(public.try_uuid((storage.foldername(name))[1])))
    or ((storage.foldername(name))[2] = 'u' and (storage.foldername(name))[3] = auth.uid()::text
        and not public.conf_file_locked(name))));
