# Hệ thống giao việc – Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng

Ứng dụng web giao và theo dõi công việc trong Khoa: React (Vite) + Supabase (CSDL PostgreSQL, đăng nhập, lưu tệp minh chứng) + Vercel (triển khai), mã nguồn quản lý trên GitHub. Toàn bộ dùng gói miễn phí.

## Chức năng

- **Người dùng**: mọi tài khoản là Giảng viên; các chức danh Lãnh đạo khoa, Trưởng bộ môn, Bí thư Liên chi đoàn, Chủ tịch Công đoàn, Quản trị là quyền bổ sung (một người có thể giữ nhiều chức danh).
- **Giao việc** (chỉ người có chức danh): tên việc, mô tả, hạn chót, chọn "giao với tư cách", bắt buộc minh chứng hay không. Gắn thẻ từng người bằng ô tìm tên (gõ có dấu hoặc không dấu), hoặc gắn nhanh theo nhóm: Toàn khoa, BM Phương pháp tin, BM Hệ thống thông tin, BM Khoa học máy tính, Liên chi đoàn, Công đoàn, Các Trưởng bộ môn, Lãnh đạo khoa.
- **Việc của tôi**: danh sách riêng từng người, tab Cần làm / Đã xong / Tôi đã giao; cảnh báo việc quá hạn và sắp đến hạn (≤ 3 ngày).
- **Hoàn thành**: tải minh chứng lên thì hệ thống tự đánh dấu xong; việc không cần minh chứng thì tự tick. Xóa hết minh chứng của việc bắt buộc minh chứng thì tự bỏ tick. Thời điểm hoàn thành lấy theo giờ máy chủ.
- **Bảng việc toàn khoa** (người quản lý): lọc theo trạng thái, bộ môn, người giao, người thực hiện, tìm kiếm; tên người đã xong bị gạch ngang; xem chi tiết, tải minh chứng, sửa/xóa việc mình giao.
- **Thống kê**: theo công việc, theo lượt thực hiện, theo bộ môn, theo người giao, theo từng giảng viên (đúng hạn, trễ hạn, quá hạn, sắp hạn, tỉ lệ hoàn thành); lọc theo khoảng hạn chót và bộ môn; xuất CSV mở bằng Excel.
- **Gia hạn**: người giao việc gia hạn riêng cho từng người; người thực hiện có thể xin gia hạn và chờ duyệt. Trạng thái: Đang thực hiện, Sắp đến hạn, Quá hạn, Hoàn thành, Hoàn thành trễ hạn.
- **Nghỉ dạy – Dạy bù**: giảng viên đăng ký, Trưởng bộ môn duyệt (đơn của Trưởng BM do Lãnh đạo khoa duyệt), Giáo vụ khoa xác nhận và theo dõi dạy bù.
- **Biên bản họp**: soạn trực tuyến theo mẫu, xuất Word/PDF, thống kê theo tháng/quý/năm và cấp họp.
- **Xuất Excel (.xlsx)** ở mọi danh sách, có sẵn bộ lọc.
- **Quản trị**: duyệt tài khoản mới, xếp bộ môn, gán chức danh, đánh dấu thành viên Liên chi đoàn/Công đoàn.

Phân quyền được kiểm soát ở tầng CSDL (Row Level Security), không chỉ ở giao diện: giảng viên chỉ thấy việc được giao cho mình, chỉ tick/tải minh chứng cho phần của mình, không tự nâng chức danh được.

## Triển khai (khoảng 15 phút)

### Bước 1. Tạo dự án Supabase
1. Vào https://supabase.com → **New project** (gói Free), vùng gần nhất: *Southeast Asia (Singapore)*.
2. **SQL Editor** → **New query** → dán và chạy lần lượt `supabase/schema.sql`, rồi `supabase/migration_02_nghiday_bienban.sql` (nghỉ dạy – dạy bù, biên bản, gia hạn), rồi `supabase/migration_03_vanban_email.sql` (văn bản, cuộc họp, lưu trữ, email báo cáo). Chạy lại nhiều lần vẫn an toàn.
3. **Authentication → Sign In / Providers → Email**: tắt **Confirm email** (khuyến nghị, vì máy chủ email mặc định của Supabase chỉ gửi vài email mỗi giờ). Tài khoản mới vẫn phải được Quản trị duyệt nên không lo người lạ.
4. **Project Settings → API** (hoặc **Data API**): chép **Project URL** và khóa **anon public**.

### Bước 2. Đưa mã lên GitHub
```bash
git init
git add .
git commit -m "Hệ thống giao việc Khoa CNTT"
git branch -M main
git remote add origin https://github.com/phuongnguyen90/giaoviec.git
git push -u origin main
```
(Tạo trước repo trống `giaoviec` trên GitHub; tên repo tùy chọn.)

