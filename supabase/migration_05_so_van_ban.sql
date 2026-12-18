-- =====================================================================
-- MIGRATION 05 — TỰ ĐỘNG CẤP SỐ VĂN BẢN, BIÊN BẢN THEO THỨ TỰ
--   • Số văn bản = số thứ tự trong năm của đơn vị ban hành (Nghị định 30/2020/NĐ-CP),
--     bắt đầu từ 01 vào ngày 01/01, kết thúc 31/12.
--   • Văn bản do đơn vị tự soạn: một dãy số chung cho các loại văn bản của đơn vị.
--   • Biên bản: dãy số riêng của từng đơn vị, cấp khi chủ trì chốt biên bản.
--   • Cấp số do máy chủ thực hiện trong giao dịch có khoá ⇒ không trùng, không nhảy số.
-- =====================================================================

create table if not exists public.doc_counters (
  unit   text not null,   -- KCNTT, BMPPT, BMHTTT, BMKHMT, CĐBP, LCĐ
  kind   text not null,   -- 'vb' văn bản, 'bb' biên bản
  year   int  not null,
  last   int  not null default 0,
  primary key (unit, kind, year)
);
alter table public.doc_counters enable row level security;
revoke all on public.doc_counters from anon, authenticated;
grant select on public.doc_counters to authenticated;
drop policy if exists counters_select on public.doc_counters;
create policy counters_select on public.doc_counters for select to authenticated using (public.me_active());

create or replace function public.next_doc_seq(p_unit text, p_kind text, p_year int) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into doc_counters (unit, kind, year, last) values (p_unit, p_kind, p_year, 1)
  on conflict (unit, kind, year) do update set last = doc_counters.last + 1
  returning last into v;
  return v;
end $$;
revoke all on function public.next_doc_seq(text, text, int) from public, anon, authenticated;

create or replace function public.doc_type_code(p_type text) returns text
language sql immutable as $$
  select case p_type
    when 'Quyết định' then 'QĐ' when 'Kế hoạch' then 'KH' when 'Thông báo' then 'TB' when 'Hướng dẫn' then 'HD'
    when 'Giấy mời' then 'GM' when 'Báo cáo' then 'BC' when 'Tờ trình' then 'TTr' when 'Chương trình' then 'CTr'
    when 'Quy định' then 'QyĐ' when 'Quy chế' then 'QC' when 'Nghị quyết' then 'NQ' when 'Chỉ thị' then 'CT'
    when 'Biên bản' then 'BB' else '' end
$$;

-- Đơn vị ban hành mà người dùng hiện tại được phép cấp số
create or replace function public.can_issue(p_unit text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_admin or case p_unit
      when 'KCNTT'  then is_dean or is_academic_affairs or is_office_assistant
      when 'BMPPT'  then is_head and department = 'PPT'
      when 'BMHTTT' then is_head and department = 'HTTT'
      when 'BMKHMT' then is_head and department = 'KHMT'
      when 'CĐBP'   then is_union_chair
      when 'LCĐ'    then is_youth_secretary
      else false end) from profiles where id = auth.uid()), false)
$$;

-- ---------------------------------------------------------------------
-- VĂN BẢN TỰ SOẠN
-- ---------------------------------------------------------------------
alter table public.documents add column if not exists issuing_unit text;   -- null = văn bản nhận từ nơi khác
alter table public.documents add column if not exists seq int;

create or replace function public.documents_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_year int; v_code text;
begin
  if new.issuing_unit is null or new.issuing_unit = '' then new.issuing_unit := null; return new; end if;
  if tg_op = 'UPDATE' then
    -- số đã cấp thì giữ nguyên
    new.issuing_unit := old.issuing_unit; new.seq := old.seq;
    if old.seq is not null then new.number := old.number; end if;
    return new;
  end if;
  if not public.can_issue(new.issuing_unit) then
    raise exception 'Bạn không được cấp số văn bản cho đơn vị %', new.issuing_unit;
  end if;
  v_year := extract(year from coalesce(new.issued_date, (now() at time zone 'Asia/Ho_Chi_Minh')::date))::int;
  perform pg_advisory_xact_lock(hashtext('vb:' || new.issuing_unit || v_year));
  new.seq := public.next_doc_seq(new.issuing_unit, 'vb', v_year);
  v_code := public.doc_type_code(new.doc_type);
  new.number := lpad(new.seq::text, 2, '0') || '/' || case when v_code = '' then new.issuing_unit else v_code || '-' || new.issuing_unit end;
  new.issued_date := coalesce(new.issued_date, (now() at time zone 'Asia/Ho_Chi_Minh')::date);
  new.issuer := case new.issuing_unit
    when 'KCNTT' then 'KHOA CÔNG NGHỆ THÔNG TIN' when 'BMPPT' then 'BỘ MÔN PHƯƠNG PHÁP TIN'
    when 'BMHTTT' then 'BỘ MÔN HỆ THỐNG THÔNG TIN' when 'BMKHMT' then 'BỘ MÔN KHOA HỌC MÁY TÍNH'
    when 'CĐBP' then 'CÔNG ĐOÀN BỘ PHẬN KHOA CÔNG NGHỆ THÔNG TIN' when 'LCĐ' then 'LIÊN CHI ĐOÀN KHOA CÔNG NGHỆ THÔNG TIN'
    else new.issuer end;
  return new;
