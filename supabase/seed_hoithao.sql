-- =====================================================================
-- DỮ LIỆU MẪU — HỘI THẢO KHOA HỌC (chạy sau migration_04). Chạy lại nhiều lần không sao.
-- Gồm: 1 hội thảo cấp khoa đang nhận bài (8 bài, đủ các trạng thái), 1 seminar cấp bộ môn đã tổ chức,
--      2 tài khoản mẫu ngoài khoa (không đăng nhập được, chỉ để minh hoạ).
-- Tệp mẫu (bài viết, mẫu trình bày, phiếu phản biện) là tệp thật với nội dung tự tạo thử, đặt tại /demo/hoi-thao/ của website.
-- Xoá: delete from conferences where title like '[Mẫu]%';
-- =====================================================================
do $$
declare
  u_trung uuid := (select id from profiles where email = 'pvtrung@pdu.edu.vn');
  u_hue   uuid := (select id from profiles where email = 'vtnhue@pdu.edu.vn');
  u_bao   uuid := (select id from profiles where email = 'pkbao@pdu.edu.vn');
  u_toan  uuid := (select id from profiles where email = 'nvtoan@pdu.edu.vn');
  u_viet  uuid := (select id from profiles where email = 'ntviet@pdu.edu.vn');
  u_pu    uuid := (select id from profiles where email = 'nthphuong@pdu.edu.vn');
  u_anh   uuid := (select id from profiles where email = 'nanh@pdu.edu.vn');
  u_quynh uuid := (select id from profiles where email = 'nttquynh@pdu.edu.vn');
  u_lan   uuid := (select id from profiles where email = 'vdlan@pdu.edu.vn');
  u_mau   uuid := (select id from profiles where email = 'ltmau@pdu.edu.vn');
  u_nhan  uuid := (select id from profiles where email = 'ntrinhan@pdu.edu.vn');
  u_thanh uuid := (select id from profiles where email = 'bcthanh@pdu.edu.vn');
  u_tho   uuid := (select id from profiles where email = 'pvtho@pdu.edu.vn');
  u_trang uuid := (select id from profiles where email = 'ntttrang@pdu.edu.vn');
  x1 uuid; x2 uuid; ca uuid; cb uuid; p uuid; d timestamptz := date_trunc('hour', now());
