-- yêu cầu migration_18 (cột lớp, hình thức thi)
-- =====================================================================
-- DỮ LIỆU MẪU — PHÂN LỊCH COI THI (chạy sau migration_17). Chạy lại nhiều lần không sao.
--   Đợt 1 "[Mẫu] … (đợt 2)": 5 ngày thi sắp tới, mỗi ngày 3 phòng thi (2 sáng, 1 chiều vấn đáp), đã phân đều và đã gửi
--     → mỗi người có việc "Coi thi: [Mẫu] …" trong Lịch thi của tôi.
--   Đợt 2 "[Mẫu] … bổ sung": đang soạn, mới phân một phần để thử "Tự phân chỗ trống".
-- =====================================================================
alter table public.task_assignees disable trigger assignee_guard_trg;

do $$
declare
  gv uuid := coalesce((select id from profiles where active and is_academic_affairs and not coalesce(is_service, false) order by full_name limit 1),
                      (select id from profiles where active and is_dean order by full_name limit 1));
  staff uuid[] := array(select id from profiles where active and not is_external and not coalesce(is_service, false) order by full_name);
  n int; k int := 0; r1 uuid; r2 uuid; s record; t uuid; ppl uuid[]; i int; d0 date;
  rooms text[] := array['H101, H102', 'H103, H104', 'H201, H202', 'H203', 'H301, H302'];
  subj text[] := array['Tin học đại cương', 'Cấu trúc dữ liệu và giải thuật', 'Cơ sở dữ liệu', 'Mạng máy tính', 'Lập trình hướng đối tượng',
                       'Toán rời rạc', 'Hệ điều hành', 'Phân tích thiết kế hệ thống', 'Lập trình Web', 'Trí tuệ nhân tạo'];
begin
  n := coalesce(array_length(staff, 1), 0);
  if n = 0 or gv is null then raise notice 'Không có cán bộ để tạo mẫu'; return; end if;

  -- xoá mẫu cũ
  delete from tasks where title like 'Coi thi: [Mẫu]%';
  delete from exam_rounds where title like '[Mẫu]%';

  -- ===== Đợt 1: đã phân & đã gửi =====
  insert into exam_rounds (title, place, note, pool, published_at, created_by)
  values ('[Mẫu] Coi thi học kỳ I năm học 2026-2027 (đợt 2)', 'Nhà H, Khoa CNTT', 'Coi thi 2 ca, mang thẻ CBCT', '{}', now(), gv)
  returning id into r1;

  d0 := current_date + 2;
  for i in 0..4 loop
    d0 := d0 + 1;
    if extract(dow from d0) = 0 then d0 := d0 + 1; end if;   -- bỏ Chủ nhật
    insert into exam_sessions (round_id, exam_date, session, need, subject, room, cls, form, duration)
    values (r1, d0, 'sáng', 2, subj[i * 2 + 1], split_part(rooms[i + 1], ',', 1), (array['DCT26','DCT25AB','DCT24AB','DCT23AB','DST26'])[i + 1], 'Viết', 90),
           (r1, d0, 'sáng', 2, subj[i * 2 + 1], coalesce(nullif(trim(split_part(rooms[i + 1], ',', 2)), ''), 'H105'), (array['DST26','DST25','DST24','DST23','DCT26'])[i + 1], 'Trắc nghiệm', 60),
           (r1, d0, 'chiều', 2, subj[i * 2 + 2], 'H301', (array['DCT25AB','DCT24AB','DST25','DCT23AB','DST24'])[i + 1], 'Vấn đáp', null);
  end loop;

  -- chia đều theo vòng, không trùng người trong cùng buổi
  for s in select * from exam_sessions where round_id = r1 order by exam_date, session desc loop
    ppl := '{}';
    for i in 1..least(s.need, n) loop
      ppl := ppl || staff[(k % n) + 1]; k := k + 1;
    end loop;
    insert into exam_proctors (session_id, user_id) select s.id, unnest(ppl) on conflict do nothing;
    insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
    values (format('Coi thi: [Mẫu] %s – %s – P.%s – buổi %s %s %s%s', s.subject, s.cls, s.room, s.session, to_char(s.exam_date, 'DD/MM/YYYY'), case s.session when 'sáng' then '07:00' else '13:30' end, case when s.form = 'Vấn đáp' then ' (coi + chấm)' else '' end),
            format('[Mẫu] Coi thi học kỳ I năm học 2026-2027 (đợt 2). Coi thi buổi %s ngày %s, có mặt lúc %s tại Nhà H, Khoa CNTT. Coi thi 2 ca, mang thẻ CBCT.',
                   s.session, to_char(s.exam_date, 'DD/MM/YYYY'), case s.session when 'sáng' then '07:00' else '13:30' end),
            ((s.exam_date + case s.session when 'sáng' then time '11:00' else time '17:30' end) at time zone 'Asia/Ho_Chi_Minh'),
            false, 'academic', gv, now() - interval '1 day')
    returning id into t;
    insert into task_assignees (task_id, user_id) select t, unnest(ppl);
    update exam_sessions set task_id = t where id = s.id;
  end loop;

  -- ===== Đợt 2: đang soạn, phân một phần =====
  insert into exam_rounds (title, place, note, created_by)
  values ('[Mẫu] Coi thi bổ sung – thi lại học kỳ I', 'Nhà H, Khoa CNTT', '', gv)
  returning id into r2;
  insert into exam_sessions (round_id, exam_date, session, need, subject, room, cls, form, duration) values
    (r2, current_date + 12, 'sáng', 2, 'Tin học đại cương (thi lại)', 'H101', 'DCT26, DST26', 'Viết', 90),
    (r2, current_date + 12, 'chiều', 2, 'Cơ sở dữ liệu (thi lại)', 'H301', 'DCT25AB', 'Vấn đáp', null),
    (r2, current_date + 13, 'sáng', 2, 'Toán rời rạc (thi lại)', 'H102', 'DCT25AB', 'Viết', 75),
    (r2, current_date + 13, 'chiều', 2, 'Lập trình Scratch (thi lại)', 'H204', 'DST26', 'Thực hành', null);
  insert into exam_proctors (session_id, user_id)
  select id, staff[1] from exam_sessions where round_id = r2 and session = 'sáng' and exam_date = current_date + 12;
end $$;

alter table public.task_assignees enable trigger assignee_guard_trg;

select (select count(*) from exam_rounds where title like '[Mẫu]%') as dot_thi,
       (select count(*) from exam_sessions es join exam_rounds r on r.id = es.round_id where r.title like '[Mẫu]%') as buoi,
       (select count(*) from exam_proctors ep join exam_sessions es on es.id = ep.session_id join exam_rounds r on r.id = es.round_id where r.title like '[Mẫu]%') as luot,
       (select count(*) from tasks where title like 'Coi thi: [Mẫu]%') as viec;
