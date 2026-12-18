-- 20. Cho phép dòng không cần phân cán bộ (ví dụ thi trắc nghiệm trên máy, máy tự chấm): need = 0
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.exam_sessions'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%need%';
  if c is not null then execute format('alter table public.exam_sessions drop constraint %I', c); end if;
end $$;
alter table public.exam_sessions add constraint exam_sessions_need_chk check (need between 0 and 60);