begin
  if u_trung is null then raise exception 'Chưa có tài khoản giảng viên'; end if;
  delete from conferences where title like '[Mẫu]%';

  -- Tài khoản mẫu ngoài khoa (mật khẩu rỗng ⇒ không đăng nhập được)
  if not exists (select 1 from auth.users where email = 'tacgia.mau@example.com') then
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'tacgia.mau@example.com', '', now(),
      '{"provider":"email","providers":["email"]}', '{"full_name":"Lê Minh Khoa (mẫu)","title":"TS.","affiliation":"Trường Đại học Quy Nhơn","external":true}', now(), now(), '', '', '', '');
  end if;
  if not exists (select 1 from auth.users where email = 'phanbien.mau@example.com') then
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'phanbien.mau@example.com', '', now(),
      '{"provider":"email","providers":["email"]}', '{"full_name":"Trần Quốc Huy (mẫu)","title":"PGS.TS.","affiliation":"Trường Đại học Bách khoa – ĐH Đà Nẵng","external":true}', now(), now(), '', '', '', '');
  end if;
  x1 := (select id from profiles where email = 'tacgia.mau@example.com');
  x2 := (select id from profiles where email = 'phanbien.mau@example.com');

  -- ===== Hội thảo cấp khoa, đang nhận bài =====
  insert into conferences (title, short_name, level, chair_id, secretary_id, status, call_text, topics, venue, held_at,
    submission_deadline, review_deadline, notify_date, final_deadline, reviewers_per_paper, blind, created_by, created_at)
  values ('[Mẫu] Hội thảo khoa học "Công nghệ thông tin và ứng dụng trong giáo dục" năm 2027', 'ITEdu-PDU 2027', 'khoa', u_trung, u_pu, 'open',
E'Nhằm tạo diễn đàn trao đổi kết quả nghiên cứu, kinh nghiệm giảng dạy và ứng dụng công nghệ thông tin trong giáo dục, Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng tổ chức Hội thảo khoa học "Công nghệ thông tin và ứng dụng trong giáo dục" năm 2027.\n\nĐối tượng tham gia: giảng viên, nghiên cứu viên, nghiên cứu sinh, học viên cao học, giáo viên phổ thông và sinh viên trong và ngoài Trường.\n\nYêu cầu bài viết:\n- Bài viết chưa công bố ở bất kỳ ấn phẩm nào; dài từ 6 đến 10 trang khổ A4, trình bày theo mẫu của Ban tổ chức.\n- Hội thảo phản biện kín: tệp bài nộp không ghi tên, đơn vị tác giả.\n- Mỗi bài được 2 phản biện độc lập đánh giá. Bài được chấp nhận được đăng trong kỷ yếu hội thảo có chỉ số ISBN.\n\nTác giả trong Khoa nộp bài bằng tài khoản hệ thống. Tác giả ngoài Khoa đăng ký tài khoản tác giả qua liên kết công bố của hội thảo.\n\nKinh phí: Ban tổ chức không thu phí tham dự và đăng bài.\n\nMọi thông tin xin liên hệ thư ký hội thảo: ThS. Nguyễn Thị Hoàng Phương, Khoa Công nghệ thông tin.',
E'Trí tuệ nhân tạo và khoa học dữ liệu\nHệ thống thông tin và chuyển đổi số\nCông nghệ phần mềm, an toàn thông tin\nCông nghệ giáo dục, phương pháp dạy học Tin học\nỨng dụng công nghệ thông tin trong quản lý giáo dục',
    'Hội trường A, Trường Đại học Phạm Văn Đồng', d + interval '70 day' + interval '1 hour',
    d + interval '20 day', d + interval '35 day', d + interval '45 day', d + interval '55 day', 2, true, u_trung, d - interval '25 day')
  returning id into ca;
  update conferences set template_path = 'demo/hoi-thao/Mau-trinh-bay-bai-viet_ITEdu2027.docx', template_name = 'Mau-trinh-bay-bai-viet_ITEdu2027.docx',
    review_form_path = 'demo/hoi-thao/Phieu-phan-bien_ITEdu2027.docx', review_form_name = 'Phieu-phan-bien_ITEdu2027.docx' where id = ca;

  -- B001 — ngoài khoa — chấp nhận
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, decision_note, decided_by, decided_at, created_at)
  values (ca, 'B001', x1, 'Ứng dụng học sâu nhận dạng chữ viết tay tiếng Việt trong chấm bài trắc nghiệm tự luận ngắn',
    E'TS. Lê Minh Khoa (mẫu) – Trường Đại học Quy Nhơn – tacgia.mau@example.com\nNguyễn Văn An – Trường Đại học Quy Nhơn', 'Trường Đại học Quy Nhơn',
    'Bài báo đề xuất mô hình CNN–BiLSTM–CTC nhận dạng chữ viết tay tiếng Việt trên phiếu trả lời tự luận ngắn, đạt độ chính xác ký tự 96,2% trên tập 12.000 mẫu thu thập tại hai trường THPT.',
    'nhận dạng chữ viết tay, học sâu, CTC, chấm thi', 'accepted', 'Chấp nhận đăng kỷ yếu. Tác giả chỉnh sửa nhỏ theo góp ý phản biện trong bản hoàn chỉnh.', u_trung, d - interval '2 day', d - interval '22 day')
  returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B001_Nhan-dang-chu-viet-tay.pdf', 'B001_Nhan-dang-chu-viet-tay.pdf', 1843200, x1, d - interval '22 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at, recommendation, scores, comments_author, comments_chair, submitted_at) values
    (p, u_toan, u_pu, d - interval '20 day', d - interval '6 day', 'submitted', d - interval '19 day', 'accept', '{"relevance":5,"novelty":4,"quality":4,"presentation":4}',
     E'Bài viết có đóng góp rõ ràng, thực nghiệm đầy đủ.\n1. Bổ sung so sánh với mô hình TrOCR.\n2. Thống nhất ký hiệu trong mục 3.', 'Đề nghị chấp nhận.', d - interval '9 day'),
    (p, x2, u_pu, d - interval '20 day', d - interval '6 day', 'submitted', d - interval '18 day', 'minor', '{"relevance":5,"novelty":4,"quality":3,"presentation":4}',
     E'Kết quả tốt. Đề nghị tác giả:\n- Mô tả rõ quy trình gán nhãn dữ liệu.\n- Bổ sung phân tích lỗi theo loại dấu thanh.', '', d - interval '7 day');
  insert into paper_events (paper_id, at, actor, kind, note, internal) values
    (p, d - interval '22 day', x1, 'submitted', 'Nộp bài', false),
    (p, d - interval '20 day', u_pu, 'review_assigned', 'Bài được gửi phản biện', false),
    (p, d - interval '20 day', u_pu, 'review_assigned_detail', 'Phân công phản biện: Nguyễn Văn Toán, Trần Quốc Huy (mẫu)', true),
    (p, d - interval '9 day', u_toan, 'review_submitted', 'Phản biện nộp kết quả: Nguyễn Văn Toán', true),
    (p, d - interval '7 day', x2, 'review_submitted', 'Phản biện nộp kết quả: Trần Quốc Huy (mẫu)', true),
    (p, d - interval '7 day', x2, 'reviewed', 'Đã có đủ kết quả phản biện', false),
    (p, d - interval '2 day', u_trung, 'decision_accepted', 'Bài được chấp nhận: Chấp nhận đăng kỷ yếu. Tác giả chỉnh sửa nhỏ theo góp ý phản biện trong bản hoàn chỉnh.', false);

  -- B002 — Bảo — đủ phản biện, chờ quyết định
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, created_at)
  values (ca, 'B002', u_bao, 'Xây dựng hệ thống quản lý công việc nội bộ khoa trên nền tảng Supabase và React',
    'ThS. Phạm Khánh Bảo – Khoa CNTT, Trường ĐH Phạm Văn Đồng – pkbao@pdu.edu.vn', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng',
    'Trình bày thiết kế và triển khai hệ thống giao việc, theo dõi minh chứng, cảnh báo hạn chót cho đơn vị cấp khoa với phân quyền dòng dữ liệu (RLS).',
    'chuyển đổi số, quản lý công việc, Supabase, RLS', 'reviewed', d - interval '18 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B002_He-thong-giao-viec.pdf', 'B002_He-thong-giao-viec.pdf', 1210000, u_bao, d - interval '18 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at, recommendation, scores, comments_author, comments_chair, submitted_at) values
    (p, u_hue, u_pu, d - interval '15 day', d + interval '3 day', 'submitted', d - interval '14 day', 'minor', '{"relevance":5,"novelty":3,"quality":4,"presentation":4}',
     'Hệ thống có tính ứng dụng cao. Cần bổ sung số liệu đánh giá sau triển khai (số người dùng, thời gian xử lý việc).', '', d - interval '4 day'),
    (p, x2, u_pu, d - interval '15 day', d + interval '3 day', 'submitted', d - interval '13 day', 'accept', '{"relevance":4,"novelty":3,"quality":4,"presentation":5}',
     'Bài viết rõ ràng, kiến trúc hợp lý.', 'Có thể chấp nhận.', d - interval '1 day');
  insert into paper_events (paper_id, at, actor, kind, note, internal) values
    (p, d - interval '18 day', u_bao, 'submitted', 'Nộp bài', false),
    (p, d - interval '15 day', u_pu, 'review_assigned', 'Bài được gửi phản biện', false),
    (p, d - interval '1 day', x2, 'reviewed', 'Đã có đủ kết quả phản biện', false);

  -- B003 — Quỳnh — đang phản biện (1 đã nộp, 1 đang làm)
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, created_at)
  values (ca, 'B003', u_quynh, 'Dạy học lập trình Scratch theo dự án cho học sinh tiểu học: thiết kế và đánh giá',
    'ThS. Nguyễn Thị Thúy Quỳnh – Khoa CNTT, Trường ĐH Phạm Văn Đồng', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng',
    'Đề xuất tiến trình dạy học dự án với Scratch cho học sinh lớp 4–5, thực nghiệm tại 3 trường tiểu học, đánh giá năng lực tư duy máy tính bằng bộ công cụ Dr. Scratch.',
    'Scratch, dạy học dự án, tư duy máy tính, tiểu học', 'under_review', d - interval '16 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B003_Scratch-du-an.docx', 'B003_Scratch-du-an.docx', 860000, u_quynh, d - interval '16 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at, recommendation, scores, comments_author, submitted_at) values
    (p, u_viet, u_pu, d - interval '12 day', d + interval '5 day', 'submitted', d - interval '11 day', 'minor', '{"relevance":5,"novelty":3,"quality":3,"presentation":4}',
     'Cần mô tả rõ nhóm đối chứng và cách chọn mẫu.', d - interval '3 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at) values
    (p, u_pu, u_trung, d - interval '12 day', d + interval '5 day', 'accepted', d - interval '10 day');
  insert into paper_events (paper_id, at, actor, kind, note, internal) values
    (p, d - interval '16 day', u_quynh, 'submitted', 'Nộp bài', false),
    (p, d - interval '12 day', u_pu, 'review_assigned', 'Bài được gửi phản biện', false);

  -- B004 — Nhân — yêu cầu chỉnh sửa
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, decision_note, decided_by, decided_at, created_at)
  values (ca, 'B004', u_nhan, 'Sử dụng mô hình ngôn ngữ lớn hỗ trợ chấm và nhận xét bài tập lập trình',
    'ThS. Nguyễn Trí Nhân – Khoa CNTT, Trường ĐH Phạm Văn Đồng', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng',
    'Khảo sát khả năng của mô hình ngôn ngữ lớn trong việc chấm điểm và sinh nhận xét cho bài tập lập trình Python nhập môn, so sánh với giảng viên trên 420 bài nộp.',
    'mô hình ngôn ngữ lớn, chấm bài tự động, lập trình', 'revision',
    'Đề nghị tác giả chỉnh sửa theo ý kiến 2 phản biện, nộp bản sửa kèm bảng giải trình trong 10 ngày.', u_trung, d - interval '1 day', d - interval '21 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B004_LLM-cham-bai.pdf', 'B004_LLM-cham-bai.pdf', 990000, u_nhan, d - interval '21 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at, recommendation, scores, comments_author, comments_chair, submitted_at) values
    (p, u_thanh, u_pu, d - interval '19 day', d - interval '5 day', 'submitted', d - interval '18 day', 'major', '{"relevance":5,"novelty":4,"quality":2,"presentation":3}',
     E'1. Thiết kế thực nghiệm chưa kiểm soát yếu tố prompt; cần báo cáo đầy đủ prompt sử dụng.\n2. Cần chỉ số đồng thuận (Cohen kappa) giữa mô hình và giảng viên.\n3. Thảo luận rủi ro về tính công bằng khi chấm.', 'Chủ đề hay nhưng phương pháp còn yếu.', d - interval '6 day'),
    (p, x2, u_pu, d - interval '19 day', d - interval '5 day', 'submitted', d - interval '17 day', 'minor', '{"relevance":5,"novelty":4,"quality":3,"presentation":4}',
     'Bổ sung tài liệu tham khảo cập nhật 2025–2026 về chấm bài tự động.', '', d - interval '5 day');
  insert into paper_events (paper_id, at, actor, kind, note, internal) values
    (p, d - interval '21 day', u_nhan, 'submitted', 'Nộp bài', false),
    (p, d - interval '19 day', u_pu, 'review_assigned', 'Bài được gửi phản biện', false),
    (p, d - interval '5 day', x2, 'reviewed', 'Đã có đủ kết quả phản biện', false),
    (p, d - interval '1 day', u_trung, 'decision_revision', 'Yêu cầu chỉnh sửa: Đề nghị tác giả chỉnh sửa theo ý kiến 2 phản biện, nộp bản sửa kèm bảng giải trình trong 10 ngày.', false);

  -- B005 — Lân — mới nộp, chờ phân công
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, created_at)
  values (ca, 'B005', u_lan, 'Khai phá luật kết hợp trên dữ liệu tuyển sinh hỗ trợ tư vấn chọn ngành',
    'ThS. Võ Đức Lân – Khoa CNTT, Trường ĐH Phạm Văn Đồng', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng',
    'Áp dụng thuật toán FP-Growth trên dữ liệu tuyển sinh 2020–2025 để phát hiện các mẫu tổ hợp môn – ngành học, làm cơ sở tư vấn tuyển sinh.',
    'khai phá dữ liệu, luật kết hợp, tuyển sinh', 'submitted', d - interval '2 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B005_Luat-ket-hop-tuyen-sinh.pdf', 'B005_Luat-ket-hop-tuyen-sinh.pdf', 720000, u_lan, d - interval '2 day');
  insert into paper_events (paper_id, at, actor, kind, note) values (p, d - interval '2 day', u_lan, 'submitted', 'Nộp bài');

  -- B006 — Trang — đang phản biện: 1 chờ nhận lời, 1 từ chối
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, created_at)
  values (ca, 'B006', u_trang, 'Giải pháp xác thực nhẹ cho thiết bị IoT trong phòng học thông minh',
    'ThS. Nguyễn Thị Thùy Trang – Khoa CNTT, Trường ĐH Phạm Văn Đồng', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng',
    'Đề xuất giao thức xác thực dựa trên khóa đối xứng nhẹ cho cảm biến trong phòng học thông minh, phân tích an toàn và chi phí năng lượng.',
    'IoT, xác thực, an toàn thông tin', 'under_review', d - interval '9 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B006_Xac-thuc-IoT.pdf', 'B006_Xac-thuc-IoT.pdf', 650000, u_trang, d - interval '9 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at, comments_chair) values
    (p, u_mau, u_pu, d - interval '6 day', d + interval '10 day', 'declined', d - interval '5 day', 'Trùng lịch coi thi, không đảm bảo thời hạn.'),
    (p, u_tho, u_pu, d - interval '1 day', d + interval '12 day', 'assigned', null, '');
  insert into paper_events (paper_id, at, actor, kind, note, internal) values
    (p, d - interval '9 day', u_trang, 'submitted', 'Nộp bài', false),
    (p, d - interval '6 day', u_pu, 'review_assigned', 'Bài được gửi phản biện', false),
    (p, d - interval '5 day', u_mau, 'review_declined', 'Lê Thị Mẫu từ chối phản biện: Trùng lịch coi thi, không đảm bảo thời hạn.', true);

  -- B007 — Thơ — không chấp nhận
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, decision_note, decided_by, decided_at, created_at)
  values (ca, 'B007', u_tho, 'Tối ưu xếp lịch thi bằng giải thuật di truyền',
    'ThS. Phạm Văn Tho – Khoa CNTT, Trường ĐH Phạm Văn Đồng', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng',
    'Áp dụng giải thuật di truyền cho bài toán xếp lịch thi học kỳ với ràng buộc phòng và cán bộ coi thi.',
    'xếp lịch thi, giải thuật di truyền', 'rejected', 'Nội dung trùng lặp nhiều với công bố trước; khuyến khích tác giả phát triển thêm và gửi đợt sau.', u_trung, d - interval '3 day', d - interval '23 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B007_Xep-lich-thi-GA.pdf', 'B007_Xep-lich-thi-GA.pdf', 540000, u_tho, d - interval '23 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, due_at, status, responded_at, recommendation, scores, comments_author, submitted_at) values
    (p, u_toan, u_pu, d - interval '21 day', d - interval '8 day', 'submitted', d - interval '20 day', 'reject', '{"relevance":4,"novelty":1,"quality":2,"presentation":3}',
     'Phương pháp đã được công bố rộng rãi; bài chưa có điểm mới so với các nghiên cứu trước.', d - interval '10 day'),
    (p, u_viet, u_pu, d - interval '21 day', d - interval '8 day', 'submitted', d - interval '20 day', 'major', '{"relevance":4,"novelty":2,"quality":3,"presentation":3}',
     'Cần so sánh với các phương pháp tô màu đồ thị và quy hoạch nguyên.', d - interval '9 day');
  insert into paper_events (paper_id, at, actor, kind, note) values
    (p, d - interval '23 day', u_tho, 'submitted', 'Nộp bài'),
    (p, d - interval '3 day', u_trung, 'decision_rejected', 'Bài không được chấp nhận: Nội dung trùng lặp nhiều với công bố trước; khuyến khích tác giả phát triển thêm và gửi đợt sau.');

  -- B008 — Ánh — đã rút
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, created_at)
  values (ca, 'B008', u_anh, 'Thiết kế học liệu đa phương tiện cho học phần Đồ họa ứng dụng',
    'ThS. Nguyễn Ánh – Khoa CNTT, Trường ĐH Phạm Văn Đồng', 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng', '', 'học liệu số, đa phương tiện', 'withdrawn', d - interval '14 day') returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/B008_Hoc-lieu-da-phuong-tien.pdf', 'B008_Hoc-lieu-da-phuong-tien.pdf', 400000, u_anh, d - interval '14 day');
  insert into paper_events (paper_id, at, actor, kind, note) values
    (p, d - interval '14 day', u_anh, 'submitted', 'Nộp bài'), (p, d - interval '8 day', u_anh, 'withdrawn', 'Tác giả rút bài để hoàn thiện thêm số liệu');

  -- ===== Seminar cấp bộ môn, đã tổ chức =====
  insert into conferences (title, short_name, level, chair_id, secretary_id, status, call_text, topics, venue, held_at,
    submission_deadline, review_deadline, notify_date, final_deadline, reviewers_per_paper, blind, created_by, created_at)
  values ('[Mẫu] Seminar khoa học Bộ môn Khoa học máy tính — học kỳ I năm học 2026–2027', 'Seminar KHMT HK1', 'KHMT', u_toan, u_trang, 'done',
    E'Bộ môn Khoa học máy tính tổ chức seminar khoa học định kỳ, mỗi giảng viên trình bày một báo cáo chuyên môn.\nBáo cáo được 1 thành viên bộ môn góp ý trước khi trình bày.',
    E'Học máy và ứng dụng\nThuật toán và tối ưu', 'Phòng A2.201', d - interval '20 day', d - interval '45 day', d - interval '30 day', d - interval '28 day', d - interval '22 day', 1, false, u_toan, d - interval '60 day')
  returning id into cb;
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, decided_by, decided_at, created_at)
  values (cb, 'B001', u_thanh, 'Học tăng cường trong điều khiển đèn giao thông', 'ThS. Bùi Công Thành', 'Bộ môn Khoa học máy tính', '', 'học tăng cường', 'camera_ready', u_toan, d - interval '28 day', d - interval '50 day')
  returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values
    (p, 'submission', 'demo/hoi-thao/Seminar_Hoc-tang-cuong.pdf', 'Seminar_Hoc-tang-cuong.pdf', 500000, u_thanh, d - interval '50 day'),
    (p, 'camera_ready', 'demo/hoi-thao/Seminar_Hoc-tang-cuong_final.pdf', 'Seminar_Hoc-tang-cuong_final.pdf', 520000, u_thanh, d - interval '24 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, status, responded_at, recommendation, scores, comments_author, submitted_at) values
    (p, u_nhan, u_trang, d - interval '44 day', 'submitted', d - interval '43 day', 'accept', '{"relevance":5,"novelty":3,"quality":4,"presentation":4}', 'Trình bày tốt.', d - interval '32 day');
  insert into papers (conference_id, code, author_id, title, authors, affiliation, abstract, keywords, status, decided_by, decided_at, created_at)
  values (cb, 'B002', u_trang, 'Phát hiện bất thường trên dữ liệu chuỗi thời gian', 'ThS. Nguyễn Thị Thùy Trang', 'Bộ môn Khoa học máy tính', '', 'chuỗi thời gian', 'accepted', u_toan, d - interval '28 day', d - interval '48 day')
  returning id into p;
  insert into paper_files (paper_id, kind, path, name, size, uploaded_by, created_at) values (p, 'submission', 'demo/hoi-thao/Seminar_Bat-thuong-chuoi-thoi-gian.pdf', 'Seminar_Bat-thuong-chuoi-thoi-gian.pdf', 610000, u_trang, d - interval '48 day');
  insert into reviews (paper_id, reviewer_id, assigned_by, assigned_at, status, responded_at, recommendation, scores, comments_author, submitted_at) values
    (p, u_tho, u_trang, d - interval '44 day', 'submitted', d - interval '43 day', 'minor', '{"relevance":5,"novelty":3,"quality":3,"presentation":4}', 'Bổ sung tập dữ liệu thực nghiệm.', d - interval '31 day');

  -- Phiếu phản biện đã điền (tệp mẫu)
  update reviews r set file_path = 'demo/hoi-thao/' || v.f, file_name = v.f
  from (values ('B001', u_toan, 'Phieu-phan-bien_B001_PB1.docx'), ('B001', x2, 'Phieu-phan-bien_B001_PB2.docx'),
               ('B004', u_thanh, 'Phieu-phan-bien_B004_PB1.docx'), ('B007', u_toan, 'Phieu-phan-bien_B007_PB1.docx')) v(code, uid, f),
       papers p
  where p.conference_id = ca and p.code = v.code and r.paper_id = p.id and r.reviewer_id = v.uid;
end $$;
