import { useEffect, useState } from 'react'
import ShotPicker from './ShotPicker'
import ReviewModal from './ReviewModal'
import { attachToTasks, signedUrls } from '../lib/taskfiles'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Modal, StatusBadge, Progress } from './ui'
import MyAction from './MyAction'
import {
  deptName, displayName, effDeadline, isDone, fmtDateTime, fmtSize, personStatus, progress, relativeDeadline, roleName, taskStatus, toLocalInput,
} from '../lib/utils'

function plusDays(base, d) {
  const x = new Date(Math.max(Date.now(), new Date(base || Date.now()).getTime()))
  x.setDate(x.getDate() + d); x.setHours(17, 0, 0, 0)
  return toLocalInput(x)
}

export default function TaskDetail({ task, onClose }) {
  const { me, byId, extensions, openEvidence, deleteTask, reload, notify } = useApp()
  const nav = useNavigate()
  const [extFor, setExtFor] = useState(null)
  const [extDate, setExtDate] = useState('')
  const [askOpen, setAskOpen] = useState(false)
  const [showOthers, setShowOthers] = useState(false)
  const [rvFor, setRvFor] = useState(null)
  const [ask, setAsk] = useState({ date: plusDays(task?.deadline, 3), reason: '' })
  if (!task) return null

  const pr = progress(task)
  const st = taskStatus(task)
  const creator = byId[task.created_by]
  const isCreator = task.created_by === me.id || me.is_admin
  // Người được giao chỉ thấy phần của mình; danh sách mọi người chỉ hiện cho người giao (hoặc khi tự mở xem)
  const mine = task.task_assignees.find((a) => a.user_id === me.id)
  // Người phụ trách chính: thấy tình hình cả nhóm để đôn đốc, báo cáo
  const showAll = isCreator || !!mine?.is_lead
  const leads = task.task_assignees.filter((a) => a.is_lead)
  const reqs = extensions.filter((x) => x.task_id === task.id)
  const pendingReqs = reqs.filter((x) => x.status === 'pending')
  const myPending = pendingReqs.find((x) => x.user_id === me.id)
  const myLast = reqs.find((x) => x.user_id === me.id && x.status !== 'pending')
  const rows = [...task.task_assignees].sort((a, b) => Number(!!b.is_lead) - Number(!!a.is_lead) ||
    Number(isDone(task, a)) - Number(isDone(task, b)) || displayName(byId[a.user_id]).localeCompare(displayName(byId[b.user_id]), 'vi'))
  const overdueIds = task.task_assignees.filter((a) => personStatus(task, a) === 'overdue').map((a) => a.user_id)

  const rpc = async (fn, args, ok) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) { notify(error.message, 'err'); return false }
    notify(ok); reload(); return true
  }
  const waiting = task.task_assignees.filter((a) => task.requires_approval && a.done_at && a.review_status !== 'approved')
  const review = async (users, ok) => {
    let note = ''
    if (!ok) { note = prompt('Nội dung cần bổ sung / làm lại (người thực hiện sẽ thấy):', ''); if (!note?.trim()) return }
    await rpc('review_result', { p_task: task.id, p_users: users, p_ok: ok, p_note: note }, ok ? `Đã duyệt Đạt ${users.length} kết quả` : 'Đã gửi đề nghị làm lại')
  }
  const openExtend = (ids) => { setExtFor(ids); setExtDate(plusDays(task.deadline, 3)) }

  return (
    <Modal title={task.title} onClose={onClose} wide>
      {rvFor && <ReviewModal task={task} a={rvFor} onClose={() => setRvFor(null)} />}
      <div className="detail-meta">
        <div><span className="muted">Giao bởi:</span> {displayName(creator)} <span className="tag tag-role">{roleName(task.assigned_as)}</span></div>
        {leads.length > 0 && <div><span className="muted">Phụ trách chính:</span> <b>{leads.map((a) => displayName(byId[a.user_id])).join(', ')}</b> <span className="muted small">(đôn đốc, báo cáo kết quả)</span></div>}
        <div><span className="muted">Hạn chót chung:</span> <b>{fmtDateTime(task.deadline)}</b> <span className="muted">({relativeDeadline(task.deadline)})</span></div>
        <div><span className="muted">Ngày giao:</span> {fmtDateTime(task.created_at)}</div>
        <div><span className="muted">Minh chứng:</span> {task.requires_evidence ? 'Bắt buộc' : 'Không bắt buộc'}{task.requires_approval && <span className="tag tag-review" style={{ marginLeft: 6 }}>Cần duyệt kết quả</span>}</div>
        {(showAll || !mine) && <div className="detail-status"><StatusBadge status={st} /> <Progress done={pr.done} total={pr.total} /></div>}
      </div>
      {task.description && <div className="desc">{task.description}</div>}
      <TaskFiles task={task} canAdd={isCreator} />
      {task.document_id && (
        <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={async () => {
          const { data: d } = await supabase.from('documents').select('file_path, external_url, file_name').eq('id', task.document_id).maybeSingle()
          if (d?.file_path) {
            const { data } = await supabase.storage.from('docs').createSignedUrl(d.file_path, 600)
            if (data) window.open(data.signedUrl, '_blank', 'noopener')
          } else if (d?.external_url) window.open(d.external_url, '_blank', 'noopener')
          else notify('Không mở được văn bản (có thể đã chuyển lưu trữ)', 'err')
        }}>📄 Văn bản kèm theo</button>
      )}

      {mine && (
        <div className="panel" style={{ marginTop: 12, marginBottom: 0, padding: 12, background: 'var(--mint-25)' }}>
          <div className="row-gap">
            <b>Phần của bạn</b>
            {mine.is_lead && <span className="lead-tag">★ Bạn phụ trách chính — đôn đốc {task.task_assignees.length - 1} thành viên, báo cáo kết quả</span>}
            <StatusBadge status={personStatus(task, mine)} />
            {mine.extended_deadline && <span className="tag tag-role">Đã gia hạn đến {fmtDateTime(mine.extended_deadline)}</span>}
            <span className="spacer" />
            {!mine.done_at && !myPending && <button className="btn btn-xs" onClick={() => setAskOpen(!askOpen)}>Xin gia hạn</button>}
            {myPending && <span className="badge st-soon">Chờ duyệt gia hạn đến {fmtDateTime(myPending.requested_deadline)}</span>}
          </div>
          {myLast && !myPending && myLast.status === 'rejected' && (
            <div className="small text-red" style={{ marginTop: 4 }}>Yêu cầu gia hạn gần nhất không được duyệt{myLast.review_note && `: “${myLast.review_note}”`}</div>
          )}
          {askOpen && (
            <div className="row-gap" style={{ marginTop: 8 }}>
              <input className="input input-sm" style={{ width: 200 }} type="datetime-local" value={ask.date} onChange={(e) => setAsk({ ...ask, date: e.target.value })} />
              <input className="input input-sm" style={{ flex: 1, minWidth: 180 }} placeholder="Lý do xin gia hạn" value={ask.reason} onChange={(e) => setAsk({ ...ask, reason: e.target.value })} />
              <button className="btn btn-xs btn-primary" onClick={async () => {
                if (await rpc('request_extension', { p_task: task.id, p_deadline: new Date(ask.date).toISOString(), p_reason: ask.reason }, 'Đã gửi yêu cầu gia hạn đến người giao việc')) setAskOpen(false)
              }}>Gửi</button>
            </div>
          )}
          <MyAction task={task} />
        </div>
      )}

      {isCreator && pendingReqs.length > 0 && (
        <>
          <h4 className="section-title">Yêu cầu gia hạn chờ duyệt <span className="count count-red">{pendingReqs.length}</span></h4>
          <div className="table-wrap">
            <table className="table stack compact">
              <tbody>{pendingReqs.map((r) => <ExtReqRow key={r.id} r={r} rpc={rpc} />)}</tbody>
            </table>
          </div>
        </>
      )}

      {!showAll && mine && (
        <button className="link small" style={{ marginTop: 12 }} onClick={() => setShowOthers(!showOthers)}>
          {showOthers ? '▾ Ẩn tình hình chung' : `▸ Xem tình hình chung (${pr.done}/${pr.total} người đã xong)`}
        </button>
      )}
      {(showAll || showOthers || !mine) && <>
      <div className="row-gap" style={{ marginTop: 16 }}>
        <h4 className="section-title" style={{ margin: 0 }}>Tình trạng thực hiện</h4>
        <span className="spacer" />
        {isCreator && overdueIds.length > 0 && (
          <button className="btn btn-xs btn-gold" onClick={() => openExtend(overdueIds)}>Gia hạn cho {overdueIds.length} người quá hạn</button>
        )}
      </div>
      {extFor && (
        <div className="alert alert-info" style={{ marginTop: 8 }}>
          Gia hạn cho {extFor.length} người đến
          <input className="input input-sm" style={{ width: 200 }} type="datetime-local" value={extDate} onChange={(e) => setExtDate(e.target.value)} />
          <button className="btn btn-xs btn-primary" onClick={async () => {
            if (await rpc('extend_deadline', { p_task: task.id, p_users: extFor, p_deadline: new Date(extDate).toISOString() }, 'Đã gia hạn')) setExtFor(null)
          }}>Xác nhận</button>
          <button className="btn btn-xs btn-ghost" onClick={() => setExtFor(null)}>Hủy</button>
        </div>
      )}
      {isCreator && task.requires_approval && waiting.length > 0 && (
        <div className="alert alert-warn" style={{ marginTop: 8 }}>
          🔍 <b>{waiting.length}</b> kết quả chờ bạn duyệt
          <span className="spacer" />
          <button className="btn btn-xs btn-all" onClick={() => review(waiting.map((a) => a.user_id), true)}>✓✓ Đạt tất cả {waiting.length}</button>
        </div>
      )}
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="table stack">
          <thead>
            <tr><th>Người thực hiện</th><th>Bộ môn</th><th>Trạng thái</th><th>Hạn</th><th>Hoàn thành</th><th>Minh chứng / ghi chú</th>{isCreator && <th />}</tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const p = byId[a.user_id]
              const files = (task.evidences || []).filter((e) => e.user_id === a.user_id)
              return (
                <tr key={a.user_id} className={isDone(task, a) ? 'row-done' : ''}>
                  <td className={isDone(task, a) ? 'strike strong' : 'strong'}>{a.is_lead && <span className="lead-tag" title="Phụ trách chính">★ Phụ trách</span>}{displayName(p)}</td>
                  <td data-l="Bộ môn">{p?.department || '—'}</td>
                  <td><StatusBadge status={personStatus(task, a)} /></td>
                  <td data-l="Hạn" className="nowrap small">{fmtDateTime(effDeadline(task, a))}{a.extended_deadline && <div><span className="tag tag-role tag-sm">Đã gia hạn</span></div>}</td>
                  <td data-l="Hoàn thành" className="small">{fmtDateTime(a.done_at)}</td>
                  <td>
                    {files.map((f) => (
                      <div key={f.id}><button className="link small" onClick={() => openEvidence(f)}>{f.name}</button> <span className="muted small">{fmtSize(f.size)}</span></div>
                    ))}
                    {a.note && <div className="muted note small">“{a.note}”</div>}
                    {task.requires_approval && a.review_note && <div className={`small ${a.review_status === 'returned' ? 'text-orange' : 'text-green'}`}>{a.review_status === 'returned' ? `↻ Cần làm lại${a.return_count > 1 ? ` (lần ${a.return_count})` : ''}: ` : '✓ '}{a.review_note}</div>}
                  </td>
                  {isCreator && (
                    <td className="act-col">
                      {task.requires_approval && a.done_at && a.review_status !== 'approved' && <>
                        <button className="btn btn-xs btn-primary" onClick={() => setRvFor(a)}>✎ Xem & duyệt</button>
                      </>}
                      {task.requires_approval && a.review_status === 'approved' && <button className="btn btn-xs btn-ghost" title="Đề nghị làm lại kết quả đã duyệt" onClick={() => setRvFor(a)}>↩</button>}
                      {!a.done_at && <button className="btn btn-xs" onClick={() => openExtend([a.user_id])}>Gia hạn</button>}
                      {a.extended_deadline && !a.done_at && (
                        <button className="btn btn-xs btn-ghost" onClick={() => rpc('extend_deadline', { p_task: task.id, p_users: [a.user_id], p_deadline: null }, 'Đã bỏ gia hạn')}>Bỏ</button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">Bộ môn: {['PPT', 'HTTT', 'KHMT'].map((d) => `${d} = ${deptName(d)}`).join(' · ')}</p>
      </>}

      {isCreator && (
        <div className="modal-actions">
          <button className="btn btn-danger-ghost" onClick={async () => {
            if (confirm('Xóa việc này cùng toàn bộ minh chứng? Thao tác không thể hoàn tác.')) { await deleteTask(task); onClose() }
          }}>Xóa việc</button>
          <div className="spacer" />
          <button className="btn" onClick={() => nav(`/giao-viec/${task.id}`)}>Sửa việc / đổi hạn chung</button>
        </div>
      )}
    </Modal>
  )
}

function ExtReqRow({ r, rpc }) {
  const { byId } = useApp()
  const [date, setDate] = useState(toLocalInput(r.requested_deadline))
  const [note, setNote] = useState('')
  return (
    <tr>
      <td className="strong">{displayName(byId[r.user_id])}<div className="muted small">Gửi lúc {fmtDateTime(r.created_at)}</div></td>
      <td data-l="Lý do" className="small">{r.reason || '—'}</td>
      <td><input className="input input-sm" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} /></td>
      <td><input className="input input-sm" placeholder="Ý kiến" value={note} onChange={(e) => setNote(e.target.value)} /></td>
      <td className="nowrap">
        <button className="btn btn-xs btn-primary" onClick={() => rpc('review_extension', { p_id: r.id, p_approve: true, p_deadline: new Date(date).toISOString(), p_note: note }, 'Đã duyệt gia hạn')}>Duyệt</button>{' '}
        <button className="btn btn-xs btn-danger-ghost" onClick={() => rpc('review_extension', { p_id: r.id, p_approve: false, p_deadline: null, p_note: note }, 'Đã từ chối gia hạn')}>Từ chối</button>
      </td>
    </tr>
  )
}

// Ảnh chụp màn hình / tệp người giao đính kèm; người giao dán thêm ảnh ngay tại đây
function TaskFiles({ task, canAdd }) {
  const { notify, reload } = useApp()
  const files = task.task_files || []
  const [urls, setUrls] = useState({})
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState(null)
  const key = files.map((f) => f.path).join('|')
  useEffect(() => { signedUrls([...new Set(files.map((f) => f.path))]).then(setUrls) }, [key]) // eslint-disable-line
  const add = async (list) => {
    setBusy(true)
    try { await attachToTasks([task.id], list); notify(`Đã đính kèm ${list.length} tệp`); await reload() } catch (e) { notify(e.message, 'err') }
    setBusy(false)
  }
  if (!files.length && !canAdd) return null
  return (
    <div className="task-files">
      {files.length > 0 && (
        <div className="shot-list">
          {files.map((f) => (
            f.mime?.startsWith('image/')
              ? <button key={f.id} className="shot-item" title={f.name} onClick={() => setView(urls[f.path])}>{urls[f.path] ? <img src={urls[f.path]} alt={f.name} /> : <span className="spinner" />}</button>
              : <a key={f.id} className="shot-item shot-file" href={urls[f.path]} target="_blank" rel="noopener">📄<span>{f.name}</span></a>
          ))}
        </div>
      )}
      {canAdd && <ShotPicker compact files={[]} busy={busy} onAdd={add} onRemove={() => {}} />}
      {view && <div className="lightbox" onClick={() => setView(null)}><img src={view} alt="" /></div>}
    </div>
  )
}
