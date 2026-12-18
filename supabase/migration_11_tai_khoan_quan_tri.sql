-- =====================================================================
-- MIGRATION 11 — TÀI KHOẢN QUẢN TRỊ RIÊNG
--   • Tạo tài khoản "Quản trị hệ thống" (quantri@congviec-cntt.vercel.app), là tài khoản dịch vụ:
--     không hiện trong danh sách giảng viên, không được giao việc.
--   • Tài khoản chưa có mật khẩu: kích hoạt ở màn hình "Kích hoạt lần đầu" bằng email trên
--     + số di động của ThS. Nguyễn Thị Hoàng Phương, rồi tự đặt mật khẩu.
--   • Tài khoản của ThS. Nguyễn Thị Hoàng Phương thôi quyền quản trị (dùng như giảng viên).
-- =====================================================================
alter table public.profiles add column if not exists is_service boolean not null default false;

do $$
declare v_id uuid; v_email text := 'quantri@congviec-cntt.vercel.app';
begin
  select id into v_id from auth.users where lower(email) = v_email;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Quản trị hệ thống"}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  end if;
  -- xác minh khi kích hoạt bằng số di động của người phụ trách hệ thống (không hiển thị ở đâu)
  insert into staff_roster (email, phone)
  select v_email, phone from staff_roster where email = 'nthphuong@pdu.edu.vn'
  on conflict (email) do nothing;
  update profiles set full_name = 'Quản trị hệ thống', title = '', is_admin = true, active = true, is_service = true,
         is_external = false, department = null, must_change_password = false
   where id = v_id;
  -- tài khoản cá nhân: thôi quyền quản trị
  update profiles set is_admin = false where email = 'nthphuong@pdu.edu.vn';
end $$;

-- Không giao việc cho tài khoản dịch vụ
create or replace function public.no_external_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.user_id and (is_external or is_service)) then
    raise exception 'Không thể giao việc cho tài khoản này';
  end if;
  return new;
end $$;

select email, full_name, is_admin, is_service, active from profiles where is_admin or email = 'nthphuong@pdu.edu.vn';
