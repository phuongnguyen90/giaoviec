import { supabase } from './supabase'
import { sha256 } from './pdfmeta'

export const TASK_BUCKET = 'taskfiles'
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
export const SHOT_KEYS = isMac ? '⌘ Cmd + Ctrl + Shift + 4' : '⊞ Win + Shift + S'
export const PASTE_KEYS = isMac ? '⌘ Cmd + V' : 'Ctrl + V'

// Tải tệp đính kèm cho một hoặc nhiều việc (cùng một ảnh dùng chung một bản lưu)
export async function attachToTasks(taskIds, files) {
  for (const f of files) {
    const hash = await sha256(f)
    const ext = (f.name.match(/\.[a-z0-9]+$/i)?.[0] || (f.type === 'image/png' ? '.png' : '.jpg')).toLowerCase()
    const path = `${new Date().getFullYear()}/${hash}${ext}`
    const up = await supabase.storage.from(TASK_BUCKET).upload(path, f, { upsert: false, contentType: f.type || undefined })
    if (up.error && !/exists|Duplicate/i.test(up.error.message)) throw up.error
    const rows = taskIds.map((task_id) => ({ task_id, path, name: f.name, size: f.size, mime: f.type || '' }))
    const ins = await supabase.from('task_files').insert(rows)
    if (ins.error) throw ins.error
  }
}

export async function signedUrls(paths) {
  if (!paths.length) return {}
  const { data } = await supabase.storage.from(TASK_BUCKET).createSignedUrls(paths, 3600)
  return Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]))
}

// Chụp màn hình ngay trong trình duyệt (máy tính): chọn cửa sổ/màn hình → lấy một khung hình
export const canCapture = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent)
export async function captureScreen() {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { cursor: 'never' }, audio: false })
  try {
    const video = document.createElement('video')
    video.srcObject = stream; video.muted = true
    await video.play()
    await new Promise((r) => setTimeout(r, 250))
    const c = document.createElement('canvas')
    c.width = video.videoWidth; c.height = video.videoHeight
    c.getContext('2d').drawImage(video, 0, 0)
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
    return new File([blob], `Chup-man-hinh_${stamp()}.png`, { type: 'image/png' })
  } finally { stream.getTracks().forEach((t) => t.stop()) }
}
export const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` }
