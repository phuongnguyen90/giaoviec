-- =====================================================================
-- DỮ LIỆU MẪU — TRẠNG THÁI CÔNG VIỆC CHO TỪNG NGƯỜI (chạy sau sample_tasks, seed_demo, seed_duyet_mau)
--   1) Lãnh đạo khoa và Trưởng bộ môn: không có việc mẫu nào quá hạn (đã hoàn thành đúng hạn).
--   2) Mỗi giảng viên còn lại có đủ trạng thái: Hoàn thành, Hoàn thành trễ hạn, Quá hạn, Sắp đến hạn,
--      Đang thực hiện, Chờ duyệt kết quả, Bị trả lại.
-- Tệp minh chứng mẫu: /demo/minh-chung/… (thêm ?u=… để mỗi bản ghi có đường dẫn riêng).
-- Chạy lại nhiều lần không sao.
-- =====================================================================
alter table public.task_assignees disable trigger assignee_guard_trg;
alter table public.task_assignees disable trigger ta_review_state_trg;
alter table public.evidences disable trigger evidence_autodone_ins;
alter table public.evidences disable trigger evidence_lock_trg;

do $$
declare
  u_trung uuid := (select id from profiles where email = 'pvtrung@pdu.edu.vn');
  u_hue   uuid := (select id from profiles where email = 'vtnhue@pdu.edu.vn');
  leaders uuid[] := array(select id from profiles where active and (is_dean or is_head));
  staff   uuid[] := array(select id from profiles where active and not is_external order by full_name);
  d timestamptz := date_trunc('hour', now());
  t uuid; u uuid;
  titles text[] := array[
    '[Mẫu] Nộp báo cáo tổng kết công tác cố vấn học tập học kỳ I',
    '[Mẫu] Cập nhật hồ sơ giảng dạy (lịch trình, điểm danh) trên hệ thống',
    '[Mẫu] Nộp phiếu tự đánh giá, xếp loại viên chức năm 2026',
    '[Mẫu] Đăng ký lịch dạy bù tuần tới',
    '[Mẫu] Đề xuất học phần tự chọn năm học 2027–2028',
    '[Mẫu] Nộp đề cương slide bài giảng điện tử (cần duyệt)',
    '[Mẫu] Nộp báo cáo hoạt động chuyên môn học kỳ I (cần duyệt)'];
