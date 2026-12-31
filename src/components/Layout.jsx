import { NavLink, Outlet } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useApp } from '../lib/store'
import { canAssign, canReviewLeave, displayName, isAcademic, roleBadges, assigneeStatus, personStatus, newMeetings, isExamTask } from '../lib/utils'
import Icon from './Icons'

export default function Layout() {
  const { me, byId, signOut, toast, loading, tasks, leaves, extensions, minutes, docUnread, confBadge } = useApp()
  const [open, setOpen] = useState(false)
  const [, setTick] = useState(0)
  useEffect(() => { const f = () => setTick((x) => x + 1); window.addEventListener('meetings-seen', f); return () => window.removeEventListener('meetings-seen', f) }, [])
  const manager = canAssign(me)

  const myPending = tasks.filter((t) => !isExamTask(t) && t.task_assignees?.some((a) => a.user_id === me.id && !a.done_at))
  // Công tác thi: số lịch trong 3 ngày tới (chưa xong)
  const examSoon = tasks.filter((t) => isExamTask(t) && t.task_assignees?.some((a) => a.user_id === me.id && !a.done_at)
    && new Date(t.deadline) > Date.now() && new Date(t.deadline) < Date.now() + 3 * 86400000).length
  const myOverdue = myPending.filter((t) => personStatus(t, t.task_assignees.find((a) => a.user_id === me.id)) === 'overdue').length
  const myTaskIds = new Set(tasks.filter((t) => t.created_by === me.id).map((t) => t.id))
  const extToReview = extensions.filter((x) => x.status === 'pending' && myTaskIds.has(x.task_id)).length
  const toReview = leaves.filter((l) => l.status === 'pending' && canReviewLeave(me, l, byId)).length
  const toNote = isAcademic(me) ? leaves.filter((l) => l.status === 'approved' && !l.academic_seen_at).length : 0
  const leaveBadge = toReview + toNote
  const approveBadge = tasks.filter((t) => t.requires_approval && (t.created_by === me.id || me.is_admin))
    .reduce((n, t) => n + t.task_assignees.filter((a) => a.done_at && a.review_status === 'pending').length, 0)
  const minuteBadge = minutes.filter((m) => (m.secretary_id === me.id && m.status !== 'final' && new Date(m.meeting_at) <= new Date())
    || (m.chair_id === me.id && m.status === 'draft')).length + (me.is_external ? 0 : newMeetings(minutes, me).length)

  const lead = me.is_academic_affairs || me.is_dean || me.is_admin
  // Gom theo việc người dùng cần làm: của tôi → điều hành/toàn khoa → văn bản & sự kiện → hệ thống
  const groups = [
    { sec: 'Của tôi', items: [
      { to: '/', label: 'Việc của tôi', icon: 'tasks', badge: (myPending.length + extToReview) || null, hot: myOverdue > 0 || extToReview > 0, end: true },
      { to: '/cong-tac-thi', label: 'Công tác thi của tôi', icon: 'exam', badge: examSoon || null, hot: examSoon > 0 },
      { to: '/nghi-day', label: 'Nghỉ dạy – Dạy bù', icon: 'leave', badge: leaveBadge || null, hot: leaveBadge > 0 },
    ] },
    { sec: manager ? 'Điều hành' : 'Toàn khoa', items: [
      manager && { to: '/giao-viec', label: 'Triển khai công việc', icon: 'plus' },
      manager && { to: '/duyet-ket-qua', label: 'Duyệt kết quả', icon: 'check', badge: approveBadge || null, hot: approveBadge > 0 },
      { to: '/bang-viec', label: 'Bảng việc toàn khoa', icon: 'board' },
      { to: '/coi-thi', label: lead ? 'Phân lịch coi thi' : 'Lịch coi thi toàn khoa', icon: 'board' },
    ] },
    { sec: 'Văn bản và sự kiện', items: [
      { to: '/van-ban', label: 'Văn bản / Thông tin', icon: 'doc', badge: docUnread || null, hot: docUnread > 0 },
      { to: '/bien-ban', label: 'Họp & Biên bản', icon: 'minutes', badge: minuteBadge || null, hot: minuteBadge > 0 },
      { to: '/hoi-thao', label: 'Hội thảo khoa học', icon: 'conf', badge: confBadge || null, hot: confBadge > 0 },
    ] },
    { sec: 'Hệ thống', items: [
      { to: '/thong-ke', label: 'Thống kê', icon: 'stats' },
      me.is_admin && { to: '/quan-tri', label: 'Người dùng', icon: 'users' },
      (me.is_admin || me.is_dean) && { to: '/nhat-ky', label: 'Nhật ký sửa / xoá', icon: 'history' },
      { to: '/ho-so', label: 'Hồ sơ cá nhân', icon: 'user' },
    ] },
  ]
  const navGroups = me.is_external ? [
    { sec: 'Hội thảo', items: [{ to: '/hoi-thao', label: 'Hội thảo khoa học', icon: 'conf', badge: confBadge || null, hot: confBadge > 0 }] },
    { sec: 'Tài khoản', items: [{ to: '/ho-so', label: 'Hồ sơ cá nhân', icon: 'user' }] },
  ] : groups

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn menu-btn" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
        <div className="brand">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          <div>
            <div className="brand-title">Quản lý công việc nội bộ<span className="tb-long"> Khoa CNTT</span></div>
            <div className="brand-sub">Trường Đại học Phạm Văn Đồng</div>
          </div>
        </div>
        {document.documentElement.dataset.gd === 'tet' && (
          <div className="tet-chuc" aria-hidden="true">
            <span>Chúc mừng năm mới<b>Xuân {document.documentElement.dataset.nam}</b></span>
          </div>
        )}
        {document.documentElement.dataset.gd === 'tet' && <img className="tet-den" src="/tet/tet-den.svg" alt="" aria-hidden="true" />}
        <div className="topbar-right">
          {loading && <span className="spinner" aria-label="Đang tải" />}
          {myOverdue > 0 && <NavLink to="/" className="badge st-overdue" style={{ textDecoration: 'none' }}>{myOverdue}<span className="tb-long"> việc</span> quá hạn</NavLink>}
        </div>
      </header>
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="me-card">
          <div className="me-name">{displayName(me)}</div>
          <div className="me-roles">
            {me.is_external ? <span className="tag">{me.affiliation || 'Tác giả ngoài khoa'}</span> : me.is_service ? <span className="tag tag-role">Tài khoản quản trị</span> : <>
            <span className="tag">Giảng viên</span>
            {roleBadges(me).map((r) => <span key={r} className="tag tag-role">{r}</span>)}</>}
          </div>
        </div>
        <nav>
          {navGroups.map((g) => {
            const items = g.items.filter(Boolean)
            if (!items.length) return null
            return (
              <div key={g.sec}>
                <div className="nav-sec">{g.sec}</div>
                {items.map((l) => (
                  <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                    <Icon name={l.icon} />
                    <span>{l.label}</span>
                    {l.badge && <span className={`nav-badge ${l.hot ? 'pulse' : 'amber'}`}>{l.badge}</span>}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
        <button className="btn btn-ghost signout" onClick={signOut}><Icon name="logout" size={16} /> Đăng xuất</button>
        
      </aside>
      <main className="content">
        <Outlet />
      </main>
      {document.documentElement.dataset.gd === 'tet' && (
        <div className="roi" aria-hidden="true">{[8, 23, 38, 52, 66, 80, 93].map((l, i) => <i key={l} style={{ left: l + '%', animationDuration: 11 + (i * 7) % 6 + 's', animationDelay: -i * 1.7 + 's' }} />)}</div>
      )}
      {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}
    </div>
  )
}
