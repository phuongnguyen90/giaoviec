import { useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { Empty } from '../components/ui'
import { TaskGroups } from '../components/TaskList'
import TaskDetail from '../components/TaskDetail'
import Icon from '../components/Icons'
import { DEPARTMENTS, ROLES } from '../lib/constants'
import { displayName, normalize, taskStatus, isExamTask, relativeDeadline, shortName, fmtDateTime, roleName } from '../lib/utils'
import { exportTasks } from '../lib/exporters'

export default function Board() {
  const { tasks, byId, me } = useApp()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [dept, setDept] = useState('')
  const [role, setRole] = useState('')
  const [person, setPerson] = useState('')
  const [onlyMine, setOnlyMine] = useState(false)
  const [openId, setOpenId] = useState(null)

  const withSt = useMemo(() => tasks.filter((t) => !isExamTask(t)).map((t) => ({ t, st: taskStatus(t) })), [tasks])
  const counts = useMemo(() => {
    const c = { all: withSt.length, ok: 0, soon: 0, overdue: 0, done: 0, late_done: 0 }
    withSt.forEach(({ st }) => c[st]++)
    return c
  }, [withSt])

  const filtered = withSt.filter(({ t, st }) => {
    const fin = st === 'done' || st === 'late_done'
    if (status === 'active' && fin) return false
    if (status === 'completed' && !fin) return false
    if (['overdue', 'soon', 'ok'].includes(status) && st !== status) return false
    if (role && t.assigned_as !== role) return false
    if (onlyMine && t.created_by !== me.id) return false
    if (dept && !t.task_assignees.some((a) => byId[a.user_id]?.department === dept)) return false
    if (person && !t.task_assignees.some((a) => a.user_id === person)) return false
    if (q) {
      const hay = normalize(t.title + ' ' + t.description + ' ' + t.task_assignees.map((a) => byId[a.user_id]?.full_name).join(' '))
      if (!hay.includes(normalize(q))) return false
    }
    return true
  })

  const by = (k) => filtered.filter((x) => x.st === k)
  // Hai cột nổi bật: việc mới giao (7 ngày, mới nhất lên đầu) và việc quá hạn (trễ lâu nhất lên đầu)
  const fresh = filtered.filter((x) => x.st !== 'done' && x.st !== 'late_done' && Date.now() - new Date(x.t.created_at) < NEW_DAYS * DAY)
    .sort((a, b) => new Date(b.t.created_at) - new Date(a.t.created_at))
  const late = filtered.filter((x) => x.st === 'overdue' || x.st === 'returned')
    .sort((a, b) => (a.st === 'returned') - (b.st === 'returned') || new Date(a.t.deadline) - new Date(b.t.deadline))
  const showSplit = status === 'active' || status === 'all'
  const groups = [
    !showSplit && { key: 'returned', label: 'Cần làm lại', items: by('returned') },
    !showSplit && { key: 'overdue', label: 'Quá hạn', items: by('overdue') },
    { key: 'soon', label: 'Sắp đến hạn', items: by('soon') },
    { key: 'ok', label: 'Đang thực hiện', items: by('ok') },
    { key: 'review', label: 'Đã nộp – chờ duyệt kết quả', items: by('review') },
    { key: 'done', label: 'Đã hoàn thành',
      items: filtered.filter((x) => x.st === 'done' || x.st === 'late_done').sort((a, b) => new Date(b.t.created_at) - new Date(a.t.created_at)),
      collapsed: status !== 'completed' },
  ].filter(Boolean)
  const people = Object.values(byId).filter((p) => p.active && !p.is_service).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'vi'))
  const openTask = tasks.find((t) => t.id === openId)
  const pick = (s) => setStatus(status === s ? 'all' : s)
  const S = ({ s, tone, val, label }) => (
    <button className={`stat ${tone || ''}`} onClick={() => pick(s)} style={{ textAlign: 'left', outline: status === s ? '2px solid var(--gold)' : 'none' }}>
      <div className="stat-val">{val}</div><div className="stat-lbl">{label}</div>
    </button>
  )

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Bảng việc toàn khoa</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => exportTasks(filtered.map((x) => x.t), byId, 'bang-viec-toan-khoa')}>
          <Icon name="download" size={15} /> Xuất Excel ({filtered.length})
        </button>
      </div>
      <div className="stats-row">
        <S s="all" val={counts.all} label="Tổng số việc" />
        <S s="ok" tone="stat-blue" val={counts.ok} label="Đang thực hiện" />
        <S s="soon" tone="stat-amber" val={counts.soon} label="Sắp đến hạn" />
        <S s="overdue" tone={counts.overdue ? 'stat-red pulse' : ''} val={counts.overdue} label="Quá hạn" />
        <S s="completed" tone="stat-green" val={counts.done + counts.late_done} label="Hoàn thành" />
      </div>

      <div className="filters">
        <input className="input" placeholder="Tìm theo tên việc, mô tả, người thực hiện…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="active">Chưa hoàn thành</option>
          <option value="overdue">Quá hạn</option>
          <option value="soon">Sắp đến hạn</option>
          <option value="ok">Còn hạn</option>
          <option value="completed">Đã hoàn thành</option>
          <option value="all">Tất cả</option>
        </select>
        <select className="input" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">Mọi bộ môn</option>
          {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Mọi nguồn giao</option>
          {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Mọi người thực hiện</option>
          {people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Việc tôi giao</label>
      </div>

      {filtered.length === 0 ? <Empty>Không có việc phù hợp bộ lọc.</Empty> : (
        <>
          {showSplit && (
            <div className="split2">
              <Pane tone="moi" title="Mới giao" sub={`trong ${NEW_DAYS} ngày, mới nhất ở trên`} items={fresh} byId={byId} onOpen={setOpenId} empty="Chưa có việc mới giao." />
              <Pane tone="tre" title="Quá hạn" sub="trễ lâu nhất ở trên" items={late} byId={byId} onOpen={setOpenId} empty="Không có việc quá hạn." />
            </div>
          )}
          {showSplit && <h3 className="board-all">Các việc còn lại theo trạng thái</h3>}
          <TaskGroups key={status} groups={groups} mode="board" onOpen={setOpenId} />
        </>
      )}
      {openTask && <TaskDetail task={openTask} onClose={() => setOpenId(null)} />}
    </div>
  )
}

const DAY = 86400000
const NEW_DAYS = 7
function ago(v) {
  const m = Math.max(1, Math.round((Date.now() - new Date(v)) / 60000))
  if (m < 60) return `${m} phút trước`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} giờ trước`
  const d = Math.round(h / 24)
  return d === 1 ? 'hôm qua' : `${d} ngày trước`
}

// Một cột danh sách nổi bật, cuộn bên trong để thấy đủ mọi việc
function Pane({ tone, title, sub, items, byId, onOpen, empty }) {
  return (
    <section className={`pane pane-${tone}`}>
      <header><b>{title}</b><span className="count">{items.length}</span><small>{sub}</small></header>
      <div className="pane-list">
        {items.length === 0 && <p className="pane-empty">{empty}</p>}
        {items.map(({ t, st }) => {
          const left = t.task_assignees.filter((a) => !a.done_at)
          const names = left.slice(0, 3).map((a) => shortName(byId[a.user_id])).join(', ') + (left.length > 3 ? ` +${left.length - 3}` : '')
          const isNew = Date.now() - new Date(t.created_at) < DAY
          return (
            <button key={t.id} className="prow" onClick={() => onOpen(t.id)}>
              <span className="prow-main">
                <span className="prow-t">{isNew && tone === 'moi' && <i className="tag-new">Mới</i>}{st === 'returned' && <i className="tag-back">Làm lại</i>}{t.title}</span>
                <span className="prow-m">{roleName(t.assigned_as)}{byId[t.created_by] ? `, giao bởi ${shortName(byId[t.created_by])}` : ''}{names ? `. Chưa xong: ${names}` : ''}</span>
              </span>
              <span className="prow-r">
                {tone === 'moi'
                  ? <><b>{ago(t.created_at)}</b><span>hạn {fmtDateTime(t.deadline)}</span></>
                  : <><b>{relativeDeadline(t.deadline)}</b><span>{left.length}/{t.task_assignees.length} người chưa xong</span></>}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
