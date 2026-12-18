import { STATUS } from '../lib/constants'
import { shortName, displayName, assigneeStatus, personStatus, isDone } from '../lib/utils'

export function StatusBadge({ status }) {
  const s = STATUS[status] || STATUS.ok
  return <span className={`badge ${s.cls}`}>{s.label}</span>
}

export function Progress({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="progress" title={`${done}/${total} người đã xong`}>
      <div className="progress-bar"><span style={{ width: `${pct}%` }} /></div>
      <span className="progress-txt">{done}/{total}</span>
    </div>
  )
}

// Danh sách người thực hiện: người đã xong bị gạch tên
export function AssigneeChips({ task, byId, max = 99, meId }) {
  const list = [...(task.task_assignees || [])].sort((a, b) => Number(isDone(task, a)) - Number(isDone(task, b)))
  const shown = list.slice(0, max)
  return (
    <div className="chips">
      {shown.map((a) => {
        const p = byId[a.user_id]
        const st = personStatus(task, a)
        return (
          <span key={a.user_id}
            className={`chip ${isDone(task, a) ? 'chip-done' : ''} ${st === 'overdue' ? 'chip-overdue' : ''} ${st === 'returned' ? 'chip-redo' : ''} ${st === 'review' ? 'chip-review' : ''} ${a.user_id === meId ? 'chip-me' : ''}`}
            title={`${displayName(p)}${isDone(task, a) ? ' — đã xong' : st === 'review' ? ' — chờ duyệt kết quả' : st === 'returned' ? ' — cần làm lại' : ''}`}>
            {shortName(p)}
          </span>
        )
      })}
      {list.length > max && <span className="chip chip-more">+{list.length - max}</span>}
    </div>
  )
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>
}

export function Stat({ label, value, tone }) {
  return (
    <div className={`stat ${tone ? 'stat-' + tone : ''}`}>
      <div className="stat-val">{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  )
}