begin
  if u_trung is null then raise exception 'Chưa có tài khoản giảng viên'; end if;
  perform set_config('app.review', '1', true);
  delete from tasks where title = any(titles);

  -- 1) Lãnh đạo khoa, Trưởng bộ môn: hoàn thành đúng hạn mọi việc mẫu đã qua hạn
  insert into evidences (task_id, user_id, path, name, size)
  select a.task_id, a.user_id, 'demo/minh-chung/MinhChung_TieuChuan_1.docx?t=' || a.task_id || '&u=' || a.user_id, 'MinhChung_TieuChuan_1.docx', 37315
    from task_assignees a join tasks x on x.id = a.task_id
   where a.user_id = any(leaders) and x.title like '%[Mẫu]%' and a.done_at is null and x.requires_evidence
     and coalesce(a.extended_deadline, x.deadline) < now()
     and not exists (select 1 from evidences e where e.task_id = a.task_id and e.user_id = a.user_id);
  update task_assignees a set done_at = least(coalesce(a.extended_deadline, x.deadline) - interval '5 hour', now() - interval '1 hour'),
         review_status = case when x.requires_approval then 'approved' else a.review_status end,
         reviewed_at = case when x.requires_approval then now() - interval '30 minute' else a.reviewed_at end,
         reviewed_by = case when x.requires_approval then x.created_by else a.reviewed_by end,
         review_note = case when x.requires_approval then 'Đạt.' else a.review_note end
    from tasks x
   where x.id = a.task_id and a.user_id = any(leaders) and x.title like '%[Mẫu]%' and a.done_at is null
     and coalesce(a.extended_deadline, x.deadline) < now();
  -- lãnh đạo bị trả lại / hoàn thành trễ ở việc mẫu ⇒ đúng hạn, đã duyệt
  update task_assignees a set done_at = least(coalesce(a.extended_deadline, x.deadline) - interval '5 hour', a.done_at)
    from tasks x
   where x.id = a.task_id and a.user_id = any(leaders) and x.title like '%[Mẫu]%' and a.done_at > coalesce(a.extended_deadline, x.deadline);
  update task_assignees a set review_status = 'approved', done_at = coalesce(a.done_at, now() - interval '2 hour'),
         review_note = 'Đạt.', reviewed_at = now(), reviewed_by = x.created_by
    from tasks x
   where x.id = a.task_id and a.user_id = any(leaders) and x.requires_approval and x.title like '%[Mẫu]%' and a.review_status = 'returned';

  -- 2) Bộ việc mẫu giao cho toàn khoa, mỗi giảng viên có đủ trạng thái
  -- Hoàn thành đúng hạn
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values (titles[1], 'Nộp báo cáo theo mẫu của Phòng Công tác sinh viên.', d - interval '6 day', false, 'dean', u_hue, d - interval '14 day') returning id into t;
  insert into task_assignees (task_id, user_id, done_at, note)
  select t, x, d - interval '7 day' - (row_number() over () || ' hour')::interval, '' from unnest(staff) x where x <> u_hue;

  -- Hoàn thành trễ hạn (lãnh đạo: đúng hạn)
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values (titles[2], 'Cập nhật đầy đủ lịch trình giảng dạy và điểm danh các lớp học kỳ I.', d - interval '4 day', false, 'dean', u_trung, d - interval '12 day') returning id into t;
  insert into task_assignees (task_id, user_id, done_at)
  select t, x, case when x = any(leaders) then d - interval '5 day' else d - interval '2 day' end from unnest(staff) x where x <> u_trung;

  -- Quá hạn chưa xong (lãnh đạo: đã xong đúng hạn)
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values (titles[3], 'Nộp phiếu tự đánh giá (bản ký) về Văn phòng Khoa.', d - interval '2 day', false, 'dean', u_hue, d - interval '10 day') returning id into t;
  insert into task_assignees (task_id, user_id, done_at)
  select t, x, case when x = any(leaders) then d - interval '3 day' end from unnest(staff) x where x <> u_hue;

  -- Sắp đến hạn
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values (titles[4], 'Đăng ký lịch dạy bù (nếu có) để Giáo vụ xếp phòng.', d + interval '2 day', false, 'dean', u_trung, d - interval '1 day') returning id into t;
  insert into task_assignees (task_id, user_id, done_at)
  select t, x, case when x = any(leaders) then d - interval '3 hour' end from unnest(staff) x where x <> u_trung;

  -- Đang thực hiện
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at)
  values (titles[5], 'Mỗi giảng viên đề xuất tối đa 2 học phần tự chọn kèm đề cương tóm tắt.', d + interval '14 day', false, 'dean', u_hue, d - interval '2 hour') returning id into t;
  insert into task_assignees (task_id, user_id) select t, x from unnest(staff) x where x <> u_hue;

  -- Chờ duyệt kết quả (lãnh đạo: đã duyệt)
  insert into tasks (title, description, deadline, requires_evidence, requires_approval, assigned_as, created_by, created_at)
  values (titles[6], 'Nộp đề cương slide bài giảng điện tử 1 chương; Lãnh đạo khoa duyệt.', d + interval '5 day', true, true, 'dean', u_trung, d - interval '3 day') returning id into t;
  foreach u in array staff loop
    continue when u = u_trung;
    insert into task_assignees (task_id, user_id, done_at, review_status, reviewed_at, reviewed_by, review_note, note)
    values (t, u, d - interval '6 hour', case when u = any(leaders) then 'approved' else 'pending' end,
            case when u = any(leaders) then d - interval '1 hour' end, case when u = any(leaders) then u_trung end,
            case when u = any(leaders) then 'Đạt.' else '' end, 'Gửi đề cương slide chương 1.');
    insert into evidences (task_id, user_id, path, name, size) values (t, u, 'demo/minh-chung/Slide_BaiGiang_Mau.docx?u=' || u, 'Slide_BaiGiang_Mau.docx', 37000);
  end loop;

  -- Bị trả lại (lãnh đạo: đã duyệt)
  insert into tasks (title, description, deadline, requires_evidence, requires_approval, assigned_as, created_by, created_at)
  values (titles[7], 'Nộp báo cáo hoạt động chuyên môn (dự giờ, sinh hoạt chuyên môn, seminar); Lãnh đạo khoa duyệt.', d + interval '7 day', true, true, 'dean', u_hue, d - interval '5 day') returning id into t;
  foreach u in array staff loop
    continue when u = u_hue;
    insert into task_assignees (task_id, user_id, done_at, review_status, reviewed_at, reviewed_by, review_note, return_count)
    values (t, u, case when u = any(leaders) then d - interval '2 day' end, case when u = any(leaders) then 'approved' else 'returned' end,
            d - interval '20 hour', u_hue,
            case when u = any(leaders) then 'Đạt.' else 'Thiếu minh chứng dự giờ (biên bản dự giờ có chữ ký); bổ sung và nộp lại.' end,
            case when u = any(leaders) then 0 else 1 end);
    insert into evidences (task_id, user_id, path, name, size) values (t, u, 'demo/minh-chung/MinhChung_HoatDongChuyenMon_Mau.docx?u=' || u, 'MinhChung_HoatDongChuyenMon_Mau.docx', 37000);
  end loop;
end $$;

alter table public.task_assignees enable trigger assignee_guard_trg;
alter table public.task_assignees enable trigger ta_review_state_trg;
alter table public.evidences enable trigger evidence_autodone_ins;
alter table public.evidences enable trigger evidence_lock_trg;
