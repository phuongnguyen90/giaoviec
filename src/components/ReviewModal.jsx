import { useEffect, useState } from 'react'
import { useApp } from '../lib/store'
import { supabase, BUCKET } from '../lib/supabase'
import { Modal } from './ui'
import ShotPicker from './ShotPicker'
import { displayName, effDeadline, fmtDateTime, fmtSize } from '../lib/utils'
import { openTaskFile, uploadTaskFiles } from '../lib/taskfiles'

// Cửa sổ duyệt kết quả cỡ lớn: xem đầy đủ bài nộp + lịch sử góp ý, nhập nhận xét dài, đính kèm tệp góp ý
export default function ReviewModal({ task, a, onClose, initial = 'redo' }) {
  const { byId, openEvidence, notify, reload } = useApp()
  const [cur, setCur] = useState(null)
  const [note, setNote] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const ev = (task.evidences || []).filter((e) => e.user_id === a.user_id)
  const history = (task.review_feedback || []).filter((f) => f.user_id === a.user_id).sort((x, y) => new Date(y.created_at) - new Date(x.created_at))
  const late = a.done_at && new Date(a.done_at) > new Date(effDeadline(task, a))
  const canDecide = !!a.done_at
  useEffect(() => { if (!cur && ev.length) setCur(ev[0]) }, [ev.length]) // eslint-disable-line

  const send = async (ok) => {
    if (!ok && !note.trim() && !files.length) return notify('Nhập nội dung cần bổ sung hoặc đính kèm tệp góp ý', 'err')
    setBusy(true)
    try {
      const ups = files.length ? await uploadTaskFiles(files) : []
      const { error } = await supabase.rpc('review_result_fb', { p_task: task.id, p_users: [a.user_id], p_ok: ok, p_note: note.trim(), p_files: ups })
      if (error) throw error
      notify(ok ? `Đã duyệt Đạt: ${displayName(byId[a.user_id])}` : `Đã gửi đề nghị làm lại: ${displayName(byId[a.user_id])}`)
      await reload(); onClose()
    } catch (e) { notify(e.message, 'err') }
    setBusy(false)
  }

  return (
    <Modal title={`Duyệt kết quả — ${displayName(byId[a.user_id])}`} onClose={onClose} wide>
      <div className="rvm">
        <section className="rvm-left">
          <div className="rvm-task">{task.title}</div>
          <div className="small muted">Hạn {fmtDateTime(effDeadline(task, a))}{a.done_at && <> · nộp {fmtDateTime(a.done_at)} {late ? <span className="badge st-late">Trễ</span> : <span className="badge st-done">Đúng hạn</span>}</>}
            {a.return_count > 0 && <span className="tag tag-sm" style={{ marginLeft: 6 }}>Nộp lại lần {a.return_count}</span>}</div>
          <h4 className="rvm-h">Minh chứng đã nộp <span className="muted" style={{ textTransform: 'none', fontWeight: 400 }}>— bấm tên tệp để tải về</span></h4>
          {ev.length ? <>
            <div className="rvm-tabs">{ev.map((f) => (
              <span key={f.id} className={`rvm-tab ${cur?.id === f.id ? 'on' : ''}`}>
                <button className="rvm-tab-view" onClick={() => setCur(f)} title="Xem trước">👁</button>
                <button className="link" onClick={() => openEvidence(f)} title="Tải về">{f.name}</button>
                <span className="muted small">{fmtSize(f.size)}</span>
              </span>))}
            </div>
            {cur && <Preview f={cur} />}
          </> : <p className="muted small">Chưa có tệp.</p>}
          {a.note && <><h4 className="rvm-h">Ghi chú của người thực hiện</h4><div className="rvm-note">{a.note}</div></>}
          {history.length > 0 && <>
            <h4 className="rvm-h">Các lần góp ý trước</h4>
            {history.map((h) => <FeedbackItem key={h.id} f={h} who={byId[h.created_by]} />)}
          </>}
        </section>
        <section className="rvm-right">
          <label className="field">Nhận xét / nội dung cần bổ sung
            <textarea className="input rvm-text" value={note} onChange={(e) => setNote(e.target.value)} autoFocus
              placeholder={'Ví dụ:\n1. Bổ sung ma trận CLO–PLO ở mục 3.\n2. Sửa lại thang điểm câu 2.'} />
          </label>
          <div className="field"><span>Tệp góp ý <span className="muted small" style={{ fontWeight: 400 }}>(tệp đã sửa / ghi chú, nếu có)</span></span>
            <ShotPicker simple files={files} busy={busy} onAdd={(l) => setFiles((x) => [...x, ...l])} onRemove={(i) => setFiles((x) => x.filter((_, j) => j !== i))} />
          </div>
          <div className="rvm-actions">
            <button className="btn btn-ghost" onClick={onClose}>Đóng</button>
            <span className="spacer" />
            <button className={`btn ${initial === 'redo' ? 'btn-warn' : ''}`} disabled={busy || !canDecide} onClick={() => send(false)}>↻ Gửi đề nghị làm lại</button>
            <button className={`btn ${initial === 'ok' ? 'btn-primary' : ''}`} disabled={busy || !canDecide} onClick={() => send(true)}>✓ Đạt{note.trim() || files.length ? ' (kèm nhận xét)' : ''}</button>
          </div>
          {!canDecide && <p className="muted small">Người thực hiện chưa nộp kết quả.</p>}
        </section>
      </div>
    </Modal>
  )
}

export function FeedbackItem({ f, who }) {
  return (
    <div className={`fb-item ${f.decision === 'returned' ? 'fb-redo' : 'fb-ok'}`}>
      <div className="fb-head"><b>{f.decision === 'returned' ? '↻ Cần làm lại' : '✓ Đạt'}</b>
        <span className="muted small">{who ? displayName(who) + ' · ' : ''}{fmtDateTime(f.created_at)}</span></div>
      {f.note && <div className="fb-note">{f.note}</div>}
      {f.files?.length > 0 && <div className="fb-files">{f.files.map((x, i) => <button key={i} className="link small" onClick={() => openTaskFile(x.path, x.name)}>📎 {x.name}</button>)}</div>}
    </div>
  )
}

// Xem trước trực tuyến: ảnh, PDF hiển thị trực tiếp; Word/Excel/PowerPoint qua trình xem Office trực tuyến
const OFFICE = /\.(docx?|xlsx?|pptx?)$/i
const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i
function Preview({ f }) {
  const [url, setUrl] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let off = false
    setUrl(null); setErr('')
    ;(async () => {
      if (f.path?.startsWith('demo/')) { if (!off) setUrl(`${location.origin}/${f.path.split('?')[0]}`); return }
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.path, 1800)
      if (off) return
      if (error || !data?.signedUrl) setErr('Không mở được tệp để xem trước')
      else setUrl(data.signedUrl)
    })()
    return () => { off = true }
  }, [f.id, f.path])
  const name = f.name || ''
  if (err) return <div className="rvm-prev rvm-prev-msg">{err}</div>
  if (!url) return <div className="rvm-prev rvm-prev-msg"><span className="spinner" /></div>
  if (IMG.test(name)) return <div className="rvm-prev"><img src={url} alt={name} /></div>
  if (/\.pdf$/i.test(name)) return <iframe className="rvm-prev" src={url} title={name} />
  if (OFFICE.test(name)) return <iframe className="rvm-prev" src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`} title={name} />
  if (/\.(txt|csv|md)$/i.test(name)) return <iframe className="rvm-prev" src={url} title={name} />
  return <div className="rvm-prev rvm-prev-msg">Không xem trước được loại tệp này — bấm tên tệp để tải về.</div>
}
