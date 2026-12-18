-- =====================================================================
-- MIGRATION 08 — ĐƯỜNG DẪN CÔNG BỐ HỘI THẢO NGẮN GỌN: /ht/<ten-ngan>
--   Tự tạo từ tên viết tắt (hoặc vài từ đầu của tên hội thảo), bỏ dấu tiếng Việt, không trùng.
-- =====================================================================
alter table public.conferences add column if not exists slug text;
create unique index if not exists conferences_slug_key on public.conferences(slug);

create or replace function public.vn_slug(t text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(
    translate(lower(coalesce(t, '')),
      'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ',
      'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'),
    '[^a-z0-9]+', '-', 'g'))
$$;

create or replace function public.conf_slug_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; cand text; n int := 1;
begin
  if tg_op = 'UPDATE' and new.slug is not distinct from old.slug and new.slug is not null then return new; end if;
  if coalesce(new.slug, '') <> '' then
    new.slug := left(public.vn_slug(new.slug), 40);
    if length(new.slug) < 3 then raise exception 'Đường dẫn ngắn cần ít nhất 3 ký tự (chữ không dấu, số, dấu gạch)'; end if;
    if exists (select 1 from conferences where slug = new.slug and id <> new.id) then raise exception 'Đường dẫn "%" đã được dùng cho hội thảo khác', new.slug; end if;
    return new;
  end if;
  base := public.vn_slug(nullif(trim(new.short_name), ''));
  if base = '' then
    -- vài từ đầu của tên hội thảo (bỏ các từ chung)
    base := array_to_string((string_to_array(public.vn_slug(regexp_replace(new.title, '(?i)^\s*(\[mẫu\]\s*)?(hội thảo|seminar)( khoa học)?\s*', '')), '-'))[1:4], '-');
  end if;
  base := left(coalesce(nullif(base, ''), 'hoi-thao'), 36);
  cand := base;
  while exists (select 1 from conferences where slug = cand and id <> new.id) loop
    n := n + 1; cand := base || '-' || n;
  end loop;
  new.slug := cand;
  return new;
end $$;
drop trigger if exists conf_slug_trg on public.conferences;
create trigger conf_slug_trg before insert or update on public.conferences
  for each row execute function public.conf_slug_guard();

-- Đổi đường dẫn ngắn (Ban tổ chức)
create or replace function public.conf_set_slug(p_conf uuid, p_slug text) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not public.is_conf_staff(p_conf) then raise exception 'Bạn không phụ trách hội thảo này'; end if;
  update conferences set slug = nullif(trim(p_slug), '') where id = p_conf returning slug into v;
  return v;
end $$;
revoke all on function public.conf_set_slug(uuid, text) from public, anon;
grant execute on function public.conf_set_slug(uuid, text) to authenticated;

-- Tạo đường dẫn cho các hội thảo đã có
update conferences set slug = null where slug is null;
