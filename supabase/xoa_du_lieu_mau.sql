-- Xóa toàn bộ dữ liệu mẫu (tiêu đề bắt đầu bằng "[Mẫu]"), giữ nguyên dữ liệu thật
delete from public.tasks where title like '[Mẫu]%' or title like 'Coi thi: [Mẫu]%';
delete from public.documents where summary like '[Mẫu]%';
delete from public.minutes where title like '[Mẫu]%';
delete from public.leave_requests where course like '[Mẫu]%';
do $$ begin if to_regclass('public.exam_rounds') is not null then delete from public.exam_rounds where title like '[Mẫu]%'; end if; end $$;

-- Hội thảo mẫu và 2 tài khoản mẫu ngoài khoa
do $$ begin
  if to_regclass('public.conferences') is not null then
    delete from conferences where title like '[Mẫu]%';
    delete from auth.users where email in ('tacgia.mau@example.com', 'phanbien.mau@example.com')
      and not exists (select 1 from papers p join profiles f on f.id = p.author_id where f.email in ('tacgia.mau@example.com', 'phanbien.mau@example.com'))
      and not exists (select 1 from reviews r join profiles f on f.id = r.reviewer_id where f.email in ('tacgia.mau@example.com', 'phanbien.mau@example.com'));
  end if;
end $$;

-- Tính lại bộ đếm số văn bản / biên bản theo dữ liệu còn lại (để số thật bắt đầu đúng thứ tự)
do $$ begin
  if to_regclass('public.doc_counters') is not null then
    delete from doc_counters;
    insert into doc_counters (unit, kind, year, last)
      select public.minute_unit(scope), 'bb', extract(year from meeting_at at time zone 'Asia/Ho_Chi_Minh')::int, max(seq)
        from minutes where seq is not null group by 1, 3
      union all
      select issuing_unit, 'vb', extract(year from issued_date)::int, max(seq)
        from documents where seq is not null group by 1, 3
    on conflict (unit, kind, year) do update set last = excluded.last;
  end if;
end $$;
