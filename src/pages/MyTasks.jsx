import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Empty } from '../components/ui'
import { TaskGroups } from '../components/TaskList'
import TaskDetail from '../components/TaskDetail'
import Icon from '../components/Icons'
import { ROLES } from '../lib/constants'
import { assigneeStatus, canAssign, normalize, taskStatus, personStatus } from '../lib/utils'
import { exportTasks } from '../lib/exporters'

export default function MyTasks() {
  const { me, tasks, byId, extensions } = useApp()
  const [tab, setTab] = useState('mine')
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [openId, setOpenId] = useState(null)
  const manager = canAssign(me)

  const base = useMemo(() => {
    const list = tab === 'mine'
      ? tasks.filter((t) => t.task_assignees.some((a) => a.user_id === me.id))
      : tasks.filter((t) => t.created_by === me.id)
    const nq = normalize(q)
    return list
      .filter((t) => !role || t.assigned_as === role)
      .filter((t) => !nq || normalize(t.title + ' ' + t.description).includes(nq))
      .map((t) => {
        const mine = t.task_assignees.find((a) => a.user_id === me.id)
        return { t, st: tab === 'mine' ? personStatus(t, mine) : taskStatus(t) }
      })
  }, [tasks, me.id, tab, q, role])

  const by = (k) => base.filter((x) => x.st === k)
  const done = base.filter((x) => x.st === 'done' || x.st === 'late_done')
    .sort((a, b) => new Date(b.t.created_at) - new Date(a.t.created_at))
  const groups = [
    { key: 'returned', label: 'Cần làm lại', items: by('returned') },
    { key: 'overdue', label: 'Quá hạn', items: by('overdue') },
    { key: 'soon', label: 'Sắp đến hạn (≤ 3 ngày)', items: by('soon') },
    { key: 'ok', label: 'Đang thực hiện', items: by('ok') },
    { key: 'review', label: 'Đã nộp – chờ duyệt kết quả', items: by('review') },
    { key: 'done', label: 'Đã hoàn thành', items: done, collapsed: true },
  ]
  const overdue = by('overdue').length
  const soon = by('soon').length
  const returnedMine = by('returned')
  const nav = useNavigate()
  const openTask = tasks.find((t) => t.id === openId)
  const myTaskIds = new Set(tasks.filter((t) => t.created_by === me.id).map((t) => t.id))
  const extToReview = extensions.filter((x) => x.status === 'pending' && myTaskIds.has(x.task_id)).length
  const toApprove = tasks.filter((t) => t.requires_approval && myTaskIds.has(t.id)).reduce((n, t) => n + t.task_assignees.filter((a) => a.done_at && a.review_status === 'pending').length, 0)

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Việc của tôi</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => exportTasks(base.map((x) => x.t), byId, tab === 'mine' ? 'viec-cua-toi' : 'viec-toi-da-giao')}>
          <Icon name="download" size={15} /> Xuất Excel
        </button>
      </div>

      <ExamReminder tasks={tasks} me={me} onOpen={setOpenId} />

      {(overdue > 0 || soon > 0 || extToReview > 0 || toApprove > 0 || (tab === 'mine' && returnedMine.length > 0)) && (
        <div className="alerts">
          {tab === 'mine' && returnedMine.map(({ t }) => {
            const a = t.task_assignees.find((x) => x.user_id === me.id)
            return <button key={t.id} className="alert alert-warn" onClick={() => setOpenId(t.id)}>↻ Cần làm lại: <b>{t.title}</b>{a?.review_note && <> — “{a.review_note}”</>}</button>
          })}
          {toApprove > 0 && <button className="alert alert-warn" onClick={() => nav('/duyet-ket-qua')}>🔍 <b>{toApprove}</b> kết quả chờ bạn duyệt</button>}
          {extToReview > 0 && <button className="alert alert-warn" style={{ cursor: 'pointer' }} onClick={() => setTab('created')}>⏱ <b>{extToReview}</b> yêu cầu gia hạn chờ bạn duyệt — mở việc để duyệt</button>}
          {overdue > 0 && <div className="alert alert-err pulse">⚠ {tab === 'mine' ? 'Bạn có' : 'Có'} <b>{overdue}</b> việc quá hạn chưa hoàn thành</div>}
          {soon > 0 && <div className="alert alert-warn">⏳ <b>{soon}</b> việc sắp đến hạn trong 3 ngày tới</div>}
        </div>
      )}

      <div className="toolbar">
        {manager && (
          <div className="seg-sm">
            <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>Được giao</button>
            <button className={tab === 'created' ? 'on' : ''} onClick={() => setTab('created')}>Tôi đã giao</button>
          </div>
        )}
        <input className="input search" placeholder="Tìm việc…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Mọi nguồn giao</option>
          {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {base.length === 0
        ? <Empty>{tab === 'mine' ? 'Chưa có việc nào được giao cho bạn.' : 'Bạn chưa giao việc nào.'}</Empty>
        : <TaskGroups key={tab} groups={groups} mode={tab === 'mine' ? 'mine' : 'board'} onOpen={setOpenId} />}

      {openTask && <TaskDetail task={openTask} onClose={() => setOpenId(null)} />}
    </div>
  )
}

// Nhắc lịch coi thi / hạn nộp đề của tôi: hôm nay, ngày mai, 7 ngày tới
export const REMIND_RE = /^(Coi thi|Ra đề|Phản biện đề):/
function ExamReminder({ tasks, me, onOpen }) {
  const day = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime() }
  const today = day(new Date())
  const items = tasks.filter((t) => REMIND_RE.test(t.title) && t.task_assignees.some((a) => a.user_id === me.id && !a.done_at))
    .map((t) => ({ t, diff: Math.round((day(t.deadline) - today) / 86400000) }))
    .filter((x) => x.diff >= 0 && x.diff <= 7)
    .sort((a, b) => new Date(a.t.deadline) - new Date(b.t.deadline))
  if (!items.length) return null
  const when = (d) => (d === 0 ? 'Hôm nay' : d === 1 ? 'Ngày mai' : `${d} ngày nữa`)
  return (
    <div className="exam-remind">
      <div className="er-head">📅 Lịch coi thi & hạn nộp đề của bạn <span className="muted small">(7 ngày tới)</span></div>
      {items.map(({ t, diff }) => (
        <button key={t.id} type="button" className={`er-row ${diff <= 1 ? 'er-hot' : ''}`} onClick={() => onOpen(t.id)}>
          <span className="er-when">{when(diff)}</span>
          <span className="er-title">{t.title}</span>
        </button>
      ))}
    </div>
  )
}
