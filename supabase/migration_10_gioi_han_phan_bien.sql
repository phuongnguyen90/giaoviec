-- =====================================================================
-- MIGRATION 10 — GIỚI HẠN SỐ PHẢN BIỆN
--   • Mỗi vòng chỉ mời đủ số phản biện quy định (không tính người đã từ chối).
--   • Chỉ khi tất cả đã nộp và kết quả chia đều (số "đồng ý" = số "không đồng ý") mới được mời thêm
--     đúng 1 phản biện để quyết định.
--     Đồng ý: Chấp nhận / Chấp nhận, chỉnh sửa nhỏ. Không đồng ý: Chỉnh sửa lớn / Không chấp nhận.
-- =====================================================================
create or replace function public.review_slots(p_paper uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with pp as (select p.*, c.reviewers_per_paper rpp, case when p.status in ('revised','revision') then 2 else 1 end rnd
              from papers p join conferences c on c.id = p.conference_id where p.id = p_paper),
  r as (select r.* from reviews r, pp where r.paper_id = pp.id and r.round = pp.rnd and r.status <> 'declined')
  select jsonb_build_object(
    'round', (select rnd from pp), 'required', (select rpp from pp),
    'active', (select count(*) from r), 'submitted', (select count(*) from r where status = 'submitted'),
    'agree', (select count(*) from r where status = 'submitted' and recommendation in ('accept','minor')),
    'disagree', (select count(*) from r where status = 'submitted' and recommendation in ('major','reject')),
    'tie', (select count(*) from r) >= (select rpp from pp) and (select count(*) from r where status <> 'submitted') = 0
           and (select count(*) from r where recommendation in ('accept','minor')) = (select count(*) from r where recommendation in ('major','reject'))
           and (select count(*) from r) > 0,
    'free', greatest(0, (select rpp from pp) - (select count(*) from r)))
$$;
grant execute on function public.review_slots(uuid) to authenticated;

create or replace function public.review_assign(p_paper uuid, p_reviewer uuid, p_due timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare pp papers; v_round int; v_id uuid; s jsonb; v_rpp int;
begin
  select * into pp from papers where id = p_paper;
  if not found or not public.is_conf_staff(pp.conference_id) then raise exception 'Chỉ chủ trì / thư ký hội thảo được chọn phản biện'; end if;
  if pp.status in ('withdrawn','rejected','accepted','camera_ready') then raise exception 'Bài đã kết thúc quy trình phản biện'; end if;
  if p_reviewer = pp.author_id then raise exception 'Không thể chọn tác giả làm phản biện bài của chính mình'; end if;
  if not exists (select 1 from profiles where id = p_reviewer and (active or is_external)) then raise exception 'Người phản biện không hợp lệ'; end if;
  perform pg_advisory_xact_lock(hashtext('rv:' || p_paper));
  s := public.review_slots(p_paper);
  v_round := (s->>'round')::int; v_rpp := (s->>'required')::int;
  if (s->>'free')::int = 0 then
    if not (s->>'tie')::boolean then
      raise exception 'Bài đã đủ % phản biện. Chỉ mời thêm khi kết quả chia đều (đồng ý = không đồng ý)', v_rpp;
    end if;
    if (s->>'active')::int > v_rpp then raise exception 'Đã mời phản biện bổ sung để quyết định — không mời thêm'; end if;
  end if;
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
  perform public.paper_log(p_paper, 'review_assigned', case when (s->>'free')::int = 0 then 'Bài được gửi thêm phản biện để quyết định (kết quả các phản biện chia đều)'
    else 'Bài được gửi phản biện' end || case when v_round = 2 then ' (vòng 2)' else '' end);
  perform public.paper_log(p_paper, 'review_assigned_detail', 'Phân công phản biện: ' || (select full_name from profiles where id = p_reviewer), true);
  return v_id;
end $$;
