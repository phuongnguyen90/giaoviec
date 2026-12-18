import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Empty } from '../components/ui'
import { TaskGroups } from '../components/TaskList'
import TaskDetail from '../components/TaskDetail'
import { DocViewer } from '../components/FileView'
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
      .filter((t) => !REMIND_RE.test(t.title))
      .filter((t) => !role || t.assigned_as === role)
      .filter((t) => !nq || normalize(t.title + ' ' + t.description).includes(nq))
      .map((t) => {
        const mine = t.task_assignees.find((a) => a.user_id === me.id)
        return { t, st: tab === 'mine' ? personStatus(t, mine) : taskStatus(t) }
      })
  }, [tasks, me.id, tab, q, role])
  const exams = useMemo(() => {
    const nq = normalize(q)
    return tasks.filter((t) => REMIND_RE.test(t.title) && (tab === 'mine' ? t.task_assignees.some((a) => a.user_id === me.id) : t.created_by === me.id))
      .filter((t) => !nq || normalize(t.title).includes(nq))
  }, [tasks, me.id, tab, q])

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

      <div className={`mt-split ${exams.length ? 'has-exam' : ''}`}>
        <div className="mt-main">
          {base.length === 0
            ? <Empty>{tab === 'mine' ? 'Chưa có việc nào được giao cho bạn.' : 'Bạn chưa giao việc nào.'}</Empty>
            : <TaskGroups key={tab} groups={groups} mode={tab === 'mine' ? 'mine' : 'board'} onOpen={setOpenId} />}
        </div>
        {exams.length > 0 && <ExamPanel items={exams} me={me} mine={tab === 'mine'} onOpen={setOpenId} />}
      </div>

      {openTask && <TaskDetail task={openTask} onClose={() => setOpenId(null)} />}
    </div>
  )
}

// Nhắc lịch coi thi / hạn nộp đề của tôi: hôm nay, ngày mai, 7 ngày tới
export const REMIND_RE = /^(Coi thi|Chấm thi|Ra đề|Phản biện đề):/
// Cột riêng: lịch coi thi, ra đề, phản biện đề — không lẫn vào việc chung
function ExamPanel({ items, me, mine, onOpen }) {
  const [showDone, setShowDone] = useState(false)
  const [docId, setDocId] = useState(null)
  const [more, setMore] = useState(false)
  const LIMIT = typeof window !== 'undefined' && window.innerWidth < 640 ? 2 : 4
  const day = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime() }
  const today = day(new Date())
  const doneOf = (t) => (mine ? !!t.task_assignees.find((a) => a.user_id === me.id)?.done_at : t.task_assignees.every((a) => a.done_at))
  const kind = (title) => title.split(':')[0]
  const rows = items.map((t) => ({ t, diff: Math.round((day(t.deadline) - today) / 86400000), done: doneOf(t) }))
  const todo = rows.filter((x) => !x.done && x.diff >= 0).sort((a, b) => new Date(a.t.deadline) - new Date(b.t.deadline))
  // buổi coi thi đã qua coi như xong; ra đề quá hạn thì báo
  const passed = (x) => x.diff < 0 && ['Coi thi', 'Chấm thi'].includes(kind(x.t.title))
  const late = rows.filter((x) => !x.done && x.diff < 0 && !passed(x))
  const done = rows.filter((x) => x.done || passed(x))
  const when = (d) => (d === 0 ? 'Hôm nay' : d === 1 ? 'Ngày mai' : d <= 7 ? `${d} ngày nữa` : (() => { const x = new Date(Date.now() + d * 86400000); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}` })())
  const Row = ({ x }) => (
    <div role="button" tabIndex={0} className={`er-row ${!x.done && x.diff >= 0 ? 'er-up' : ''} ${!x.done && x.diff <= 1 && x.diff >= 0 ? 'er-hot' : ''} ${x.done ? 'er-done' : ''} ${x.diff < 0 && !x.done && !['Coi thi', 'Chấm thi'].includes(kind(x.t.title)) ? 'er-late' : ''} ${passed(x) ? 'er-done' : ''}`} onClick={() => onOpen(x.t.id)}>
      <span className="er-when">{!x.done && x.diff >= 0 && <span className="er-imp" title="Quan trọng" />}{x.done ? '✓' : x.diff < 0 ? (['Coi thi', 'Chấm thi'].includes(kind(x.t.title)) ? 'Đã qua' : 'Quá hạn') : when(x.diff)}</span>
      <span className={`role-tag rt-${{ 'Coi thi': 'coi', 'Chấm thi': 'cham', 'Ra đề': 'de', 'Phản biện đề': 'pb' }[kind(x.t.title)] || 'coi'}`}>{kind(x.t.title)}</span>
      <span className="er-title">{(() => {
        const parts = x.t.title.slice(kind(x.t.title).length + 1).trim().split(' – ')
        return <><b>{parts[0]}</b>{parts.length > 1 && <span className="er-sub">{parts.slice(1).join(' · ')}</span>}</>
      })()}</span>
      {x.t.document_id && <button type="button" className="er-doc" title="Xem lịch thi (cả tệp)" onClick={(e) => { e.stopPropagation(); setDocId(x.t.document_id) }}><Icon name="eye" size={13} /></button>}
    </div>
  )
  return (
    <aside className="exam-remind">
      {docId && <DocViewer docId={docId} onClose={() => setDocId(null)} />}
      <div className="er-head"><span className="er-ic"><Icon name="exam" size={15} /></span>Lịch thi {mine ? 'của tôi' : 'đã giao'} <span className="muted small">· {todo.length} sắp tới</span></div>
      {late.map((x) => <Row key={x.t.id} x={x} />)}
      {(more ? todo : todo.slice(0, Math.max(0, LIMIT - late.length))).map((x) => <Row key={x.t.id} x={x} />)}
      {todo.length + late.length > LIMIT && <button type="button" className="link small er-more" onClick={() => setMore(!more)}>{more ? '▴ Thu gọn' : `▾ Xem thêm ${todo.length + late.length - LIMIT} lịch`}</button>}
      {!todo.length && !late.length && <div className="muted small" style={{ padding: 6 }}>Không còn lịch nào sắp tới.</div>}
      {done.length > 0 && <button type="button" className="link small" style={{ marginTop: 6 }} onClick={() => setShowDone(!showDone)}>{showDone ? '▾' : '▸'} Đã xong / đã qua ({done.length})</button>}
      {showDone && done.map((x) => <Row key={x.t.id} x={x} />)}
    </aside>
  )
}
