-- =====================================================================
-- VIỆC MẪU ĐỂ CHẠY THỬ (tiêu đề bắt đầu bằng "[Mẫu]")
-- Cần chạy sau khi đã có tài khoản giảng viên. Xóa toàn bộ việc mẫu:
--   delete from public.tasks where title like '[Mẫu]%';
-- =====================================================================
do $$
declare
  dean1 uuid := (select id from public.profiles where email = 'pvtrung@pdu.edu.vn');
  dean2 uuid := (select id from public.profiles where email = 'vtnhue@pdu.edu.vn');
  everyone uuid[] := array(select id from public.profiles where active order by full_name);
  n int := coalesce(array_length(array(select id from public.profiles where active), 1), 0);
  t uuid;

begin
  if dean1 is null or dean2 is null or n = 0 then
    raise exception 'Chưa có tài khoản Lãnh đạo khoa — hãy tạo tài khoản trước';
  end if;
  delete from public.tasks where title like '[Mẫu]%';

  -- 1. Sắp đến hạn, cần minh chứng, toàn khoa, đã có vài người xong
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Nộp đề cương chi tiết học phần học kỳ II, năm học 2026–2027',
          'Nộp bản Word theo mẫu mới của Phòng Đào tạo; mỗi giảng viên nộp đề cương các học phần được phân công.',
          date_trunc('day', now()) + interval '2 day 17 hour', true, 'dean', dean1, now() - interval '6 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id, done_at)
  select t, u, case when i % 3 = 0 then now() - interval '1 day' end
  from unnest(everyone) with ordinality as x(u, i);

  -- 2. Đã quá hạn, không cần minh chứng, có người xong đúng hạn, có người trễ, có người chưa làm
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Cập nhật lý lịch khoa học năm 2026 trên hệ thống của Trường',
          'Cập nhật công bố, đề tài, hướng dẫn trong năm 2026.',
          date_trunc('day', now()) - interval '3 day' + interval '17 hour', false, 'dean', dean2, now() - interval '14 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id, done_at)
  select t, u, case when i % 4 in (1, 2) then now() - interval '5 day'
                    when i % 4 = 3 then now() - interval '1 day' end
  from unnest(everyone) with ordinality as x(u, i);

  -- 3. Còn hạn dài, cần minh chứng
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Báo cáo khối lượng nghiên cứu khoa học năm học 2025–2026',
          'Kê khai giờ chuẩn NCKH kèm minh chứng (bài báo, quyết định đề tài, hướng dẫn sinh viên NCKH).',
          date_trunc('day', now()) + interval '12 day 17 hour', true, 'dean', dean1, now() - interval '1 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id)
  select t, u from unnest(everyone) as u;

  -- 4. Một nhóm nhỏ, sắp đến hạn
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Ra đề thi và đáp án kết thúc học phần đợt 1',
          'Nộp đề và đáp án các học phần thi đợt 1 cho Văn phòng Khoa.',
          date_trunc('day', now()) + interval '1 day 11 hour', true, 'dean', dean2, now() - interval '4 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id, done_at)
  select t, u, case when i = 1 then now() - interval '2 hour' end
  from unnest(everyone[1:6]) with ordinality as x(u, i);

  -- 5. Đã hoàn thành toàn bộ
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Tham dự Hội thảo khoa học cấp Khoa năm 2026',
          'Có mặt tại hội trường lúc 7h30.',
          date_trunc('day', now()) - interval '8 day' + interval '7 hour 30 minute', false, 'dean', dean1, now() - interval '20 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id, done_at)
  select t, u, now() - interval '8 day 3 hour' from unnest(everyone) as u;

  -- 6. Còn hạn, nhóm vừa
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Đăng ký đề tài nghiên cứu khoa học cấp trường năm 2027',
          'Nộp phiếu đề xuất theo mẫu M1 (nếu có).',
          date_trunc('day', now()) + interval '20 day 17 hour', false, 'dean', dean2, now() - interval '2 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id, done_at)
  select t, u, case when i = 2 then now() - interval '1 day' end
  from unnest(everyone[7:12]) with ordinality as x(u, i);

  -- 7. Quá hạn, cần minh chứng, nhóm nhỏ
  insert into public.tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values ('[Mẫu] Nộp minh chứng tự đánh giá chương trình đào tạo ngành Công nghệ thông tin',
          'Mỗi người phụ trách một tiêu chuẩn, nộp minh chứng đã mã hóa.',
          date_trunc('day', now()) - interval '1 day' + interval '17 hour', true, 'dean', dean1, now() - interval '10 day')
  returning id into t;
  insert into public.task_assignees (task_id, user_id, done_at)
  select t, u, case when i = 1 then now() - interval '2 day' end
  from unnest(everyone[13:17]) with ordinality as x(u, i);
end $$;
