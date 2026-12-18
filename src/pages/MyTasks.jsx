import { useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { AssigneeChips, Empty, Progress, StatusBadge } from '../components/ui'
import MyAction from '../components/MyAction'
import TaskDetail from '../components/TaskDetail'
import {
  assigneeStatus, canAssign, displayName, fmtDateTime, progress, relativeDeadline, roleName, taskStatus,
} from '../lib/utils'

export default function MyTasks() {
  const { me, tasks, byId } = useApp()
  const [tab, setTab] = useState('todo')
  const [openId, setOpenId] = useState(null)
  const manager = canAssign(me)

  const mine = useMemo(() => tasks.filter((t) => t.task_assignees?.some((a) => a.user_id === me.id)), [tasks, me.id])
  const myRow = (t) => t.task_assignees.find((a) => a.user_id === me.id)
  const todo = mine.filter((t) => !myRow(t).done_at)
  const done = mine.filter((t) => myRow(t).done_at).sort((a, b) => new Date(myRow(b).done_at) - new Date(myRow(a).done_at))
  const created = tasks.filter((t) => t.created_by === me.id)

  const overdue = todo.filter((t) => assigneeStatus(t.deadline, null) === 'overdue').length
  const soon = todo.filter((t) => assigneeStatus(t.deadline, null) === 'soon').length
  const createdOverdue = created.filter((t) => taskStatus(t) === 'overdue').length

  const list = tab === 'todo' ? todo : tab === 'done' ? done : created
  const openTask = tasks.find((t) => t.id === openId)

  return (
    <div>
      <h2 className="page-title">Việc của tôi</h2>
      {(overdue > 0 || soon > 0) && (
        <div className="alerts">
          {overdue > 0 && <div className="alert alert-err">Bạn có <b>{overdue}</b> việc đã quá hạn chưa hoàn thành.</div>}
          {soon > 0 && <div className="alert alert-warn">Bạn có <b>{soon}</b> việc sắp đến hạn trong 3 ngày tới.</div>}
        </div>
      )}
      <div className="tabs">
        <button className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>Cần làm <span className="count">{todo.length}</span></button>
        <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>Đã xong <span className="count">{done.length}</span></button>
        {manager && (
          <button className={tab === 'created' ? 'on' : ''} onClick={() => setTab('created')}>
            Tôi đã giao <span className={`count ${createdOverdue ? 'count-red' : ''}`}>{created.length}</span>
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <Empty>{tab === 'todo' ? 'Không có việc nào cần làm. 🎉' : tab === 'done' ? 'Chưa có việc đã hoàn thành.' : 'Bạn chưa giao việc nào.'}</Empty>
      ) : (
        <div className="cards">
          {list.map((t) => {
            const row = myRow(t)
            const st = tab === 'created' ? taskStatus(t) : assigneeStatus(t.deadline, row?.done_at)
            const pr = progress(t)
            return (
              <article key={t.id} className={`card card-${st}`}>
                <div className="card-head">
                  <button className="card-title link" onClick={() => setOpenId(t.id)}>{t.title}</button>
                  <StatusBadge status={st} />
                </div>
                <div className="card-meta">
                  <span>Hạn: <b>{fmtDateTime(t.deadline)}</b>{!row?.done_at && tab !== 'created' && <span className="muted"> · {relativeDeadline(t.deadline)}</span>}</span>
                  <span className="muted">Giao bởi {displayName(byId[t.created_by])} ({roleName(t.assigned_as)})</span>
                  {t.requires_evidence && <span className="tag">Cần minh chứng</span>}
                </div>
                {t.description && <p className="card-desc">{t.description}</p>}
                <div className="card-people">
                  <Progress done={pr.done} total={pr.total} />
                  <AssigneeChips task={t} byId={byId} max={12} meId={me.id} />
                </div>
                {tab !== 'created' && <MyAction task={t} compact />}
              </article>
            )
          })}
        </div>
      )}
      {openTask && <TaskDetail task={openTask} onClose={() => setOpenId(null)} />}
    </div>
  )
}
