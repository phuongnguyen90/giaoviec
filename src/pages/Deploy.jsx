import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import TaskForm from './TaskForm'
import DropZone from '../components/DropZone'
import DocDrafts from '../components/DocDrafts'

// Triển khai công việc: 4 cách — mỗi cách một màu
const KINDS = [
  { k: 'viec', mode: null, icon: '✎', label: 'Giao việc', sub: 'Không kèm văn bản', tone: 'k-mint' },
  { k: 'kem-van-ban', mode: 'task', icon: '📎', label: 'Giao việc kèm văn bản', sub: 'Tải văn bản / ảnh → tạo việc', tone: 'k-blue',
    title: 'Thả văn bản cần giao việc vào đây', hint: 'Tự lấy nội dung làm tên việc, hạn chót, người liên quan' },
  { k: 'thong-bao', mode: 'notify', icon: '📢', label: 'Văn bản thông báo', sub: 'Gửi để biết / bắt buộc đọc', tone: 'k-amber',
    title: 'Thả văn bản / thông tin cần thông báo vào đây', hint: 'Tự lấy nội dung, hạn xử lý, người liên quan' },
  { k: 'nhac-lich', mode: 'exam', icon: '🗓', label: 'Nhắc lịch', sub: 'Lịch coi thi… nhắc từng người', tone: 'k-violet',
    title: 'Thả lịch (Excel, PDF, ảnh chụp) vào đây', hint: 'Tự tách từng buổi: ngày, giờ, phòng, cán bộ — mỗi người được nhắc đúng buổi của mình' },
]

export default function Deploy() {
  const [sp, setSp] = useSearchParams()
  const kind = KINDS.find((x) => x.k === sp.get('loai')) || KINDS[0]
  const [drafts, setDrafts] = useState({})
  const list = drafts[kind.k] || []
  const setList = (fn) => setDrafts((d) => ({ ...d, [kind.k]: typeof fn === 'function' ? fn(d[kind.k] || []) : fn }))

  return (
    <div className={`deploy ${kind.tone}`}>
      <h2 className="page-title">Triển khai công việc</h2>
      <div className="kind-grid">
        {KINDS.map((x) => (
          <button key={x.k} type="button" className={`kind-card ${x.tone} ${x.k === kind.k ? 'on' : ''}`} onClick={() => setSp(x.k === 'viec' ? {} : { loai: x.k })}>
            <span className="kind-icon">{x.icon}</span>
            <span><b>{x.label}</b><span className="kind-sub">{x.sub}</span></span>
            {(drafts[x.k] || []).length > 0 && <span className="kind-n">{drafts[x.k].length}</span>}
          </button>
        ))}
      </div>
      <div className="deploy-body">
        {!kind.mode ? <TaskForm embedded /> : (
          <>
            {kind.mode === 'exam' && <div className="deploy-alt">Phân công coi thi (lịch môn riêng, phiếu điều động môn chung)? <Link to="/coi-thi">→ Dùng Phân lịch coi thi</Link> — tự chia đều và không để một người coi 2 nơi cùng buổi.</div>}
            <DropZone key={kind.k} title={kind.title} hint={kind.hint} onFiles={(fs) => setList((d) => [...d, ...fs])} />
            {list.length > 0 && <DocDrafts key={kind.k} forceMode={kind.mode} drafts={list} setDrafts={setList} onDone={() => {}} />}
          </>
        )}
      </div>
    </div>
  )
}
