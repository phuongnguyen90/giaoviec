import { useEffect, useRef, useState } from 'react'
import { PASTE_KEYS, SHOT_KEYS, stamp } from '../lib/taskfiles'

// Đính kèm: kéo thả tệp/ảnh vào khung, bấm "Tải tệp lên", hoặc chụp màn hình bằng phím tắt rồi dán (Ctrl+V).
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

  const MAX = 10 * 1024 * 1024
  const take = (l) => {
    const big = l.filter((f) => f.size > MAX)
    if (big.length) alert('Tệp quá 10 MB, không đính kèm được:\n' + big.map((f) => '• ' + f.name).join('\n'))
    const ok = l.filter((f) => f.size <= MAX)
    if (ok.length) onAdd(ok)
  }

  return (
    <div className={`shot ${over ? 'over' : ''} ${compact ? 'shot-compact' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const l = [...e.dataTransfer.files]; if (l.length) take(l) }}>
      <input ref={input} type="file" multiple hidden onChange={(e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) take(l) }} />
      {simple ? (
        <div className="shot-bar">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current.click()}>⬆ Tải tệp lên</button>
          <span className="muted small">hoặc kéo thả tệp vào đây (không bắt buộc)</span>
        </div>
      ) : (
        <div className="shot-bar">
          <button type="button" className="btn btn-xs" disabled={busy} onClick={() => input.current.click()}>⬆ Tải tệp lên</button>
          <span className="shot-hint">hoặc <b>kéo thả</b> ảnh/tệp vào khung này</span>
          <span className="spacer" />
          <span className="shot-hint shot-keys">📋 Chụp màn hình: <kbd>{SHOT_KEYS}</kbd> → <kbd>{PASTE_KEYS}</kbd></span>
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
