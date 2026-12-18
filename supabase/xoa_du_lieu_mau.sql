-- Xóa toàn bộ dữ liệu mẫu (tiêu đề bắt đầu bằng "[Mẫu]"), giữ nguyên dữ liệu thật
delete from public.tasks where title like '[Mẫu]%' or title like 'Coi thi: [Mẫu]%';
delete from public.documents where summary like '[Mẫu]%';
delete from public.minutes where title like '[Mẫu]%';
delete from public.leave_requests where course like '[Mẫu]%';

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
