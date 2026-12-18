// Danh mục dùng chung toàn hệ thống

export const DEPARTMENTS = {
  PPT: 'Phương pháp tin',
  HTTT: 'Hệ thống thông tin',
  KHMT: 'Khoa học máy tính',
}

// Chức danh có quyền giao việc (giá trị trùng với tasks.assigned_as)
export const ROLES = {
  dean: 'Lãnh đạo khoa',
  head: 'Trưởng bộ môn',
  youth: 'Bí thư Liên chi đoàn',
  union: 'Chủ tịch Công đoàn',
  academic: 'Giáo vụ khoa',
  office: 'Trợ lý văn phòng khoa',
  admin: 'Quản trị',
}

export const ROLE_FLAG = {
  dean: 'is_dean',
  head: 'is_head',
  youth: 'is_youth_secretary',
  union: 'is_union_chair',
  academic: 'is_academic_affairs',
  office: 'is_office_assistant',
  admin: 'is_admin',
}

// Số ngày trước hạn bắt đầu cảnh báo "sắp đến hạn"
export const SOON_DAYS = 3

export const STATUS = {
  done: { label: 'Hoàn thành', cls: 'st-done' },
  late_done: { label: 'Hoàn thành trễ hạn', cls: 'st-late' },
  overdue: { label: 'Quá hạn', cls: 'st-overdue' },
  soon: { label: 'Sắp đến hạn', cls: 'st-soon' },
  ok: { label: 'Đang thực hiện', cls: 'st-ok' },
  review: { label: 'Chờ duyệt kết quả', cls: 'st-review' },
  returned: { label: 'Cần làm lại', cls: 'st-redo' },
}

// Nhóm gắn thẻ nhanh khi giao việc
export const QUICK_GROUPS = [
  { icon: '🏫', key: 'all', label: 'Toàn khoa', match: () => true },
  { icon: '📘', key: 'PPT', label: 'BM Phương pháp tin', match: (p) => p.department === 'PPT' },
  { icon: '🗄️', key: 'HTTT', label: 'BM Hệ thống thông tin', match: (p) => p.department === 'HTTT' },
  { icon: '💻', key: 'KHMT', label: 'BM Khoa học máy tính', match: (p) => p.department === 'KHMT' },
  { icon: '🌱', key: 'youth', label: 'Liên chi đoàn', match: (p) => p.in_youth_union || p.is_youth_secretary },
  { icon: '🤝', key: 'union', label: 'Công đoàn', match: (p) => p.in_trade_union || p.is_union_chair },
  { icon: '🎓', key: 'heads', label: 'Các Trưởng bộ môn', match: (p) => p.is_head },
  { icon: '⭐', key: 'deans', label: 'Lãnh đạo khoa', match: (p) => p.is_dean },
]

// Nghỉ dạy – dạy bù
export const LEAVE_STATUS = {
  pending: { label: 'Chờ duyệt', cls: 'st-soon' },
  approved: { label: 'Đã duyệt', cls: 'st-done' },
  rejected: { label: 'Không duyệt', cls: 'st-overdue' },
  cancelled: { label: 'Đã hủy', cls: 'st-muted' },
}
export const MAKEUP_STATUS = {
  unscheduled: { label: 'Chưa xếp lịch bù', cls: 'st-overdue' },
  scheduled: { label: 'Đã có lịch bù', cls: 'st-ok' },
  done: { label: 'Đã dạy bù', cls: 'st-done' },
  not_required: { label: 'Không cần bù', cls: 'st-muted' },
}

// Biên bản họp
export const MINUTE_SCOPES = {
  khoa: 'Khoa',
  PPT: 'BM Phương pháp tin',
  HTTT: 'BM Hệ thống thông tin',
  KHMT: 'BM Khoa học máy tính',
  union: 'Công đoàn',
  youth: 'Liên chi đoàn',
  other: 'Khác',
}
export const MEETING_TYPES = ['Họp định kỳ', 'Họp đột xuất', 'Sinh hoạt chuyên môn', 'Hội nghị', 'Xét duyệt / Nghiệm thu', 'Khác']

export const MINUTE_STATUS = {
  scheduled: { label: 'Đã lên lịch', cls: 'st-ok' },
  draft: { label: 'Đang soạn biên bản', cls: 'st-soon' },
  final: { label: 'Đã chốt biên bản', cls: 'st-done' },
}
