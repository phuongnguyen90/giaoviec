-- =====================================================================
-- DỮ LIỆU MẪU — DUYỆT KẾT QUẢ (chạy sau migration_07 và sample_tasks.sql)
-- Bật "Cần duyệt kết quả" cho 2 việc mẫu có minh chứng, tạo đủ trạng thái:
-- Đạt, Chờ duyệt, Nộp lại sau khi bị trả lại, Bị trả lại. Tệp minh chứng mẫu nằm tại /demo/minh-chung/.
-- =====================================================================
do $$
declare t1 uuid; t2 uuid; r record; files text[] := array['Toan-roi-rac','Cau-truc-du-lieu','Lap-trinh-Python','Co-so-du-lieu','Mang-may-tinh','Do-hoa-ung-dung'];
begin
  perform set_config('app.review', '1', true);
  select id into t1 from tasks where title = '[Mẫu] Ra đề thi và đáp án kết thúc học phần đợt 1';
  select id into t2 from tasks where title = '[Mẫu] Nộp minh chứng tự đánh giá chương trình đào tạo ngành Công nghệ thông tin';
  if t1 is null or t2 is null then raise exception 'Chưa có việc mẫu — chạy sample_tasks.sql trước'; end if;
  update tasks set requires_approval = true, requires_evidence = true where id in (t1, t2);
  delete from evidences where task_id in (t1, t2) and path like 'demo/%';
  update task_assignees set done_at = null, review_status = null, reviewed_at = null, reviewed_by = null, review_note = '', return_count = 0
   where task_id in (t1, t2);

  -- Việc 1: Ra đề thi (6 người)
  for r in select a.user_id, row_number() over (order by p.full_name) n from task_assignees a join profiles p on p.id = a.user_id where a.task_id = t1 loop
    if r.n <= 4 then
      insert into evidences (task_id, user_id, path, name, size)
      values (t1, r.user_id, 'demo/minh-chung/DeThi_DapAn_' || files[r.n] || '.docx', 'DeThi_DapAn_' || files[r.n] || '.docx', 38000);
    end if;
    if r.n = 1 then
      update task_assignees set done_at = now() - interval '2 day', review_status = 'approved', reviewed_at = now() - interval '1 day',
        reviewed_by = (select created_by from tasks where id = t1), review_note = 'Đề đạt yêu cầu, đáp án rõ ràng.' where task_id = t1 and user_id = r.user_id;
    elsif r.n = 2 then
      update task_assignees set done_at = now() - interval '5 hour', review_status = 'pending', note = 'Em gửi đề và đáp án, có 2 mã đề.' where task_id = t1 and user_id = r.user_id;
    elsif r.n = 3 then
      update task_assignees set done_at = now() - interval '1 hour', review_status = 'pending', return_count = 1,
        review_note = 'Câu 3 vượt chuẩn đầu ra học phần, đề nghị điều chỉnh mức độ.', note = 'Đã điều chỉnh câu 3 theo góp ý.' where task_id = t1 and user_id = r.user_id;
    elsif r.n = 4 then
      update task_assignees set done_at = null, review_status = 'returned', return_count = 1, reviewed_at = now() - interval '3 hour',
        reviewed_by = (select created_by from tasks where id = t1), review_note = 'Thiếu thang điểm chi tiết cho câu 2; bổ sung và nộp lại.' where task_id = t1 and user_id = r.user_id;
    end if;
  end loop;

  -- Việc 2: Minh chứng tự đánh giá
  for r in select a.user_id, row_number() over (order by p.full_name) n from task_assignees a join profiles p on p.id = a.user_id where a.task_id = t2 loop
    if r.n <= 3 then
      insert into evidences (task_id, user_id, path, name, size)
      values (t2, r.user_id, 'demo/minh-chung/MinhChung_TieuChuan_' || r.n || '.docx', 'MinhChung_TieuChuan_' || r.n || '.docx', 36000);
    end if;
    if r.n = 1 then
      update task_assignees set done_at = now() - interval '2 day', review_status = 'pending' where task_id = t2 and user_id = r.user_id;
    elsif r.n = 2 then
      update task_assignees set done_at = null, review_status = 'returned', return_count = 1, reviewed_at = now() - interval '20 hour',
        reviewed_by = (select created_by from tasks where id = t2), review_note = 'Minh chứng chưa mã hoá theo quy định (H1.01.01…).' where task_id = t2 and user_id = r.user_id;
    elsif r.n = 3 then
      update task_assignees set done_at = now() - interval '3 day', review_status = 'approved', reviewed_at = now() - interval '2 day',
        reviewed_by = (select created_by from tasks where id = t2), review_note = 'Đạt.' where task_id = t2 and user_id = r.user_id;
    end if;
  end loop;
end $$;
