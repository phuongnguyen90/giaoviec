import { ROLES, ROLE_FLAG, SOON_DAYS, DEPARTMENTS } from './constants'

const DAY = 86400000

export function userRoles(p) {
  if (!p) return []
  return Object.keys(ROLE_FLAG).filter((r) => p[ROLE_FLAG[r]])
}

export function canAssign(p) {
  return Boolean(p?.active) && userRoles(p).length > 0
}

export function displayName(p) {
  if (!p) return '—'
  const n = p.full_name || p.email
  return p.title ? `${p.title} ${n}` : n
}

export function shortName(p) {
  if (!p) return '—'
  const n = (p.full_name || p.email || '').trim().split(/\s+/)
  return n.length > 1 ? n.slice(-2).join(' ') : n[0]
}

export function roleBadges(p) {
  const out = []
  if (p.is_dean) out.push('Lãnh đạo khoa')
  if (p.is_head) out.push(`Trưởng BM${p.department ? ' ' + p.department : ''}`)
  if (p.is_youth_secretary) out.push('Bí thư LCĐ')
  if (p.is_union_chair) out.push('CT Công đoàn')
  if (p.is_academic_affairs) out.push('Giáo vụ khoa')
  if (p.is_office_assistant) out.push('Trợ lý VP khoa')
  if (p.is_admin) out.push('Quản trị')
  return out
}

export function deptName(code) {
  return DEPARTMENTS[code] || 'Chưa xếp bộ môn'
}

export function roleName(r) {
  return ROLES[r] || r
}

// Trạng thái của một người thực hiện
export function assigneeStatus(deadline, doneAt, now = Date.now()) {
  const d = new Date(deadline).getTime()
  if (doneAt) return new Date(doneAt).getTime() <= d ? 'done' : 'late_done'
  if (now > d) return 'overdue'
  if (d - now <= SOON_DAYS * DAY) return 'soon'
  return 'ok'
}

// Hạn hiệu lực của một người (có thể đã được gia hạn riêng)
export function effDeadline(task, a) {
  return a?.extended_deadline || task.deadline
}

// Đã hoàn thành thật sự: việc cần duyệt thì phải được người giao duyệt "Đạt"
export function isDone(task, a) {
  if (!a?.done_at) return false
  return !task?.requires_approval || a.review_status === 'approved'
}

// Trạng thái của một người thực hiện theo hạn hiệu lực
export function personStatus(task, a, now = Date.now()) {
  if (task?.requires_approval && a) {
    if (a.done_at && a.review_status !== 'approved') return 'review'
    if (!a.done_at && a.review_status === 'returned') return 'returned'
  }
  return assigneeStatus(effDeadline(task, a), a?.done_at, now)
}

// Trạng thái chung của cả việc: xét từng người theo hạn riêng
export function taskStatus(task, now = Date.now()) {
  const list = task.task_assignees || []
  if (!list.length) return assigneeStatus(task.deadline, null, now)
  const sts = list.map((a) => personStatus(task, a, now))
  if (sts.every((x) => x === 'done' || x === 'late_done')) return sts.includes('late_done') ? 'late_done' : 'done'
  if (sts.includes('overdue')) return 'overdue'
  if (sts.includes('returned')) return 'returned'
  if (sts.includes('soon')) return 'soon'
  if (sts.every((x) => x === 'done' || x === 'late_done' || x === 'review')) return 'review'
  return 'ok'
}

export function progress(task) {
  const list = task.task_assignees || []
  const done = list.filter((a) => isDone(task, a)).length
  return { done, total: list.length, pct: list.length ? Math.round((done / list.length) * 100) : 0 }
}

export function fmtDateTime(v) {
  if (!v) return ''
  return new Date(v).toLocaleString('vi-VN', {
    hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
  })
}

