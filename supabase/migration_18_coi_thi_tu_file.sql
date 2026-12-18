-- 18. Phân coi thi từ file lịch thi: lưu thêm lớp, hình thức thi, thời gian làm bài, số SV, tên chưa nhận ra
alter table public.exam_sessions add column if not exists cls text not null default '';
alter table public.exam_sessions add column if not exists form text not null default '';
alter table public.exam_sessions add column if not exists duration int;
alter table public.exam_sessions add column if not exists students text not null default '';
alter table public.exam_sessions add column if not exists unmatched text[] not null default '{}';
alter table public.exam_rounds add column if not exists source_name text not null default '';
