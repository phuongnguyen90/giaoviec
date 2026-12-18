-- =====================================================================
-- DỮ LIỆU MẪU ĐỂ HÌNH DUNG TOÀN HỆ THỐNG (mọi tiêu đề bắt đầu bằng "[Mẫu]")
-- Chạy sau sample_tasks.sql (12 việc mẫu). Chạy lại sẽ thay mẫu cũ bằng mẫu mới. Xóa hẳn: xoa_du_lieu_mau.sql
-- =====================================================================
do $$
declare
  p record;
  u_trung uuid := (select id from profiles where email = 'pvtrung@pdu.edu.vn');
  u_hue   uuid := (select id from profiles where email = 'vtnhue@pdu.edu.vn');
  u_bao   uuid := (select id from profiles where email = 'pkbao@pdu.edu.vn');
  u_toan  uuid := (select id from profiles where email = 'nvtoan@pdu.edu.vn');
  u_viet  uuid := (select id from profiles where email = 'ntviet@pdu.edu.vn');
  u_van   uuid := (select id from profiles where email = 'dtxvan@pdu.edu.vn');
  u_thuong uuid := (select id from profiles where email = 'ptmthuong@pdu.edu.vn');
  u_pu    uuid := (select id from profiles where email = 'nthphuong@pdu.edu.vn');
  u_anh   uuid := (select id from profiles where email = 'nanh@pdu.edu.vn');
  u_quynh uuid := (select id from profiles where email = 'nttquynh@pdu.edu.vn');
  u_lan   uuid := (select id from profiles where email = 'vdlan@pdu.edu.vn');
  u_mau   uuid := (select id from profiles where email = 'ltmau@pdu.edu.vn');
  u_nhan  uuid := (select id from profiles where email = 'ntrinhan@pdu.edu.vn');
  u_thanh uuid := (select id from profiles where email = 'bcthanh@pdu.edu.vn');
  u_tho   uuid := (select id from profiles where email = 'pvtho@pdu.edu.vn');
  u_trang uuid := (select id from profiles where email = 'ntttrang@pdu.edu.vn');
  everyone uuid[] := array(select id from profiles where active order by full_name);
  ppt uuid[] := array(select id from profiles where active and department = 'PPT');
  khmt uuid[] := array(select id from profiles where active and department = 'KHMT');
  httt uuid[] := array(select id from profiles where active and department = 'HTTT');
  d_exam uuid; d_task uuid; t uuid; d date := current_date;
