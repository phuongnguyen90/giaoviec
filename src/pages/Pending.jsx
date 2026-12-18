import { useApp } from '../lib/store'

export default function Pending() {
  const { me, session, signOut, reload } = useApp()
  return (
    <div className="auth-page">
      <div className="auth-card">
        <h2>Tài khoản đang chờ duyệt</h2>
        <p>Xin chào <b>{me?.full_name || session.user.email}</b>. Tài khoản của bạn đã được tạo và đang chờ Quản trị viên kích hoạt, xếp bộ môn và chức danh.</p>
        <p className="muted">Vui lòng liên hệ Văn phòng Khoa hoặc Quản trị viên hệ thống.</p>
        <div className="row-gap">
          <button className="btn" onClick={reload}>Kiểm tra lại</button>
          <button className="btn btn-ghost" onClick={signOut}>Đăng xuất</button>
        </div>
      </div>
    </div>
  )
}
