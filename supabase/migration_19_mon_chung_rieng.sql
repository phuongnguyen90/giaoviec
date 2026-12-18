-- 19. Lịch coi thi môn chung (Phòng Khảo thí điều động) và môn riêng (Khoa tự tổ chức)
alter table public.exam_sessions add column if not exists kind text not null default 'rieng';
do $$ begin
  alter table public.exam_sessions add constraint exam_sessions_kind_chk check (kind in ('rieng', 'chung'));
exception when duplicate_object then null; end $$;
alter table public.exam_rounds add column if not exists kind text not null default 'rieng';
