import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Modal, StatusBadge, Progress } from './ui'
import MyAction from './MyAction'
import {
  assigneeStatus, deptName, displayName, fmtDateTime, fmtSize, progress, relativeDeadline, roleName, taskStatus,
} from '../lib/utils'

export default function TaskDetail({ task, onClose }) {
  const { me, byId, openEvidence, deleteTask } = useApp()
  const nav = useNavigate()
  if (!task) return null
  const pr = progress(task)
  const st = taskStatus(task)
  const creator = byId[task.created_by]
  const canEdit = task.created_by === me.id || me.is_admin
  const rows = [...task.task_assignees].sort((a, b) =>
    Number(!!a.done_at) - Number(!!b.done_at) ||
    displayName(byId[a.user_id]).localeCompare(displayName(byId[b.user_id]), 'vi'))

  return (
    <Modal title={task.title} onClose={onClose} wide>
      <div className="detail-meta">
        <div><span className="muted">Giao bởi:</span> {displayName(creator)} <span className="tag">{roleName(task.assigned_as)}</span></div>
        <div><span className="muted">Hạn chót:</span> <b>{fmtDateTime(task.deadline)}</b> <span className="muted">({relativeDeadline(task.deadline)})</span></div>
        <div><span className="muted">Ngày giao:</span> {fmtDateTime(task.created_at)}</div>
        <div><span className="muted">Minh chứng:</span> {task.requires_evidence ? 'Bắt buộc' : 'Không bắt buộc'}</div>
        <div className="detail-status"><StatusBadge status={st} /> <Progress done={pr.done} total={pr.total} /></div>
      </div>
      {task.description && <div className="desc">{task.description}</div>}

      <MyAction task={task} />

      <h4 className="section-title">Tình trạng thực hiện</h4>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Người thực hiện</th><th>Bộ môn</th><th>Trạng thái</th><th>Hoàn thành</th><th>Minh chứng / ghi chú</th></tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const p = byId[a.user_id]
              const files = (task.evidences || []).filter((e) => e.user_id === a.user_id)
              return (
                <tr key={a.user_id} className={a.done_at ? 'row-done' : ''}>
                  <td className={a.done_at ? 'strike' : ''}>{displayName(p)}</td>
                  <td>{p?.department || '—'}</td>
                  <td><StatusBadge status={assigneeStatus(task.deadline, a.done_at)} /></td>
                  <td>{fmtDateTime(a.done_at)}</td>
                  <td>
                    {files.map((f) => (
                      <div key={f.id}><button className="link" onClick={() => openEvidence(f)}>{f.name}</button> <span className="muted">{fmtSize(f.size)}</span></div>
                    ))}
                    {a.note && <div className="muted note">“{a.note}”</div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">Bộ môn: {['PPT', 'HTTT', 'KHMT'].map((d) => `${d} = ${deptName(d)}`).join(' · ')}</p>

      {canEdit && (
        <div className="modal-actions">
          <button className="btn btn-danger-ghost" onClick={async () => {
            if (confirm('Xóa việc này cùng toàn bộ minh chứng? Thao tác không thể hoàn tác.')) { await deleteTask(task); onClose() }
          }}>Xóa việc</button>
          <div className="spacer" />
          <button className="btn" onClick={() => nav(`/giao-viec/${task.id}`)}>Sửa việc</button>
        </div>
      )}
    </Modal>
  )
}
