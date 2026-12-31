import { useEffect, useRef, useState } from 'react'
import { PASTE_KEYS, SHOT_KEYS } from '../lib/taskfiles'

export default function DropZone({ onFiles, title, hint, active = true }) {
  // Dán ảnh chụp màn hình hoặc chữ (tin nhắn) ở bất kỳ đâu trên trang (trừ khi đang gõ trong ô nhập)
  useEffect(() => {
    if (!active) return undefined // khung đang ẩn: không nhận dán
    const onPaste = (e) => {
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const imgs = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type))
      const text = e.clipboardData?.getData('text/plain')?.trim() || ''
      if (imgs.length) { e.preventDefault(); onFiles(imgs.map((file) => ({ file, key: Math.random(), info: true }))) }
      else if (text.length > 10) { e.preventDefault(); onFiles([{ text, key: Math.random(), info: true }]) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [onFiles, active])
  const ref = useRef()
  const [over, setOver] = useState(false)
  const take = (list) => {
    const files = [...list].filter((x) => x.size > 0)
    if (files.length) onFiles(files.map((file) => ({ file, key: Math.random(), info: /^image\//.test(file.type) })))
  }
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} onClick={() => ref.current.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
      <input ref={ref} type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,image/*" hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      <div className="dz-icon">⤓</div>
      <div><b>{title || 'Thả văn bản hoặc ảnh chụp vào đây'}</b> (PDF, Word, Excel, ảnh… được nhiều tệp) hoặc bấm để chọn</div>
      <div className="small muted">📋 Ảnh chụp (lịch thi, tin nhắn Zalo): <kbd>{SHOT_KEYS}</kbd> hoặc sao chép chữ, rồi dán <kbd>{PASTE_KEYS}</kbd> vào trang này</div>
      {hint && <div className="small muted">{hint}</div>}
    </div>
  )
}
