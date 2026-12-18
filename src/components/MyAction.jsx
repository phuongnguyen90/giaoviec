import { useRef, useState } from 'react'
import { useApp } from '../lib/store'
import { fmtDateTime, fmtSize } from '../lib/utils'
import { FeedbackItem } from './ReviewModal'

// Khu vực thao tác của người thực hiện: tải minh chứng / tự tick / ghi chú
export default function MyAction({ task, compact }) {
  const { me, setDone, uploadEvidence, deleteEvidence, openEvidence, saveNote } = useApp()
  const mine = task.task_assignees?.find((a) => a.user_id === me.id)
  const files = (task.evidences || []).filter((e) => e.user_id === me.id)
  const inputRef = useRef()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(mine?.note || '')
  const [moreFb, setMoreFb] = useState(false)
  if (!mine) return null
  const approval = task.requires_approval
  const approved = approval && mine.review_status === 'approved'
  const returned = approval && !mine.done_at && mine.review_status === 'returned'
  const fb = (task.review_feedback || []).filter((f) => f.user_id === me.id).sort((x, y) => new Date(y.created_at) - new Date(x.created_at))

  const pick = async (e) => {
    const list = [...e.target.files]
    e.target.value = ''
    if (!list.length) return
    setBusy(true)
    await uploadEvidence(task.id, list)
    setBusy(false)
  }
  const toggle = async () => {
    setBusy(true)
    await setDone(task.id, !mine.done_at)
    setBusy(false)
  }

  return (
    <div className="my-action">
      <input ref={inputRef} type="file" multiple hidden onChange={pick} />
      {returned && fb.length === 0 && (
        <div className="alert alert-warn" style={{ marginBottom: 8 }}>
          ↻ Người giao đề nghị bổ sung, làm lại{mine.return_count > 1 ? ` (lần ${mine.return_count})` : ''}: <b>{mine.review_note}</b>. Sửa lại, tải minh chứng mới rồi nộp lại.
        </div>
      )}
      {fb.length > 0 && (
        <div className="fb-box">
          <div className="fb-box-h">{returned ? `↻ Góp ý của người giao — cần bổ sung, làm lại${mine.return_count > 1 ? ` (lần ${mine.return_count})` : ''}` : 'Góp ý của người giao'}</div>
          <FeedbackItem f={fb[0]} />
          {fb.length > 1 && <button className="link small" onClick={() => setMoreFb(!moreFb)}>{moreFb ? '▾ Ẩn các góp ý trước' : `▸ Xem ${fb.length - 1} góp ý trước`}</button>}
          {moreFb && fb.slice(1).map((f) => <FeedbackItem key={f.id} f={f} />)}
        </div>
      )}
      <div className="my-action-row">
        {approved ? (
          <span className="done-mark">✓ Kết quả đã được duyệt Đạt{mine.reviewed_at ? ` lúc ${fmtDateTime(mine.reviewed_at)}` : ''}{mine.review_note ? ` — “${mine.review_note}”` : ''}</span>
        ) : approval && mine.done_at ? (
          <span className="review-mark">⏳ Đã nộp lúc {fmtDateTime(mine.done_at)} — chờ người giao duyệt kết quả</span>
        ) : mine.done_at ? (
          <span className="done-mark">✓ Bạn đã hoàn thành lúc {fmtDateTime(mine.done_at)}</span>
        ) : task.requires_evidence && !returned ? (
          <span className="hint">Việc yêu cầu minh chứng — tải tệp lên sẽ tự động hoàn thành</span>
        ) : null}
        <div className="spacer" />
        {!approved && <button className="btn btn-sm" disabled={busy} onClick={() => inputRef.current.click()}>
          {busy ? 'Đang xử lý…' : task.requires_evidence ? (returned ? 'Tải minh chứng mới' : 'Tải minh chứng') : 'Đính kèm tệp'}
        </button>}
        {returned && files.length > 0 && <button className="btn btn-sm btn-primary" disabled={busy} onClick={toggle}>↻ Nộp lại kết quả</button>}
        {!approved && !returned && (!task.requires_evidence || mine.done_at) && (
          <button className={`btn btn-sm ${mine.done_at ? 'btn-ghost' : 'btn-primary'}`} disabled={busy} onClick={toggle}
            title={mine.done_at && task.requires_evidence ? 'Bỏ đánh dấu (minh chứng vẫn được giữ)' : ''}>
            {mine.done_at ? (approval ? 'Rút lại' : 'Hoàn tác') : approval ? '✓ Nộp kết quả' : '✓ Đánh dấu xong'}
          </button>
        )}
      </div>
      {files.length > 0 && (
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}>
              <button className="link" onClick={() => openEvidence(f)}>{f.name}</button>
              <span className="muted"> {fmtSize(f.size)}</span>
              {!approved && <button className="link danger" onClick={() => confirm(`Xóa tệp "${f.name}"?`) && deleteEvidence(f)}>xóa</button>}
            </li>
          ))}
        </ul>
      )}
      {!compact && (
        <div className="note-row">
          <input className="input" placeholder="Ghi chú gửi người giao việc (tùy chọn)" value={note}
            onChange={(e) => setNote(e.target.value)} />
          {note !== (mine.note || '') && <button className="btn btn-sm" onClick={() => saveNote(task.id, note)}>Lưu</button>}
        </div>
      )}
    </div>
  )
}
