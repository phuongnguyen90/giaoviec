-- Xóa toàn bộ dữ liệu mẫu (tiêu đề bắt đầu bằng "[Mẫu]"), giữ nguyên dữ liệu thật
delete from public.tasks where title like '[Mẫu]%' or title like 'Coi thi: [Mẫu]%';
delete from public.documents where summary like '[Mẫu]%';
delete from public.minutes where title like '[Mẫu]%';
delete from public.leave_requests where course like '[Mẫu]%';
