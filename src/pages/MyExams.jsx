import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Empty } from '../components/ui'
import TaskDetail from '../components/TaskDetail'
import { DocViewer } from '../components/FileView'
import Icon from '../components/Icons'
import { displayName, isExamTask, normalize } from '../lib/utils'

// Công tác thi: coi thi, chấm thi, ra đề, phản biện đề — trang riêng, xếp theo thời gian
const KINDS = [['Coi thi', 'coi'], ['Chấm thi', 'cham'], ['Ra đề', 'de'], ['Phản biện đề', 'pb']]
const kindOf = (t) => t.title.split(':')[0]
const isChung = (t) => /môn chung/i.test(t.title)
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime() }

export default function MyExams() {
  const { me, tasks, byId, setDone } = useApp()
  const tab = 'mine'
  const [scope, setScope] = useState('')
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(null)
  const [docId, setDocId] = useState(null)
  const [showDone, setShowDone] = useState(false)
  const today = dayStart(new Date())

  const rows = useMemo(() => {
    const nq = normalize(q)
    return tasks.filter((t) => isExamTask(t) && (tab === 'mine' ? t.task_assignees.some((a) => a.user_id === me.id) : t.created_by === me.id))
      .filter((t) => !kind || kindOf(t) === kind)
      .filter((t) => !scope || (scope === 'chung') === isChung(t))
      .filter((t) => !nq || normalize(t.title + ' ' + t.description).includes(nq))
      .map((t) => {
        const mine = t.task_assignees.find((a) => a.user_id === me.id)
        const done = tab === 'mine' ? !!mine?.done_at : t.task_assignees.every((a) => a.done_at)
        const diff = Math.round((dayStart(t.deadline) - today) / 86400000)
        const k = kindOf(t)
        const passed = diff < 0 && (k === 'Coi thi' || k === 'Chấm thi')
        return { t, k, diff, done: done || passed, late: !done && !passed && diff < 0 }
      })
      .sort((a, b) => new Date(a.t.deadline) - new Date(b.t.deadline))
  }, [tasks, me.id, tab, kind, scope, q, today])

  const groups = [
    { key: 'late', label: 'Quá hạn nộp', cls: 'g-overdue', items: rows.filter((x) => x.late) },
    { key: 'hot', label: 'Hôm nay & ngày mai', cls: 'g-hot', items: rows.filter((x) => !x.done && !x.late && x.diff <= 1) },
    { key: 'week', label: 'Trong 7 ngày tới', cls: 'g-soon', items: rows.filter((x) => !x.done && x.diff > 1 && x.diff <= 7) },
    { key: 'later', label: 'Sắp tới', cls: 'g-ok', items: rows.filter((x) => !x.done && x.diff > 7) },
  ]
  const doneRows = rows.filter((x) => x.done).reverse()
  const counts = Object.fromEntries(KINDS.map(([k]) => [k, tasks.filter((t) => isExamTask(t) && kindOf(t) === k && (tab === 'mine' ? t.task_assignees.some((a) => a.user_id === me.id && !a.done_at) : t.created_by === me.id) && dayStart(t.deadline) >= today).length]))
  const openTask = tasks.find((t) => t.id === openId)

  const Row = ({ x }) => {
    const t = x.t
    const d = new Date(t.deadline)
    const [subj, ...rest] = t.title.slice(x.k.length + 1).trim().split(' – ')
    const mine = t.task_assignees.find((a) => a.user_id === me.id)
    const others = t.task_assignees.filter((a) => a.user_id !== me.id).map((a) => displayName(byId[a.user_id]))
    return (
      <div className={`ex-row ${x.done ? 'done' : ''} ${x.diff <= 1 && !x.done && !x.late ? 'hot' : ''} ${x.late ? 'late' : ''}`} onClick={() => setOpenId(t.id)}>
        <div className="ex-date"><b>{String(d.getDate()).padStart(2, '0')}</b><span>Th{d.getMonth() + 1}</span></div>
        <div className="ex-body">
          <div className="ex-top">
            <span className={`role-tag rt-${KINDS.find(([k]) => k === x.k)?.[1] || 'coi'}`}>{x.k}</span>
            {x.k === 'Coi thi' && <span className={`ea-tag-${isChung(t) ? 'chung' : 'rieng'}`}>{isChung(t) ? 'Môn chung' : 'Môn riêng'}</span>}
            <span className="ex-when">{x.done ? (x.diff < 0 ? 'Đã qua' : 'Đã xong') : x.late ? 'Quá hạn' : x.diff === 0 ? 'Hôm nay' : x.diff === 1 ? 'Ngày mai' : `${x.diff} ngày nữa`}</span>
          </div>
          <div className="ex-subj">{subj}</div>
          <div className="ex-meta">{rest.join(' · ')}{tab === 'mine' && others.length > 0 && <> · cùng: {others.join(', ')}</>}{tab === 'created' && <> · {t.task_assignees.map((a) => displayName(byId[a.user_id])).join(', ')}</>}</div>
        </div>
        <div className="ex-act" onClick={(e) => e.stopPropagation()}>
          {t.document_id && <button className="ex-ic" title="Xem lịch thi gốc" onClick={() => setDocId(t.document_id)}><Icon name="eye" size={15} /></button>}
          {tab === 'mine' && mine && !x.done && (x.k === 'Ra đề' || x.k === 'Phản biện đề') && <button className="btn btn-xs" onClick={() => setDone(t.id, true)}>✓ Đã nộp</button>}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Công tác thi của tôi</h2>
        <span className="spacer" />
        <Link className="btn btn-sm" to="/coi-thi"><Icon name="exam" size={15} /> Lịch coi thi toàn khoa</Link>
      </div>
      <div className="toolbar">
        <div className="seg-sm">
          <button className={!scope ? 'on' : ''} onClick={() => setScope('')}>Tất cả</button>
          <button className={scope === 'chung' ? 'on' : ''} onClick={() => setScope('chung')}>Môn chung</button>
          <button className={scope === 'rieng' ? 'on' : ''} onClick={() => setScope('rieng')}>Môn riêng</button>
        </div>
        <div className="ex-kinds">
          <button className={!kind ? 'on' : ''} onClick={() => setKind('')}>Mọi việc</button>
          {KINDS.map(([k, c]) => <button key={k} className={`${kind === k ? 'on' : ''} k-${c}`} onClick={() => setKind(kind === k ? '' : k)}>{k}{counts[k] ? <i>{counts[k]}</i> : null}</button>)}
        </div>
        <input className="input search" placeholder="Tìm môn, lớp, phòng…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {rows.length === 0 ? <Empty>{tab === 'mine' ? 'Bạn chưa có lịch coi thi, chấm thi hay hạn ra đề nào.' : 'Bạn chưa phân công tác thi nào.'}</Empty> : (
        <>
          {groups.filter((g) => g.items.length).map((g) => (
            <div key={g.key} className="tlist">
              <div className={`tgroup-h ${g.cls}`}><span>{g.label}</span><span className="count" style={{ background: 'rgba(255,255,255,.6)', color: 'inherit' }}>{g.items.length}</span></div>
              {g.items.map((x) => <Row key={x.t.id} x={x} />)}
            </div>
          ))}
          {doneRows.length > 0 && (
            <div className="tlist">
              <div className="tgroup-h g-done"><span>Đã xong / đã qua</span><span className="count" style={{ background: 'rgba(255,255,255,.6)', color: 'inherit' }}>{doneRows.length}</span><span className="spacer" />
                <button className="link small" style={{ color: 'inherit' }} onClick={() => setShowDone(!showDone)}>{showDone ? 'Thu gọn' : 'Hiện'}</button></div>
              {showDone && doneRows.map((x) => <Row key={x.t.id} x={x} />)}
            </div>
          )}
        </>
      )}
      {openTask && <TaskDetail task={openTask} onClose={() => setOpenId(null)} />}
      {docId && <DocViewer docId={docId} onClose={() => setDocId(null)} />}
    </div>
  )
}
