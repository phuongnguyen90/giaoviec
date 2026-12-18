import { NavLink, Outlet } from 'react-router-dom'
import { useApp } from '../lib/store'
import { canAssign, displayName, roleBadges } from '../lib/utils'
import { useState } from 'react'

export default function Layout() {
  const { me, signOut, toast, loading, tasks } = useApp()
  const [open, setOpen] = useState(false)
  const manager = canAssign(me)

  // Số việc của tôi cần chú ý (chưa xong)
  const pending = tasks.filter((t) => t.task_assignees?.some((a) => a.user_id === me.id && !a.done_at)).length

  const links = [
    { to: '/', label: 'Việc của tôi', badge: pending || null, end: true },
    manager && { to: '/bang-viec', label: 'Bảng việc toàn khoa' },
    manager && { to: '/giao-viec', label: '+ Giao việc mới' },
    manager && { to: '/thong-ke', label: 'Thống kê' },
    me.is_admin && { to: '/quan-tri', label: 'Quản trị người dùng' },
    { to: '/ho-so', label: 'Hồ sơ cá nhân' },
  ].filter(Boolean)

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn menu-btn" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
        <div className="brand">
          <img src="/favicon.svg" alt="" width="26" height="26" />
          <div>
            <div className="brand-title">Giao việc Khoa CNTT</div>
            <div className="brand-sub">Trường Đại học Phạm Văn Đồng</div>
          </div>
        </div>
        {loading && <span className="spinner" aria-label="Đang tải" />}
      </header>
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="me-card">
          <div className="me-name">{displayName(me)}</div>
          <div className="me-roles">
            <span className="tag">Giảng viên</span>
            {roleBadges(me).map((r) => <span key={r} className="tag tag-role">{r}</span>)}
          </div>
        </div>
        <nav>
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span>{l.label}</span>
              {l.badge && <span className="nav-badge">{l.badge}</span>}
            </NavLink>
          ))}
        </nav>
        <button className="btn btn-ghost signout" onClick={signOut}>Đăng xuất</button>
      </aside>
      <main className="content">
        <Outlet />
      </main>
      {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}
    </div>
  )
}
