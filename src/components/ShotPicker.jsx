import { useEffect, useRef, useState } from 'react'
import { PASTE_KEYS, SHOT_KEYS, canCapture, captureScreen, stamp } from '../lib/taskfiles'

// Đính kèm ảnh chụp màn hình: dán (Ctrl+V) ở bất kỳ đâu trên trang, kéo thả, chọn tệp, hoặc bấm "Chụp màn hình".
// files: mảng File; onAdd(files[]) / onRemove(index)
export default function ShotPicker({ files, onAdd, onRemove, busy, compact, simple }) {
  const input = useRef()
  const [over, setOver] = useState(false)
  const [urls, setUrls] = useState([])

  useEffect(() => {
    const u = files.map((f) => (f.type?.startsWith('image/') ? URL.createObjectURL(f) : null))
    setUrls(u)
    return () => u.forEach((x) => x && URL.revokeObjectURL(x))
  }, [files])

  useEffect(() => {
    if (simple) return undefined
    const onPaste = (e) => {
      const list = [...(e.clipboardData?.files || [])]
      if (!list.length) return
      e.preventDefault()
      onAdd(list.map((f) => (f.name && f.name !== 'image.png' ? f : new File([f], `Anh-dan_${stamp()}.png`, { type: f.type || 'image/png' }))))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [onAdd, simple])

  const shoot = async () => {
    try { onAdd([await captureScreen()]) } catch { /* người dùng huỷ chọn màn hình */ }
  }

  return (
    <div className={`shot ${over ? 'over' : ''} ${compact ? 'shot-compact' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const l = [...e.dataTransfer.files]; if (l.length) onAdd(l) }}>
      <input ref={input} type="file" multiple hidden accept={simple ? undefined : 'image/*,.pdf,.doc,.docx,.xls,.xlsx'} onChange={(e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) onAdd(l) }} />
      {simple ? (
        <div className="shot-bar">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current.click()}>⬆ Tải tệp lên</button>
          <span className="muted small">hoặc kéo thả tệp vào đây (không bắt buộc)</span>
        </div>
      ) : (
        <div className="shot-bar">
          <span className="shot-hint">📋 Chụp bằng <kbd>{SHOT_KEYS}</kbd> rồi dán <kbd>{PASTE_KEYS}</kbd> vào trang này</span>
          <span className="spacer" />
          {canCapture() && <button type="button" className="btn btn-xs" disabled={busy} onClick={shoot}>📷 Chụp màn hình</button>}
          <button type="button" className="btn btn-xs" disabled={busy} onClick={() => input.current.click()}>🖼 Chọn ảnh/tệp</button>
        </div>
      )}
      {files.length > 0 && (
        <div className="shot-list">
          {files.map((f, i) => (
            <div key={i} className={`shot-item ${simple ? 'shot-chip' : ''}`} title={f.name}>
              {urls[i] && !simple ? <img src={urls[i]} alt="" /> : <div className="shot-file">📄<span>{f.name}</span></div>}
              <button type="button" onClick={() => onRemove(i)} aria-label="Bỏ">✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