### Bước 3. Triển khai trên Vercel
1. https://vercel.com → **Add New → Project** → chọn repo vừa tạo. Vercel tự nhận dạng Vite.
2. **Environment Variables**: thêm
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = khóa anon public
3. **Deploy**. Mỗi lần `git push` sau này Vercel tự cập nhật.
4. Quay lại Supabase → **Authentication → URL Configuration**: đặt **Site URL** là địa chỉ Vercel (ví dụ `https://giaoviec.vercel.app`) để liên kết đặt lại mật khẩu hoạt động đúng.

### Bước 4. Khởi tạo người dùng
1. Mở trang web, **Đăng ký** tài khoản của mình **trước tiên** — tài khoản đầu tiên tự động là Quản trị và đã kích hoạt.
2. Gửi đường link cho giảng viên trong Khoa đăng ký.
3. Vào **Quản trị người dùng**: tick **Kích hoạt**, chọn **Bộ môn**, gán chức danh → **Lưu thay đổi**.

## Chạy thử trên máy
```bash
cp .env.example .env      # điền URL và khóa anon
npm install
npm run dev               # mở http://localhost:5173
```

## Cấu trúc
```
supabase/schema.sql      Bảng, trigger, phân quyền RLS, hàm RPC, kho tệp minh chứng
src/lib/                 Kết nối Supabase, hằng số (bộ môn, chức danh, nhóm), hàm tiện ích, kho dữ liệu
src/components/          Khung trang, thẻ trạng thái, hộp chi tiết việc, khu thao tác hoàn thành
src/pages/               Đăng nhập, Việc của tôi, Bảng việc, Giao việc, Thống kê, Quản trị, Hồ sơ
```

## Tùy chỉnh nhanh
- Số ngày cảnh báo "sắp đến hạn": `SOON_DAYS` trong `src/lib/constants.js`.
- Thêm/sửa nhóm gắn thẻ nhanh: `QUICK_GROUPS` trong cùng tệp.
- Giới hạn dung lượng tệp minh chứng: 20 MB/tệp (mục 8 trong `schema.sql` và hàm `uploadEvidence` trong `src/lib/store.jsx`). Gói Free của Supabase có 1 GB lưu trữ tệp.

## Lưu ý gói miễn phí
- Dự án Free bị tạm dừng nếu ít hoạt động CSDL trong **7 ngày** (Supabase gửi email báo trước); khi đó vào trang quản lý Supabase, chọn dự án, bấm **Resume project** — dữ liệu được giữ nguyên. Trong năm học hệ thống được dùng thường xuyên nên ít khi gặp, có thể để ý vào dịp nghỉ hè/Tết.
- Mỗi tổ chức (organization) Free chỉ có **2 dự án hoạt động**. Nếu đã dùng đủ 2 dự án cho các website khác, tạo một organization mới cho hệ thống này.
- Gói Free không có sao lưu tự động hằng ngày: nên định kỳ xuất CSV ở trang Thống kê, hoặc dùng **Database → Backups**/`pg_dump` khi cần lưu trữ.

## Email báo cáo hoàn thành (tùy chọn)
Khi việc hoàn thành, hệ thống gửi email cho người giao việc kèm `.zip` minh chứng (tối đa ~18 MB; lớn hơn thì gửi liên kết tải 7 ngày).
1. Dùng một tài khoản Gmail của Khoa, bật **Xác minh 2 bước**, tạo **Mật khẩu ứng dụng** (Google Account → Security → App passwords).
2. Vercel → Project → Settings → Environment Variables: thêm `GMAIL_USER` (địa chỉ Gmail) và `GMAIL_APP_PASSWORD` (16 ký tự), tùy chọn `APP_URL`.
3. Redeploy. Chưa khai báo thì hệ thống vẫn chạy bình thường, chỉ không gửi email.

## Lưu trữ khi dữ liệu lớn
- Văn bản lưu theo mã băm SHA-256: cùng một tệp gửi nhiều lần chỉ chiếm dung lượng một lần; có thể chỉ dán liên kết (Drive) để không tốn dung lượng.
- CSDL chỉ giữ thông tin văn bản và đoạn trích ngắn (≤ 2.500 ký tự) để tìm kiếm; danh sách tải theo trang 40 văn bản.
- Quản trị → Văn bản → **Lưu trữ & dung lượng**: mỗi năm tải bản lưu trữ `.zip` (kèm danh mục Excel), cất lên Google Drive, rồi giải phóng bộ nhớ. Thông tin vẫn giữ để tra cứu, thống kê.
