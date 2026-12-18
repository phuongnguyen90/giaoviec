import { useMemo, useState } from 'react'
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
    .sort((a, b) => new Date(b.t.deadline) - new Date(a.t.deadline))
  const groups = [
    { key: 'overdue', label: 'Quá hạn', items: by('overdue') },
    { key: 'soon', label: 'Sắp đến hạn (≤ 3 ngày)', items: by('soon') },
    { key: 'ok', label: 'Đang thực hiện', items: by('ok') },
    { key: 'done', label: 'Đã hoàn thành', items: done, collapsed: true },
  ]
  const overdue = groups[0].items.length
  const soon = groups[1].items.length
  const openTask = tasks.find((t) => t.id === openId)
  const myTaskIds = new Set(tasks.filter((t) => t.created_by === me.id).map((t) => t.id))
  const extToReview = extensions.filter((x) => x.status === 'pending' && myTaskIds.has(x.task_id)).length

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Việc của tôi</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => exportTasks(base.map((x) => x.t), byId, tab === 'mine' ? 'viec-cua-toi' : 'viec-toi-da-giao')}>
          <Icon name="download" size={15} /> Xuất Excel
        </button>
      </div>

      {(overdue > 0 || soon > 0 || extToReview > 0) && (
        <div className="alerts">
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