end $$;
drop trigger if exists documents_number_trg on public.documents;
create trigger documents_number_trg before insert or update on public.documents
  for each row execute function public.documents_number();

-- Xem trước số tiếp theo (không giữ chỗ)
create or replace function public.peek_doc_number(p_unit text, p_type text, p_kind text default 'vb') returns text
language sql stable security definer set search_path = public as $$
  select lpad((coalesce((select last from doc_counters where unit = p_unit and kind = p_kind
                 and year = extract(year from now() at time zone 'Asia/Ho_Chi_Minh')::int), 0) + 1)::text, 2, '0')
         || '/' || case when p_kind = 'bb' then 'BB-' || p_unit
                        when public.doc_type_code(p_type) = '' then p_unit else public.doc_type_code(p_type) || '-' || p_unit end
$$;
revoke all on function public.peek_doc_number(text, text, text) from public, anon;
grant execute on function public.peek_doc_number(text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- BIÊN BẢN: cấp số khi chủ trì chốt
-- ---------------------------------------------------------------------
alter table public.minutes add column if not exists seq int;
alter table public.minutes add column if not exists number text not null default '';

create or replace function public.minute_unit(p_scope text) returns text
language sql immutable as $$
  select case p_scope when 'PPT' then 'BMPPT' when 'HTTT' then 'BMHTTT' when 'KHMT' then 'BMKHMT'
                      when 'union' then 'CĐBP' when 'youth' then 'LCĐ' else 'KCNTT' end
$$;

create or replace function public.minutes_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_year int; v_unit text;
begin
  if tg_op = 'UPDATE' and old.seq is not null then
    new.seq := old.seq; new.number := old.number; return new;
  end if;
  new.seq := null; new.number := '';
  if new.status = 'final' then
    v_unit := public.minute_unit(new.scope);
    v_year := extract(year from new.meeting_at at time zone 'Asia/Ho_Chi_Minh')::int;
    perform pg_advisory_xact_lock(hashtext('bb:' || v_unit || v_year));
    new.seq := public.next_doc_seq(v_unit, 'bb', v_year);
    new.number := lpad(new.seq::text, 2, '0') || '/BB-' || v_unit;
  end if;
  return new;
end $$;
-- tên trigger bắt đầu bằng "minutes_zz" để chạy SAU minutes_touch (Postgres chạy theo thứ tự tên)
drop trigger if exists minutes_zz_number_trg on public.minutes;
create trigger minutes_zz_number_trg before insert or update on public.minutes
  for each row execute function public.minutes_number();

-- Cấp số cho các biên bản đã chốt trước đây (theo thứ tự ngày họp)
alter table public.minutes disable trigger minutes_touch_trg;
alter table public.minutes disable trigger minutes_zz_number_trg;
do $$ declare r record; v_unit text; v_year int; v_seq int; begin
  for r in select id, scope, meeting_at from minutes where status = 'final' and seq is null order by meeting_at, created_at loop
    v_unit := public.minute_unit(r.scope);
    v_year := extract(year from r.meeting_at at time zone 'Asia/Ho_Chi_Minh')::int;
    v_seq := public.next_doc_seq(v_unit, 'bb', v_year);
    update minutes set seq = v_seq, number = lpad(v_seq::text, 2, '0') || '/BB-' || v_unit where id = r.id;
  end loop;
end $$;
alter table public.minutes enable trigger minutes_touch_trg;
alter table public.minutes enable trigger minutes_zz_number_trg;
