import { exportXlsx, stamp } from './excel'
import { LEAVE_STATUS, MAKEUP_STATUS, MINUTE_SCOPES, MINUTE_STATUS, STATUS } from './constants'
import { assigneeStatus, deptName, displayName, fmtDate, fmtDateTime, progress, roleName, taskStatus, personStatus } from './utils'

const yn = (b) => (b ? 'Có' : 'Không')

// Danh sách việc: sheet tổng hợp + sheet chi tiết từng người thực hiện
export function exportTasks(tasks, byId, name = 'danh-sach-viec') {
  const head = ['STT', 'Tên công việc', 'Mô tả', 'Giao bởi', 'Tư cách giao', 'Ngày giao', 'Hạn chót', 'Cần minh chứng', 'Trạng thái', 'Đã xong', 'Tổng số người', 'Tỉ lệ (%)', 'Người chưa xong']
  const rows = [head]
  const detail = [['Tên công việc', 'Hạn chót', 'Giao bởi', 'Người thực hiện', 'Bộ môn', 'Trạng thái', 'Thời điểm hoàn thành', 'Số tệp minh chứng', 'Ghi chú']]
  tasks.forEach((t, i) => {
    const pr = progress(t)
    const pending = t.task_assignees.filter((a) => !a.done_at).map((a) => displayName(byId[a.user_id])).join(', ')
    rows.push([i + 1, t.title, t.description, displayName(byId[t.created_by]), roleName(t.assigned_as), fmtDateTime(t.created_at),
      fmtDateTime(t.deadline), yn(t.requires_evidence), STATUS[taskStatus(t)].label, pr.done, pr.total, pr.pct, pending])
    t.task_assignees.forEach((a) => {
      const p = byId[a.user_id]
      detail.push([t.title, fmtDateTime(t.deadline), displayName(byId[t.created_by]), displayName(p), deptName(p?.department),
        STATUS[personStatus(t, a)].label + (a.extended_deadline ? ` (gia hạn đến ${fmtDateTime(a.extended_deadline)})` : ''), fmtDateTime(a.done_at),
        (t.evidences || []).filter((e) => e.user_id === a.user_id).length, a.note])
    })
  })
  return exportXlsx(`${name}_${stamp()}`, [{ name: 'Công việc', rows }, { name: 'Chi tiết theo người', rows: detail }])
}

export function exportLeaves(leaves, byId, name = 'nghi-day-day-bu') {
  const rows = [['STT', 'Giảng viên', 'Bộ môn', 'Học phần', 'Lớp', 'Ngày nghỉ', 'Tiết', 'Phòng', 'Lý do', 'Trạng thái đơn',
    'Người duyệt', 'Thời điểm duyệt', 'Ý kiến duyệt', 'Ngày dạy bù', 'Tiết bù', 'Phòng bù', 'Tình trạng dạy bù', 'Ghi chú Giáo vụ', 'Ngày đăng ký']]
  leaves.forEach((l, i) => rows.push([i + 1, displayName(byId[l.user_id]), deptName(l.department), l.course, l.class_name,
    fmtDate(l.leave_date + 'T00:00:00'), l.periods, l.room, l.reason, LEAVE_STATUS[l.status].label,
    l.reviewed_by ? displayName(byId[l.reviewed_by]) : '', fmtDateTime(l.reviewed_at), l.review_note,
    l.makeup_date ? fmtDate(l.makeup_date + 'T00:00:00') : '', l.makeup_periods, l.makeup_room,
    l.status === 'approved' ? MAKEUP_STATUS[l.makeup_status].label : '', l.academic_note, fmtDateTime(l.created_at)]))
  return exportXlsx(`${name}_${stamp()}`, [{ name: 'Nghỉ dạy - dạy bù', rows }])
}

export function exportMinutes(list, byId, name = 'bien-ban') {
  const rows = [['STT', 'Số biên bản', 'Cấp họp', 'Loại cuộc họp', 'Tiêu đề', 'Bắt đầu', 'Kết thúc', 'Địa điểm', 'Chủ trì', 'Thư ký',
    'Số người tham dự', 'Thành phần tham dự', 'Khách mời', 'Vắng', 'Nội dung chương trình', 'Diễn biến', 'Kết luận', 'Trạng thái']]
  list.forEach((m, i) => rows.push([i + 1, m.number || '', MINUTE_SCOPES[m.scope], m.meeting_type, m.title, fmtDateTime(m.meeting_at), fmtDateTime(m.ended_at),
    m.location, m.chair, m.secretary, m.attendees.length, m.attendees.map((id) => displayName(byId[id])).join(', '),
    m.guests, m.absent, m.agenda, m.content, m.conclusions, MINUTE_STATUS[m.status]?.label || '']))
  return exportXlsx(`${name}_${stamp()}`, [{ name: 'Biên bản', rows }])
}
