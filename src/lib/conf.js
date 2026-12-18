import { supabase } from './supabase'
import { safeFileName } from './utils'

export const CONF_BUCKET = 'conf'

export const CONF_LEVELS = { khoa: 'Cấp khoa', PPT: 'Bộ môn Phương pháp tin', HTTT: 'Bộ môn Hệ thống thông tin', KHMT: 'Bộ môn Khoa học máy tính' }

export const CONF_STATUS = {
  draft: { label: 'Nháp – chưa công bố', cls: 'st-muted' },
  open: { label: 'Đang nhận bài', cls: 'st-ok' },
  reviewing: { label: 'Đang phản biện', cls: 'st-soon' },
  done: { label: 'Đã tổ chức', cls: 'st-done' },
  cancelled: { label: 'Đã huỷ', cls: 'st-muted' },
}

export const PAPER_STATUS = {
  submitted: { label: 'Đã nộp – chờ phân công', cls: 'st-ok', step: 1 },
  under_review: { label: 'Đang phản biện', cls: 'st-soon', step: 2 },
  reviewed: { label: 'Đủ phản biện – chờ quyết định', cls: 'st-late', step: 3 },
  revision: { label: 'Yêu cầu chỉnh sửa', cls: 'st-overdue', step: 3 },
  revised: { label: 'Đã nộp bản sửa', cls: 'st-ok', step: 3 },
  accepted: { label: 'Chấp nhận – chờ bản hoàn chỉnh', cls: 'st-done', step: 4 },
  camera_ready: { label: 'Đã nộp bản hoàn chỉnh', cls: 'st-done', step: 5 },
  rejected: { label: 'Không chấp nhận', cls: 'st-muted', step: 4 },
  withdrawn: { label: 'Đã rút', cls: 'st-muted', step: 0 },
}
export const PAPER_STEPS = ['Nộp bài', 'Phản biện', 'Xét duyệt', 'Chấp nhận', 'Bản hoàn chỉnh']

export const REVIEW_STATUS = {
  assigned: { label: 'Chờ nhận lời', cls: 'st-soon' },
  accepted: { label: 'Đang phản biện', cls: 'st-ok' },
  declined: { label: 'Từ chối', cls: 'st-muted' },
  submitted: { label: 'Đã nộp kết quả', cls: 'st-done' },
}

export const RECOMMEND = {
  accept: 'Chấp nhận',
  minor: 'Chấp nhận, chỉnh sửa nhỏ',
  major: 'Chỉnh sửa lớn, phản biện lại',
  reject: 'Không chấp nhận',
}

export const CRITERIA = [
  ['relevance', 'Phù hợp chủ đề hội thảo'],
  ['novelty', 'Tính mới, đóng góp khoa học'],
  ['quality', 'Phương pháp, độ tin cậy kết quả'],
  ['presentation', 'Hình thức trình bày, tài liệu tham khảo'],
]

export const FILE_KIND = { submission: 'Bài nộp', revision: 'Bản chỉnh sửa', response: 'Giải trình chỉnh sửa', camera_ready: 'Bản hoàn chỉnh' }

export const ACCEPT_FILES = '.pdf,.doc,.docx,.tex,.zip,.rar,.odt'

export function canOrganize(me) {
  return !!(me?.active && (me.is_admin || me.is_dean || me.is_head))
}
export function orgLevels(me) {
  if (!me?.active) return []
  if (me.is_admin || me.is_dean) return Object.keys(CONF_LEVELS)
  return me.is_head && me.department ? [me.department] : []
}
export const isConfStaff = (c, me) => !!c && !!me && (me.is_admin || c.chair_id === me.id || c.secretary_id === me.id || c.created_by === me.id)

// Tải tệp lên kho hội thảo: tệp cá nhân vào <hội thảo>/u/<uid>/..., tệp mẫu vào <hội thảo>/t/...
export async function uploadConfFile(confId, file, { template = false, uid } = {}) {
  if (file.size > 30 * 1048576) throw new Error('Tệp vượt quá 30 MB')
  const rnd = Math.random().toString(36).slice(2, 8)
  const path = template ? `${confId}/t/${Date.now()}-${rnd}-${safeFileName(file.name)}` : `${confId}/u/${uid}/${Date.now()}-${rnd}-${safeFileName(file.name)}`
  const { error } = await supabase.storage.from(CONF_BUCKET).upload(path, file, { upsert: false, contentType: file.type || undefined })
  if (error) throw error
  return { path, name: file.name, size: file.size }
}

export async function openConfFile(path, name) {
  // Tệp của dữ liệu mẫu nằm sẵn trên website (/demo/...)
  if (path?.startsWith('demo/')) { window.open('/' + path, '_blank', 'noopener'); return }
  const { data, error } = await supabase.storage.from(CONF_BUCKET).createSignedUrl(path, 600, name ? { download: name } : undefined)
  if (error || !data?.signedUrl) {
    alert('Không mở được tệp: ' + (error?.message || 'không tìm thấy tệp'))
    return
  }
  window.open(data.signedUrl, '_blank', 'noopener')
}

// Gửi email thông báo (máy chủ tự kiểm tra quyền; bỏ qua nếu chưa cấu hình Gmail)
export async function confMail(kind, id) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return
    fetch('/api/conf-mail', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ kind, id }) }).catch(() => {})
  } catch { /* không chặn thao tác chính */ }
}

export const avgScore = (scores) => {
  const v = CRITERIA.map(([k]) => Number(scores?.[k])).filter((x) => x > 0)
  return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : ''
}

export function deadlineState(v) {
  if (!v) return ''
  const ms = new Date(v).getTime() - Date.now()
  if (ms < 0) return 'past'
  if (ms < 3 * 86400e3) return 'soon'
  return ''
}

export const confLink = (c) => `${location.origin}/ht/${c.slug || c.id}`
export const slugify = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)

// Số phản biện còn được mời (khớp hàm review_slots trên máy chủ):
// đủ số quy định thì khoá; chỉ khi tất cả đã nộp và kết quả chia đều mới được mời thêm 1 người để quyết định
export function reviewSlots(c, paper, reviews) {
  const round = ['revised', 'revision'].includes(paper.status) ? 2 : 1
  const r = reviews.filter((x) => x.paper_id === paper.id && (x.round || 1) === round && x.status !== 'declined')
  const required = c?.reviewers_per_paper || 2
  const done = r.filter((x) => x.status === 'submitted')
  const agree = done.filter((x) => ['accept', 'minor'].includes(x.recommendation)).length
  const disagree = done.filter((x) => ['major', 'reject'].includes(x.recommendation)).length
  const tie = r.length >= required && done.length === r.length && r.length > 0 && agree === disagree && r.length <= required
  const free = Math.max(0, required - r.length) || (tie ? 1 : 0)
  const closed = ['accepted', 'rejected', 'camera_ready', 'withdrawn'].includes(paper.status)
  return { round, required, active: r.length, agree, disagree, tie, free: closed ? 0 : free }
}