begin
  if u_trung is null then raise exception 'Chưa có tài khoản giảng viên'; end if;

  -- Dọn mẫu cũ (giữ nguyên dữ liệu thật)
  delete from tasks where document_id in (select id from documents where summary like '[Mẫu]%');
  delete from extension_requests where task_id in (select id from tasks where title like '[Mẫu]%');
  update task_assignees set extended_deadline = null where task_id in (select id from tasks where title like '[Mẫu]%');
  delete from documents where summary like '[Mẫu]%';
  delete from minutes where title like '[Mẫu]%';
  delete from leave_requests where course like '[Mẫu]%';

  -- ================= VĂN BẢN =================
  insert into documents (doc_type, number, issued_date, issuer, summary, excerpt, external_url, audience, recipients, require_ack, due_date, created_by, created_at) values
  ('Thông báo', '1520/TB-ĐHPVĐ', d - 2, 'TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Lịch nghỉ Tết Nguyên đán Bính Ngọ năm 2027',
   'Cán bộ, giảng viên nghỉ Tết từ ngày 10/02/2027 đến hết ngày 21/02/2027 (tức 24 tháng Chạp đến hết mùng 5 Tết)...', 'https://pdu.edu.vn', '{all}', everyone, true, null, u_thuong, now() - interval '2 day'),
  ('Công văn', '1498/ĐHPVĐ-ĐT', d - 5, 'TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Triển khai đánh giá học phần theo chuẩn đầu ra học kỳ I năm học 2026–2027',
   'Phòng Đào tạo đề nghị các Khoa triển khai đánh giá học phần theo ma trận CLO–PLO...', 'https://pdu.edu.vn', '{all}', everyone, false, d + 10, u_hue, now() - interval '5 day'),
  ('Quyết định', '845/QĐ-ĐHPVĐ', d - 9, 'TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Thành lập Hội đồng xét duyệt đề tài NCKH cấp trường năm 2027',
   'Điều 1. Thành lập Hội đồng xét duyệt đề tài nghiên cứu khoa học cấp trường năm 2027 gồm các ông/bà có tên sau...', 'https://pdu.edu.vn', '{all}', everyone, false, null, u_trung, now() - interval '9 day'),
  ('Kế hoạch', '112/KH-CĐ', d - 12, 'CÔNG ĐOÀN TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Kế hoạch tổ chức Hội thao chào mừng năm mới 2027',
   'Nhằm tạo không khí vui tươi, đoàn kết...', 'https://pdu.edu.vn', '{union}', everyone, false, d + 3, u_van, now() - interval '12 day'),
  ('Hướng dẫn', '30/HD-ĐTN', d - 15, 'ĐOÀN TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Hướng dẫn đánh giá, xếp loại đoàn viên năm 2026',
   'Căn cứ Điều lệ Đoàn TNCS Hồ Chí Minh...', 'https://pdu.edu.vn', '{youth}', ppt, true, d + 7, u_viet, now() - interval '15 day'),
  ('Thông báo', '77/TB-K.CNTT', d - 20, 'KHOA CÔNG NGHỆ THÔNG TIN', '[Mẫu] Lịch sinh hoạt chuyên môn các bộ môn tháng 12/2026',
   'Các bộ môn tổ chức sinh hoạt chuyên môn vào chiều thứ Năm tuần thứ hai...', 'https://pdu.edu.vn', '{all}', everyone, false, null, u_hue, now() - interval '20 day');

  -- Văn bản kèm giao việc
  insert into documents (doc_type, number, issued_date, issuer, summary, excerpt, external_url, audience, recipients, require_ack, due_date, created_by, created_at)
  values ('Công văn', '1533/ĐHPVĐ-KT&ĐBCL', d - 1, 'TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Rà soát, cập nhật đề cương chi tiết học phần năm học 2026–2027',
   'Phòng Khảo thí và Đảm bảo chất lượng đề nghị giảng viên rà soát đề cương chi tiết...', 'https://pdu.edu.vn', '{all}', everyone, false, d + 6, u_trung, now() - interval '1 day')
  returning id into d_task;
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, created_at, document_id, report_mode)
  values ('[Mẫu] Rà soát, cập nhật đề cương chi tiết học phần năm học 2026–2027',
          'Thực hiện theo Công văn số 1533/ĐHPVĐ-KT&ĐBCL. Nộp đề cương đã cập nhật (bản Word).', (d + 6) + time '17:00', true, 'dean', u_trung, now() - interval '1 day', d_task, 'all')
  returning id into t;
  insert into task_assignees (task_id, user_id, done_at, note)
  select t, u, case when i % 5 = 0 then now() - interval '3 hour' end, case when i % 5 = 0 then 'Đã cập nhật 3 học phần' else '' end
  from unnest(everyone) with ordinality x(u, i);

  -- Lịch coi thi: mỗi buổi một việc giao cho đúng cán bộ coi thi
  insert into documents (doc_type, number, issued_date, issuer, summary, excerpt, external_url, audience, recipients, require_ack, created_by, created_at)
  values ('Thông báo', '1540/TB-ĐHPVĐ', d, 'TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', '[Mẫu] Lịch coi thi kết thúc học phần học kỳ I năm học 2026–2027 (đợt 1)',
   'Lịch coi thi kết thúc học phần...', 'https://pdu.edu.vn', '{exam}',
   array[u_pu, u_anh, u_toan, u_trang, u_lan, u_mau, u_nhan, u_tho, u_quynh, u_thanh], false, u_bao, now())
  returning id into d_exam;
  insert into tasks (title, description, deadline, requires_evidence, assigned_as, created_by, document_id, report_mode) values
   ('Coi thi: [Mẫu] Toán rời rạc – D24TH01 – P.A2.301 – ' || to_char(d + 2, 'DD/MM/YYYY') || ' 07:30', 'Coi thi lúc 07:30, phòng A2.301.', (d + 2) + time '09:30', false, 'academic', u_bao, d_exam, 'none'),
   ('Coi thi: [Mẫu] Cấu trúc dữ liệu – D24TH02 – P.A2.302 – ' || to_char(d + 2, 'DD/MM/YYYY') || ' 09:30', 'Coi thi lúc 09:30, phòng A2.302.', (d + 2) + time '11:30', false, 'academic', u_bao, d_exam, 'none'),
   ('Coi thi: [Mẫu] Lập trình Scratch – D25GDTH – P.B1.101 – ' || to_char(d + 3, 'DD/MM/YYYY') || ' 13:00', 'Coi thi lúc 13:00, phòng B1.101.', (d + 3) + time '15:00', false, 'academic', u_bao, d_exam, 'none'),
   ('Coi thi: [Mẫu] Cơ sở dữ liệu – D23TH01 – P.A1.201 – ' || to_char(d + 5, 'DD/MM/YYYY') || ' 07:30', 'Coi thi lúc 07:30, phòng A1.201.', (d + 5) + time '09:30', false, 'academic', u_bao, d_exam, 'none'),
   ('Coi thi: [Mẫu] Mạng máy tính – D23TH02 – P.A1.202 – ' || to_char(d + 9, 'DD/MM/YYYY') || ' 15:00', 'Coi thi lúc 15:00, phòng A1.202.', (d + 9) + time '17:00', false, 'academic', u_bao, d_exam, 'none');
  insert into task_assignees (task_id, user_id)
  select x.id, u from tasks x, lateral (select unnest(case
      when x.title like '%Toán rời rạc%' then array[u_pu, u_anh]
      when x.title like '%Cấu trúc%' then array[u_toan, u_trang]
      when x.title like '%Scratch%' then array[u_pu, u_quynh]
      when x.title like '%Cơ sở dữ liệu%' then array[u_lan, u_mau]
      else array[u_nhan, u_tho, u_thanh] end) u) z
  where x.document_id = d_exam;

  -- Đã đọc văn bản
  insert into document_reads (document_id, user_id, read_at, acknowledged_at)
  select dd.id, u, now() - interval '1 hour', case when dd.require_ack and i % 2 = 0 then now() - interval '30 minute' end
  from documents dd, unnest(dd.recipients) with ordinality r(u, i)
  where dd.summary like '[Mẫu]%' and i % 3 <> 0 and u <> u_pu
  on conflict do nothing;

  -- ================= GIA HẠN =================
  update task_assignees set extended_deadline = now() + interval '2 day'
   where task_id in (select id from tasks where title like '[Mẫu] Cập nhật lý lịch khoa học%') and user_id = u_quynh;
  insert into extension_requests (task_id, user_id, requested_deadline, reason)
  select id, u_anh, now() + interval '3 day', 'Đang chờ số liệu từ Phòng Đào tạo, xin thêm 3 ngày'
    from tasks where title like '[Mẫu] Nộp minh chứng tự đánh giá%' and exists (select 1 from task_assignees a where a.task_id = tasks.id and a.user_id = u_anh and a.done_at is null);
  insert into extension_requests (task_id, user_id, requested_deadline, reason)
  select id, a.user_id, now() + interval '2 day', 'Bận coi thi, xin lùi hạn 2 ngày'
    from tasks join task_assignees a on a.task_id = tasks.id
   where title like '[Mẫu] Nộp bảng điểm quá trình%' and a.done_at is null limit 2;

  -- ================= NGHỈ DẠY – DẠY BÙ =================
  insert into leave_requests (user_id, department, course, class_name, leave_date, periods, room, reason, makeup_date, makeup_periods, makeup_room,
                              status, reviewed_by, reviewed_at, review_note, makeup_status, academic_seen_at, academic_note, created_at) values
  (u_pu, 'PPT', '[Mẫu] Lập trình Scratch', 'D25GDTH', d + 3, '1-3', 'B1.101', 'Bảo vệ chuyên đề nghiên cứu sinh tại Đà Nẵng', d + 10, '1-3', 'B1.101',
   'pending', null, null, '', 'scheduled', null, '', now() - interval '3 hour'),
  (u_quynh, 'PPT', '[Mẫu] Phương pháp dạy học Tin học', 'D24GDTH', d + 1, '4-5', 'A2.105', 'Đi học bồi dưỡng chuyên môn', null, '', '',
   'pending', null, null, '', 'unscheduled', null, '', now() - interval '1 day'),
  (u_nhan, 'KHMT', '[Mẫu] Trí tuệ nhân tạo', 'D23TH01', d - 2, '1-3', 'A1.301', 'Ốm, có giấy khám bệnh', null, '', '',
   'approved', u_toan, now() - interval '3 day', 'Đồng ý, đề nghị xếp lịch bù sớm', 'unscheduled', null, '', now() - interval '4 day'),
  (u_thanh, 'KHMT', '[Mẫu] Lập trình Python', 'D24TH02', d - 6, '6-8', 'Phòng máy 3', 'Tham gia hội thảo khoa học', d + 4, '6-8', 'Phòng máy 3',
   'approved', u_toan, now() - interval '8 day', '', 'scheduled', now() - interval '7 day', 'Đã báo phòng máy', now() - interval '9 day'),
  (u_lan, 'HTTT', '[Mẫu] Hệ quản trị cơ sở dữ liệu', 'D23TH02', d - 14, '1-2', 'A1.202', 'Công tác coi thi tuyển sinh', d - 7, '1-2', 'A1.202',
   'approved', u_bao, now() - interval '16 day', '', 'done', now() - interval '15 day', 'Đã dạy bù đủ 2 tiết', now() - interval '17 day'),
  (u_bao, 'HTTT', '[Mẫu] Phân tích thiết kế hệ thống', 'D22TH01', d + 2, '1-3', 'A2.201', 'Họp Hội đồng Trường', d + 9, '1-3', 'A2.201',
   'pending', null, null, '', 'scheduled', null, '', now() - interval '5 hour'),
  (u_tho, 'KHMT', '[Mẫu] Kiến trúc máy tính', 'D24TH01', d - 9, '4-5', 'A1.105', 'Việc gia đình', null, '', '',
   'rejected', u_toan, now() - interval '10 day', 'Trùng lịch kiểm tra giữa kỳ, đề nghị đổi buổi', 'unscheduled', null, '', now() - interval '11 day'),
  (u_anh, 'PPT', '[Mẫu] Đồ họa ứng dụng', 'D24GDTH', d - 4, '1-2', 'Phòng máy 1', 'Đi công tác', d - 1, '1-2', 'Phòng máy 1',
   'approved', u_viet, now() - interval '6 day', '', 'not_required', now() - interval '5 day', 'Học phần đã đủ giờ, không cần bù', now() - interval '7 day');

  -- ================= CUỘC HỌP & BIÊN BẢN =================
  insert into minutes (scope, meeting_type, title, meeting_at, ended_at, location, chair, secretary, chair_id, secretary_id, attendees, guests, absent,
                       agenda, content, conclusions, status, created_by, created_at) values
  ('khoa', 'Họp định kỳ', '[Mẫu] Họp Khoa tháng 12/2026 — tổng kết học kỳ I, triển khai kế hoạch học kỳ II',
   date_trunc('day', now()) - interval '6 day' + interval '14 hour', date_trunc('day', now()) - interval '6 day' + interval '16 hour 30 minute',
   'Phòng họp Khoa CNTT', 'Phạm Văn Trung', 'Nguyễn Thị Hoàng Phương', u_trung, u_pu, everyone, 'Đại diện Phòng Đào tạo', 'Bùi Công Thành (công tác)',
   E'1. Đánh giá kết quả công tác tháng 11 và học kỳ I.\n2. Triển khai kế hoạch học kỳ II năm học 2026–2027.\n3. Công tác kiểm định chương trình đào tạo.\n4. Ý kiến khác.',
   E'1. Trưởng khoa báo cáo kết quả: hoàn thành 100% khối lượng giảng dạy học kỳ I; 4 bài báo khoa học được chấp nhận đăng; 2 đề tài cấp trường nghiệm thu đúng hạn.\n\n2. Phó trưởng khoa triển khai kế hoạch học kỳ II: các bộ môn hoàn thiện phân công giảng dạy trước 25/12; cập nhật đề cương theo mẫu mới của Phòng Khảo thí.\n\n3. Về kiểm định: Khoa phân công các bộ môn phụ trách tiêu chuẩn 1–11, nộp minh chứng đã mã hóa trước 15/01/2027.\n\n4. Ý kiến thảo luận:\n- ThS. Nguyễn Văn Toán đề nghị bổ sung phòng máy cho học phần Trí tuệ nhân tạo.\n- ThS. Đinh Thị Xuân Vạn thông báo kế hoạch Hội thao Công đoàn.\n- ThS. Phạm Khánh Bảo nhắc lịch nộp điểm quá trình.',
   E'1. Các bộ môn hoàn thành phân công giảng dạy học kỳ II trước 25/12/2026.\n2. Giảng viên cập nhật đề cương chi tiết theo mẫu mới, nộp về Giáo vụ khoa trước 31/12/2026.\n3. Nhóm kiểm định nộp minh chứng trước 15/01/2027; Trưởng bộ môn chịu trách nhiệm đôn đốc.\n4. Văn phòng Khoa đề xuất Nhà trường bổ sung 20 máy tính cho phòng máy 3.',
   'final', u_trung, now() - interval '6 day'),
  ('KHMT', 'Sinh hoạt chuyên môn', '[Mẫu] Sinh hoạt chuyên môn Bộ môn Khoa học máy tính — đổi mới đánh giá học phần',
   date_trunc('day', now()) - interval '12 day' + interval '14 hour', date_trunc('day', now()) - interval '12 day' + interval '16 hour',
   'Phòng A2.201', 'Nguyễn Văn Toán', 'Nguyễn Thị Thùy Trang', u_toan, u_trang, khmt, '', '',
   E'1. Trao đổi phương pháp đánh giá theo CLO.\n2. Phân công rà soát ngân hàng câu hỏi.',
   E'Trưởng bộ môn trình bày đề xuất áp dụng rubric cho các bài tập lớn. Các thành viên thống nhất thử nghiệm ở 3 học phần: Trí tuệ nhân tạo, Lập trình Python, Cấu trúc dữ liệu. ThS. Phạm Văn Tho chia sẻ kinh nghiệm dùng hệ thống chấm tự động.',
   E'1. Áp dụng rubric cho 3 học phần thí điểm từ học kỳ II.\n2. Mỗi giảng viên rà soát tối thiểu 50 câu hỏi trong ngân hàng đề trước 10/01/2027.',
   'final', u_toan, now() - interval '12 day'),
  ('union', 'Hội nghị', '[Mẫu] Hội nghị Công đoàn bộ phận Khoa CNTT năm 2026',
   date_trunc('day', now()) - interval '30 day' + interval '15 hour', date_trunc('day', now()) - interval '30 day' + interval '17 hour',
   'Hội trường B', 'Đinh Thị Xuân Vạn', 'Võ Đức Lân', u_van, u_lan, everyone, '', '',
   E'1. Báo cáo hoạt động Công đoàn năm 2026.\n2. Phương hướng năm 2027.',
   E'Chủ tịch Công đoàn báo cáo các hoạt động: thăm hỏi 6 trường hợp ốm đau, tổ chức tham quan hè, hỗ trợ con công đoàn viên học giỏi. Hội nghị thảo luận và thống nhất phương hướng năm 2027.',
   E'Thông qua báo cáo năm 2026 và phương hướng năm 2027 với 100% đại biểu tán thành.',
   'final', u_van, now() - interval '30 day'),
  ('PPT', 'Họp định kỳ', '[Mẫu] Họp Bộ môn Phương pháp tin — chuẩn bị hội thảo dạy học Tin học phổ thông',
   date_trunc('day', now()) - interval '1 day' + interval '9 hour', null,
   'Phòng A2.105', 'Nguyễn Thành Việt', 'Nguyễn Thị Hoàng Phương', u_viet, u_pu, ppt, '', '',
   E'1. Kế hoạch hội thảo dạy học Tin học phổ thông.\n2. Phân công viết bài tham luận.',
   E'Trưởng bộ môn giới thiệu kế hoạch tổ chức hội thảo vào tháng 3/2027...',
   '', 'draft', u_viet, now() - interval '1 day'),
  ('khoa', 'Họp đột xuất', '[Mẫu] Họp Khoa triển khai công tác tuyển sinh năm 2027',
   date_trunc('day', now()) + interval '3 day' + interval '14 hour', null,
   'Phòng họp Khoa CNTT', 'Võ Thị Ngọc Huệ', 'Phạm Thị Minh Thương', u_hue, u_thuong, everyone, '', '',
   E'1. Chỉ tiêu tuyển sinh 2027.\n2. Phân công tư vấn tuyển sinh tại các trường THPT.', '', '', 'scheduled', u_hue, now());
end $$;