export function fmtDate(v) {
  if (!v) return ''
  return new Date(v).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function relativeDeadline(deadline, now = Date.now()) {
  const diff = new Date(deadline).getTime() - now
  const abs = Math.abs(diff)
  const days = Math.floor(abs / DAY)
  const hours = Math.floor((abs % DAY) / 3600000)
  const txt = days > 0 ? `${days} ngày${hours ? ` ${hours} giờ` : ''}` : hours > 0 ? `${hours} giờ` : `${Math.max(1, Math.floor(abs / 60000))} phút`
  return diff >= 0 ? `còn ${txt}` : `trễ ${txt}`
}

// Giá trị cho <input type="datetime-local"> theo giờ địa phương
export function toLocalInput(v) {
  const d = v ? new Date(v) : new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fmtSize(b) {
  if (!b) return ''
  if (b < 1024) return `${b} B`
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`
  return `${(b / 1048576).toFixed(1)} MB`
}

export function normalize(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function safeFileName(name) {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  return (normalize(base).replace(/[^a-z0-9_-]+/g, '_').slice(0, 60) || 'tep') + ext.toLowerCase()
}

export function errMsg(e) {
  return e?.message || String(e)
}

export function downloadCSV(filename, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// Người duyệt đơn nghỉ: Lãnh đạo khoa, Quản trị, hoặc Trưởng BM cùng bộ môn (đơn của Trưởng BM do Lãnh đạo khoa duyệt)
export function canReviewLeave(me, l, byId) {
  if (!me || l.user_id === me.id) return false
  if (me.is_dean || me.is_admin) return true
  return Boolean(me.is_head && me.department === l.department && !byId[l.user_id]?.is_head)
}

export function isAcademic(me) {
  return Boolean(me?.is_academic_affairs || me?.is_admin)
}

export function fmtDay(v) {
  if (!v) return ''
  const d = new Date(String(v).length <= 10 ? v + 'T00:00:00' : v)
  return d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function monthKey(v) {
  const d = new Date(v)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Người được chủ trì cuộc họp
export function canChair(me) {
  return Boolean(me?.active && (me.is_dean || me.is_head || me.is_union_chair || me.is_youth_secretary || me.is_admin))
}

// Đơn vị ban hành mà người dùng được cấp số văn bản (khớp hàm can_issue trên máy chủ)
export const ISSUING_UNITS = {
  KCNTT: 'Khoa Công nghệ thông tin', BMPPT: 'Bộ môn Phương pháp tin', BMHTTT: 'Bộ môn Hệ thống thông tin',
  BMKHMT: 'Bộ môn Khoa học máy tính', 'CĐBP': 'Công đoàn bộ phận Khoa', 'LCĐ': 'Liên chi đoàn Khoa',
}
export function issuableUnits(me) {
  if (!me?.active) return []
  const u = []
  if (me.is_admin || me.is_dean || me.is_academic_affairs || me.is_office_assistant) u.push('KCNTT')
  for (const [d, code] of [['PPT', 'BMPPT'], ['HTTT', 'BMHTTT'], ['KHMT', 'BMKHMT']])
    if (me.is_admin || (me.is_head && me.department === d)) u.push(code)
  if (me.is_admin || me.is_union_chair) u.push('CĐBP')
  if (me.is_admin || me.is_youth_secretary) u.push('LCĐ')
  return u
}

// Lịch họp mới: cuộc họp sắp diễn ra có mình tham dự mà mình chưa mở xem (lưu trên máy)
const seenKey = (uid) => `seenMeetings:${uid}`
export function seenMeetings(uid) {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(uid)) || '[]')) } catch { return new Set() }
}
export function markMeetingsSeen(uid, ids) {
  try {
    const s = seenMeetings(uid); ids.forEach((i) => s.add(i))
    localStorage.setItem(seenKey(uid), JSON.stringify([...s].slice(-500)))
    window.dispatchEvent(new Event('meetings-seen'))
  } catch { /* bỏ qua */ }
}
export function newMeetings(minutes, me) {
  const seen = seenMeetings(me.id)
  const now = Date.now()
  return minutes.filter((m) => new Date(m.meeting_at).getTime() > now - 3600e3 && m.status !== 'final' && !seen.has(m.id)
    && (m.attendees?.includes(me.id) || m.secretary_id === me.id || m.chair_id === me.id) && m.created_by !== me.id)
}

// Công tác thi: các việc Coi thi / Chấm thi / Ra đề / Phản biện đề (hiển thị riêng, không lẫn vào Việc của tôi)
export const EXAM_RE = /^(Coi thi|Chấm thi|Ra đề|Phản biện đề):/
export const isExamTask = (t) => EXAM_RE.test(t?.title || '')
