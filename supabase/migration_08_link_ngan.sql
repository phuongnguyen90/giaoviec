-- =====================================================================
-- MIGRATION 08 — ĐƯỜNG DẪN CÔNG BỐ NGẮN CHO HỘI THẢO + CÔNG BỐ KẾT QUẢ
--   • Mỗi hội thảo có mã ngắn (slug), ví dụ  /h/itedu27
--   • Trang công bố hiện danh sách bài được chấp nhận khi đã đến ngày thông báo kết quả
-- =====================================================================
alter table public.conferences add column if not exists slug text;
create unique index if not exists conferences_slug_idx on public.conferences (lower(slug));

create or replace function public.conf_slug_base(p text) returns text
language sql immutable as $$
  select left(regexp_replace(lower(translate(coalesce(p, ''),
    'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ',
    'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD')),
    '[^a-z0-9]+', '', 'g'), 12)
$$;

create or replace function public.conf_slug_fill() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; cand text; n int := 1;
begin
  if new.slug is not null and btrim(new.slug) <> '' then
    new.slug := lower(regexp_replace(new.slug, '[^a-zA-Z0-9-]+', '', 'g'));
    if new.slug = '' or exists (select 1 from conferences where lower(slug) = new.slug and id <> new.id) then
      raise exception 'Đường dẫn ngắn đã được dùng hoặc không hợp lệ (chỉ chữ không dấu, số, dấu -)';
    end if;
    return new;
  end if;
  -- "ITEdu-PDU 2027" ⇒ "itedu27": bỏ dấu, ký tự đặc biệt, rút năm còn 2 số
  base := public.conf_slug_base(regexp_replace(regexp_replace(coalesce(nullif(new.short_name, ''), new.title), 'PDU|ĐHPVĐ', '', 'gi'), '20(\d\d)', '\1', 'g'));
  if base = '' then base := 'ht'; end if;
  cand := base;
  while exists (select 1 from conferences where lower(slug) = cand and id <> new.id) loop
    n := n + 1; cand := base || n;
  end loop;
  new.slug := cand;
  return new;
end $$;
drop trigger if exists conf_slug_trg on public.conferences;
create trigger conf_slug_trg before insert or update of slug, short_name, title on public.conferences
  for each row execute function public.conf_slug_fill();

update conferences set slug = null where slug is null;   -- sinh mã cho hội thảo đã có

-- conf_save nhận thêm slug (tuỳ chọn)
create or replace function public.conf_set_slug(p_conf uuid, p_slug text) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not public.is_conf_staff(p_conf) then raise exception 'Bạn không phụ trách hội thảo này'; end if;
  update conferences set slug = nullif(btrim(p_slug), '') where id = p_conf returning slug into v;
  return v;
end $$;
revoke all on function public.conf_set_slug(uuid, text) from public, anon;
grant execute on function public.conf_set_slug(uuid, text) to authenticated;

-- Kết quả công bố: bài được chấp nhận, chỉ khi đã đến ngày thông báo kết quả (hoặc hội thảo đã tổ chức)
create or replace function public.conf_public_results(p_conf uuid) returns table (code text, title text, authors text, affiliation text)
language sql stable security definer set search_path = public as $$
  select p.code, p.title,
         regexp_replace(split_part(p.authors, E'\n', 1), '\s*–\s*[^–]*@[^–]*$', '') ||
           case when position(E'\n' in p.authors) > 0 then ' và cộng sự' else '' end,
         p.affiliation
  from papers p join conferences c on c.id = p.conference_id
  where p.conference_id = p_conf and p.status in ('accepted','camera_ready')
    and c.status in ('open','reviewing','done') and (c.status = 'done' or (c.notify_date is not null and now() >= c.notify_date))
  order by p.code
$$;
revoke all on function public.conf_public_results(uuid) from public;
grant execute on function public.conf_public_results(uuid) to anon, authenticated;
