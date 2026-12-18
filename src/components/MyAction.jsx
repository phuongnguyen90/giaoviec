import { useRef, useState } from 'react'
import { useApp } from '../lib/store'
import { fmtDateTime, fmtSize } from '../lib/utils'

// Khu vực thao tác của người thực hiện: tải minh chứng / tự tick / ghi chú
export default function MyAction({ task, compact }) {
  const { me, setDone, uploadEvidence, deleteEvidence, openEvidence, saveNote } = useApp()
  const mine = task.task_assignees?.find((a) => a.user_id === me.id)
  const files = (task.evidences || []).filter((e) => e.user_id === me.id)
  const inputRef = useRef()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(mine?.note || '')
  if (!mine) return null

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
      <div className="my-action-row">
        {mine.done_at ? (
          <span className="done-mark">✓ Bạn đã hoàn thành lúc {fmtDateTime(mine.done_at)}</span>
        ) : task.requires_evidence ? (
          <span className="hint">Việc yêu cầu minh chứng — tải tệp lên sẽ tự động hoàn thành</span>
        ) : null}
        <div className="spacer" />
        <button className="btn btn-sm" disabled={busy} onClick={() => inputRef.current.click()}>
          {busy ? 'Đang xử lý…' : task.requires_evidence ? 'Tải minh chứng' : 'Đính kèm tệp'}
        </button>
        {(!task.requires_evidence || mine.done_at) && (
          <button className={`btn btn-sm ${mine.done_at ? 'btn-ghost' : 'btn-primary'}`} disabled={busy} onClick={toggle}
            title={mine.done_at && task.requires_evidence ? 'Bỏ đánh dấu (minh chứng vẫn được giữ)' : ''}>
            {mine.done_at ? 'Hoàn tác' : '✓ Đánh dấu xong'}
          </button>
        )}
      </div>
      {files.length > 0 && (
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}>
              <button className="link" onClick={() => openEvidence(f)}>{f.name}</button>
              <span className="muted"> {fmtSize(f.size)}</span>
              <button className="link danger" onClick={() => confirm(`Xóa tệp "${f.name}"?`) && deleteEvidence(f)}>xóa</button>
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
