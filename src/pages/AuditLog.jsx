import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Empty } from '../components/ui'
import { displayName, fmtDateTime } from '../lib/utils'
import { exportXlsx, stamp } from '../lib/excel'

const TABLES = {
  tasks: 'Công việc', task_assignees: 'Người thực hiện việc', evidences: 'Minh chứng', documents: 'Văn bản', minutes: 'Biên bản họp',
  leave_requests: 'Đơn nghỉ dạy', extension_requests: 'Xin gia hạn', profiles: 'Tài khoản người dùng', conferences: 'Hội thảo',
  papers: 'Bài hội thảo', paper_files: 'Tệp bài hội thảo', reviews: 'Phản biện',
}
const FIELDS = {
  title: 'Tiêu đề', description: 'Mô tả', deadline: 'Hạn chót', requires_evidence: 'Cần minh chứng', assigned_as: 'Giao với tư cách',
  done_at: 'Hoàn thành lúc', note: 'Ghi chú', extended_deadline: 'Hạn gia hạn', summary: 'Trích yếu', number: 'Số', doc_type: 'Loại văn bản',
  issued_date: 'Ngày ban hành', issuer: 'Cơ quan ban hành', recipients: 'Người nhận', audience: 'Nhóm nhận', due_date: 'Hạn xử lý', require_ack: 'Yêu cầu xác nhận',
  file_path: 'Tệp', file_name: 'Tên tệp', status: 'Trạng thái', content: 'Nội dung/Diễn biến', conclusions: 'Kết luận', agenda: 'Chương trình',
  attendees: 'Thành phần dự', meeting_at: 'Thời gian họp', ended_at: 'Kết thúc', location: 'Địa điểm', chair: 'Chủ trì', secretary: 'Thư ký',
  chair_id: 'Chủ trì', secretary_id: 'Thư ký', course: 'Học phần', class_name: 'Lớp', leave_date: 'Ngày nghỉ', periods: 'Tiết', room: 'Phòng',
  reason: 'Lý do', makeup_date: 'Ngày dạy bù', makeup_periods: 'Tiết dạy bù', makeup_status: 'Tình trạng dạy bù', review_note: 'Ý kiến duyệt',
  full_name: 'Họ tên', department: 'Bộ môn', active: 'Đang hoạt động', is_admin: 'Quản trị viên', is_dean: 'Lãnh đạo khoa', is_head: 'Trưởng bộ môn',
  is_youth_secretary: 'Bí thư LCĐ', is_union_chair: 'Chủ tịch CĐ', is_academic_affairs: 'Giáo vụ', is_office_assistant: 'Trợ lý VP',
  requested_deadline: 'Hạn xin', decision_note: 'Ghi chú quyết định', recommendation: 'Kết luận phản biện', comments_author: 'Ý kiến gửi tác giả',
  comments_chair: 'Ý kiến gửi BTC', submission_deadline: 'Hạn nộp bài', held_at: 'Thời gian tổ chức', venue: 'Địa điểm', call_text: 'Thông báo viết bài',
}
const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(v)
const isTime = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)

