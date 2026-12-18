-- 16. Nhắc lịch: thêm Chấm thi vào nhắc theo ngày / theo tuần
create or replace function public.remind_digest(p_key text, p_kind text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_from date; v_to date; v_out jsonb;
begin
  if p_key is null or p_key <> (select value from app_secrets where name = 'cron') then
    raise exception 'không được phép';
  end if;
  v_from := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1;
  v_to := case when p_kind = 'week' then v_from + 6 else v_from end;
  select coalesce(jsonb_agg(u order by u->>'name'), '[]'::jsonb) into v_out from (
    select jsonb_build_object('email', p.email, 'name', p.full_name, 'items',
             jsonb_agg(jsonb_build_object('title', t.title, 'deadline', t.deadline, 'id', t.id) order by t.deadline)) as u
    from tasks t
    join task_assignees a on a.task_id = t.id and a.done_at is null
    join profiles p on p.id = a.user_id and p.active and coalesce(p.email, '') <> ''
    where t.title ~ '^(Coi thi|Chấm thi|Ra đề|Phản biện đề):'
      and (t.deadline at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
    group by p.id, p.email, p.full_name
  ) s;
  return v_out;
end $$;
revoke all on function public.remind_digest(text, text) from public;
grant execute on function public.remind_digest(text, text) to anon, authenticated;
