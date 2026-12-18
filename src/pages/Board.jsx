import { useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { AssigneeChips, Empty, Progress, StatusBadge, Stat } from '../components/ui'
import TaskDetail from '../components/TaskDetail'
import { DEPARTMENTS, ROLES } from '../lib/constants'
import { displayName, fmtDateTime, normalize, progress, relativeDeadline, roleName, taskStatus } from '../lib/utils'

export default function Board() {
  const { tasks, byId, me } = useApp()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [dept, setDept] = useState('')
  const [role, setRole] = useState('')
  const [person, setPerson] = useState('')
  const [onlyMine, setOnlyMine] = useState(false)
  const [openId, setOpenId] = useState(null)

  const withSt = useMemo(() => tasks.map((t) => ({ t, st: taskStatus(t) })), [tasks])
  const counts = useMemo(() => {
    const c = { all: withSt.length, ok: 0, soon: 0, overdue: 0, done: 0, late_done: 0 }
    withSt.forEach(({ st }) => c[st]++)
    return c
  }, [withSt])

  const filtered = withSt.filter(({ t, st }) => {
    if (status === 'active' && (st === 'done' || st === 'late_done')) return false
    if (status === 'completed' && !(st === 'done' || st === 'late_done')) return false
    if (!['active', 'completed', 'all'].includes(status) && st !== status) return false
    if (role && t.assigned_as !== role) return false
    if (onlyMine && t.created_by !== me.id) return false
    if (dept && !t.task_assignees.some((a) => byId[a.user_id]?.department === dept)) return false
    if (person && !t.task_assignees.some((a) => a.user_id === person)) return false
    if (q) {
      const nq = normalize(q)
      const hay = normalize(t.title + ' ' + t.description + ' ' + t.task_assignees.map((a) => byId[a.user_id]?.full_name).join(' '))
      if (!hay.includes(nq)) return false
    }
    return true
  })

  const people = Object.values(byId).filter((p) => p.active).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'vi'))
  const openTask = tasks.find((t) => t.id === openId)

  return (
    <div>
      <h2 className="page-title">Bảng việc toàn khoa</h2>
      <div className="stats-row">
        <Stat label="Tổng số việc" value={counts.all} />
        <Stat label="Đang thực hiện" value={counts.ok} tone="blue" />
        <Stat label="Sắp đến hạn" value={counts.soon} tone="amber" />
        <Stat label="Quá hạn" value={counts.overdue} tone="red" />
        <Stat label="Hoàn thành" value={counts.done + counts.late_done} tone="green" />
      </div>

      <div className="filters">
        <input className="input" placeholder="Tìm theo tên việc, mô tả, người thực hiện…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="active">Chưa hoàn thành</option>
          <option value="overdue">Quá hạn</option>
          <option value="soon">Sắp đến hạn</option>
          <option value="ok">Đang thực hiện (còn hạn)</option>
          <option value="completed">Đã hoàn thành</option>
          <option value="all">Tất cả</option>
        </select>
        <select className="input" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">Mọi bộ môn</option>
          {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Mọi người giao</option>
          {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Mọi người thực hiện</option>
          {people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Việc tôi giao</label>
      </div>

      {filtered.length === 0 ? <Empty>Không có việc phù hợp bộ lọc.</Empty> : (
        <div className="table-wrap">
          <table className="table board">
            <thead>
              <tr><th>Công việc</th><th>Giao bởi</th><th>Hạn chót</th><th>Trạng thái</th><th>Tiến độ</th><th>Người thực hiện (gạch tên = đã xong)</th></tr>
            </thead>
            <tbody>
              {filtered.map(({ t, st }) => {
                const pr = progress(t)
                return (
                  <tr key={t.id} className={`clickable tr-${st}`} onClick={() => setOpenId(t.id)}>
                    <td className="td-title">
                      <div className="strong">{t.title}</div>
                      {t.requires_evidence && <span className="tag tag-sm">Cần minh chứng</span>}
                    </td>
                    <td className="nowrap"><div>{displayName(byId[t.created_by])}</div><div className="muted small">{roleName(t.assigned_as)}</div></td>
                    <td className="nowrap"><div>{fmtDateTime(t.deadline)}</div>
                      {st !== 'done' && st !== 'late_done' && <div className={`small ${st === 'overdue' ? 'text-red' : 'muted'}`}>{relativeDeadline(t.deadline)}</div>}</td>
                    <td><StatusBadge status={st} /></td>
                    <td><Progress done={pr.done} total={pr.total} /></td>
                    <td><AssigneeChips task={t} byId={byId} max={10} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {openTask && <TaskDetail task={openTask} onClose={() => setOpenId(null)} />}
    </div>
  )
}
