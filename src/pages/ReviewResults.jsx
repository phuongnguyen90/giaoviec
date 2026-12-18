import { useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Empty } from '../components/ui'
import TaskDetail from '../components/TaskDetail'
import { displayName, effDeadline, fmtDateTime, fmtSize, normalize } from '../lib/utils'

// Người giao việc duyệt kết quả của các việc "Cần duyệt kết quả": Đạt hoặc Trả lại kèm lý do
export default function ReviewResults() {
  const { me, tasks, byId, openEvidence, reload, notify } = useApp()
  const [tab, setTab] = useState('wait')
  const [q, setQ] = useState('')
  const [reason, setReason] = useState({})
  const [busy, setBusy] = useState('')
  const [openId, setOpenId] = useState(null)

  const mineTasks = tasks.filter((t) => t.requires_approval && (t.created_by === me.id || me.is_admin))
  const rows = mineTasks.flatMap((t) => t.task_assignees.map((a) => ({ t, a })))
    .filter(({ t, a }) => !q || normalize(`${t.title} ${displayName(byId[a.user_id])}`).includes(normalize(q)))
  const wait = rows.filter(({ a }) => a.done_at && a.review_status !== 'approved').sort((x, y) => new Date(x.a.done_at) - new Date(y.a.done_at))
  const done = rows.filter(({ a }) => a.review_status === 'approved' || a.review_status === 'returned')
    .sort((x, y) => new Date(y.a.reviewed_at || 0) - new Date(x.a.reviewed_at || 0))
  const notYet = rows.filter(({ a }) => !a.done_at && a.review_status !== 'returned')

  const act = async (t, a, ok) => {
    const note = (reason[t.id + a.user_id] || '').trim()
    if (!ok && !note) return notify('Ghi lý do trả lại để người thực hiện biết cần sửa gì', 'err')
    setBusy(t.id + a.user_id)
    const { error } = await supabase.rpc('review_result', { p_task: t.id, p_users: [a.user_id], p_ok: ok, p_note: note })
    setBusy('')
    if (error) return notify(error.message, 'err')
    notify(ok ? `Đã duyệt Đạt: ${displayName(byId[a.user_id])}` : `Đã trả lại: ${displayName(byId[a.user_id])}`)
    reload()
  }

  return (
    <div>
      <div className="page-head"><h2 className="page-title">Duyệt kết quả công việc</h2></div>
      <p className="muted small" style={{ marginTop: -6 }}>Dành cho việc bạn giao có bật "Cần duyệt kết quả". Đạt ⇒ hoàn thành. Trả lại ⇒ người thực hiện thấy lý do, sửa và nộp lại.</p>
      <div className="toolbar">
        <div className="seg-sm">
          <button className={tab === 'wait' ? 'on' : ''} onClick={() => setTab('wait')}>Chờ duyệt ({wait.length})</button>
          <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>Đã xử lý ({done.length})</button>
          <button className={tab === 'not' ? 'on' : ''} onClick={() => setTab('not')}>Chưa nộp ({notYet.length})</button>
        </div>
        <input className="input input-sm" style={{ maxWidth: 260 }} placeholder="Tìm việc, người thực hiện…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {tab === 'wait' && (wait.length === 0 ? <Empty>Không có kết quả nào chờ duyệt.</Empty> : (
        <div className="review-grid">{wait.map(({ t, a }) => {
          const files = (t.evidences || []).filter((e) => e.user_id === a.user_id)
          const late = new Date(a.done_at) > new Date(effDeadline(t, a))
          const k = t.id + a.user_id
          return (
            <article key={k} className="rv-card">
              <div className="rv-head">
                <button className="link strong" onClick={() => setOpenId(t.id)}>{t.title}</button>
                {a.return_count > 0 && <span className="tag tag-sm">Nộp lại lần {a.return_count}</span>}
              </div>
              <div className="rv-who"><b>{displayName(byId[a.user_id])}</b> · nộp {fmtDateTime(a.done_at)} {late ? <span className="badge st-late">Trễ hạn</span> : <span className="badge st-done">Đúng hạn</span>}</div>
              <ul className="files">{files.map((f) => <li key={f.id}><button className="link" onClick={() => openEvidence(f)}>📎 {f.name}</button> <span className="muted small">{fmtSize(f.size)}</span></li>)}</ul>
              {a.note && <div className="muted small">Ghi chú: “{a.note}”</div>}
              <textarea className="input" rows={2} placeholder="Nhận xét / lý do trả lại (bắt buộc khi trả lại)" value={reason[k] || ''} onChange={(e) => setReason({ ...reason, [k]: e.target.value })} />
              <div className="rv-actions">
                <button className="btn btn-sm btn-danger-ghost" disabled={busy === k} onClick={() => act(t, a, false)}>↩ Trả lại</button>
                <button className="btn btn-sm btn-primary" disabled={busy === k} onClick={() => act(t, a, true)}>✓ Đạt</button>
              </div>
            </article>
          )
        })}</div>
      ))}

      {tab === 'done' && (done.length === 0 ? <Empty>Chưa có kết quả nào được xử lý.</Empty> : (
        <div className="table-wrap"><table className="table compact stack">
          <thead><tr><th>Việc</th><th>Người thực hiện</th><th>Kết quả duyệt</th><th>Nhận xét</th><th>Lúc</th></tr></thead>
          <tbody>{done.map(({ t, a }) => (
            <tr key={t.id + a.user_id} className="row-link" onClick={() => setOpenId(t.id)}>
              <td data-l="Việc" className="strong">{t.title}</td><td data-l="Người">{displayName(byId[a.user_id])}</td>
              <td data-l="Kết quả">{a.review_status === 'approved' ? <span className="badge st-done">Đạt</span> : <span className="badge st-overdue">Đã trả lại{a.return_count > 1 ? ` (${a.return_count} lần)` : ''}</span>}</td>
              <td data-l="Nhận xét" className="small">{a.review_note}</td><td data-l="Lúc" className="nowrap small">{fmtDateTime(a.reviewed_at)}</td>
            </tr>))}</tbody>
        </table></div>
      ))}

      {tab === 'not' && (notYet.length === 0 ? <Empty>Mọi người đều đã nộp.</Empty> : (
        <div className="table-wrap"><table className="table compact stack">
          <thead><tr><th>Việc</th><th>Người thực hiện</th><th>Hạn</th></tr></thead>
          <tbody>{notYet.map(({ t, a }) => (
            <tr key={t.id + a.user_id} className="row-link" onClick={() => setOpenId(t.id)}>
              <td data-l="Việc" className="strong">{t.title}</td><td data-l="Người">{displayName(byId[a.user_id])}</td>
              <td data-l="Hạn" className="nowrap small">{fmtDateTime(effDeadline(t, a))}</td>
            </tr>))}</tbody>
        </table></div>
      ))}
      {openId && <TaskDetail task={tasks.find((t) => t.id === openId)} onClose={() => setOpenId(null)} />}
    </div>
  )
}