export default function AuditLog() {
  const { byId } = useApp()
  const [rows, setRows] = useState(null)
  const [table, setTable] = useState('')
  const [actor, setActor] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [q, setQ] = useState('')
  const [hideTicks, setHideTicks] = useState(true)
  const [limit, setLimit] = useState(300)
  const [openId, setOpenId] = useState(null)

  const load = useCallback(async () => {
    let qy = supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(limit * 2)
    if (table) qy = qy.eq('table_name', table)
    if (actor) qy = qy.eq('actor', actor)
    if (from) qy = qy.gte('at', new Date(from + 'T00:00:00').toISOString())
    if (to) qy = qy.lte('at', new Date(to + 'T23:59:59').toISOString())
    if (q.trim()) qy = qy.ilike('label', `%${q.trim()}%`)
    const { data } = await qy
    setRows(data || [])
  }, [table, actor, from, to, q, limit])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const val = useCallback((v) => {
    if (v === null || v === undefined || v === '') return '(trống)'
    if (typeof v === 'boolean') return v ? 'Có' : 'Không'
    if (Array.isArray(v)) return v.length && isUuid(v[0]) ? `${v.length} người: ${v.slice(0, 6).map((x) => displayName(byId[x]) || '…').join(', ')}${v.length > 6 ? '…' : ''}` : v.join(', ')
    if (isUuid(v)) return byId[v] ? displayName(byId[v]) : v.slice(0, 8)
    if (isTime(v)) return fmtDateTime(v)
    if (typeof v === 'object') return JSON.stringify(v)
    const s = String(v)
    return s.length > 220 ? s.slice(0, 220) + '…' : s
  }, [byId])

  // Đánh dấu hoàn thành thường lệ (chưa xong → xong) là thao tác nghiệp vụ, mặc định ẩn để dễ thấy thay đổi bất thường
  const isTick = (r) => r.table_name === 'task_assignees' && Object.keys(r.changes).every((k) => k === 'done_at' || k === 'note')
    && (!r.changes.done_at || r.changes.done_at[0] === null)
  const edits = useMemo(() => (rows || []).filter((r) => r.action === 'update' && !(hideTicks && isTick(r))).slice(0, limit), [rows, hideTicks, limit])
  const dels = useMemo(() => (rows || []).filter((r) => r.action === 'delete').slice(0, limit), [rows, limit])
  const actors = useMemo(() => Object.values(byId).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'vi')), [byId])
  const who = (r) => r.actor_name || (r.actor ? displayName(byId[r.actor]) : 'Hệ thống / quản trị CSDL')

  const exportAll = () => {
    const e = [['Thời gian', 'Người sửa', 'Đối tượng', 'Bản ghi', 'Trường', 'Giá trị cũ', 'Giá trị mới']]
    edits.forEach((r) => Object.entries(r.changes).forEach(([k, [a, b]]) => e.push([fmtDateTime(r.at), who(r), TABLES[r.table_name] || r.table_name, r.label, FIELDS[k] || k, val(a), val(b)])))
    const d = [['Thời gian', 'Người xoá', 'Đối tượng', 'Bản ghi', 'Dữ liệu đã xoá']]
    dels.forEach((r) => d.push([fmtDateTime(r.at), who(r), TABLES[r.table_name] || r.table_name, r.label, JSON.stringify(r.old_row)]))
    exportXlsx(`Nhat-ky-sua-xoa_${stamp()}`, [{ name: 'Lịch sử sửa', rows: e }, { name: 'Lịch sử xoá', rows: d }])
  }

  return (
    <div>
      <div className="page-head">
        <h2>Nhật ký sửa / xoá</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={exportAll} disabled={!rows}>⬇ Xuất Excel</button>
      </div>
      <p className="muted small" style={{ marginTop: -6 }}>Hệ thống tự ghi mọi thao tác sửa và xoá. Nhật ký không thể sửa hay xoá, kể cả với quản trị viên.</p>
      <div className="toolbar">
        <input className="input input-sm" style={{ maxWidth: 220 }} placeholder="Tìm theo tên bản ghi…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input input-sm" style={{ width: 190 }} value={table} onChange={(e) => setTable(e.target.value)}>
          <option value="">Tất cả đối tượng</option>{Object.entries(TABLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input input-sm" style={{ width: 190 }} value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="">Mọi người thao tác</option>{actors.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
        </select>
        <label className="inline small">Từ <input className="input input-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="inline small">đến <input className="input input-sm" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="check small"><input type="checkbox" checked={hideTicks} onChange={(e) => setHideTicks(e.target.checked)} /> Ẩn đánh dấu hoàn thành thường lệ</label>
      </div>

      {!rows ? <div className="empty"><span className="spinner" /></div> : (
        <div className="audit-cols">
          <section className="audit-col">
            <h3 className="audit-head audit-edit">✎ Lịch sử sửa <span>{edits.length}</span></h3>
            {edits.length === 0 ? <Empty>Không có thao tác sửa.</Empty> : <div className="al-list">{withDays(edits).map((x) => x.day
              ? <div key={x.day} className="al-day">{x.day}</div>
              : <LogRow key={x.r.id} r={x.r} who={who(x.r)} open={openId === x.r.id} onToggle={() => setOpenId(openId === x.r.id ? null : x.r.id)}
                  summary={Object.keys(x.r.changes).map((k) => FIELDS[k] || k).join(', ')}>
                  <table className="audit-diff"><tbody>{Object.entries(x.r.changes).map(([k, [a, b]]) => (
                    <tr key={k}><th>{FIELDS[k] || k}</th><td className="old">{val(a)}</td><td className="arrow">→</td><td className="new">{val(b)}</td></tr>
                  ))}</tbody></table>
                </LogRow>)}</div>}
          </section>
          <section className="audit-col">
            <h3 className="audit-head audit-del">🗑 Lịch sử xoá <span>{dels.length}</span></h3>
            {dels.length === 0 ? <Empty>Không có thao tác xoá.</Empty> : <div className="al-list">{withDays(dels).map((x) => x.day
              ? <div key={x.day} className="al-day">{x.day}</div>
              : <LogRow key={x.r.id} r={x.r} who={who(x.r)} del open={openId === x.r.id} onToggle={() => setOpenId(openId === x.r.id ? null : x.r.id)}>
                  <table className="audit-diff"><tbody>{Object.entries(x.r.old_row || {}).filter(([k, v]) => FIELDS[k] && v !== null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => (
                    <tr key={k}><th>{FIELDS[k]}</th><td colSpan={3}>{val(v)}</td></tr>))}</tbody></table>
                </LogRow>)}</div>}
          </section>
        </div>
      )}
      {rows && rows.length >= limit * 2 && <div className="load-more"><button className="btn btn-sm" onClick={() => setLimit(limit + 300)}>Tải thêm</button></div>}
    </div>
  )
}

const hm = (v) => new Date(v).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
const dayKey = (v) => new Date(v).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
// chèn dòng tiêu đề ngày giữa các bản ghi
function withDays(list) {
  const out = []; let last = ''
  for (const r of list) { const d = dayKey(r.at); if (d !== last) { out.push({ day: d }); last = d } out.push({ r }) }
  return out
}

// Một dòng nhật ký gọn: giờ · người · đối tượng · bản ghi · (trường đã sửa) — bấm để xem chi tiết
function LogRow({ r, who, summary, del, open, onToggle, children }) {
  return (
    <div className={`al-row ${open ? 'open' : ''} ${del ? 'al-del' : ''}`}>
      <button className="al-line" onClick={onToggle} title="Bấm để xem chi tiết">
        <span className="al-time">{hm(r.at)}</span>
        <span className="al-who">{who}</span>
        <span className="al-obj">{TABLES[r.table_name] || r.table_name}</span>
        <span className="al-label">{r.label || '(không tên)'}</span>
        {summary && <span className="al-fields">{summary}</span>}
        <span className="al-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="al-detail">{children}</div>}
    </div>
  )
}
