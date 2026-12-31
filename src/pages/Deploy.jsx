import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import TaskForm from './TaskForm'
import DropZone from '../components/DropZone'
import DocDrafts from '../components/DocDrafts'

// Triển khai công việc: 3 cách — mỗi cách một màu
const KINDS = [
  { k: 'viec', mode: null, icon: '✎', label: 'Giao việc', sub: 'Không kèm văn bản', tone: 'k-mint' },
  { k: 'kem-van-ban', mode: 'task', icon: '📎', label: 'Giao việc kèm văn bản', sub: 'Tải văn bản / ảnh → tạo việc', tone: 'k-blue',
    title: 'Thả văn bản cần giao việc vào đây', hint: 'Tự lấy nội dung làm tên việc, hạn chót, người liên quan' },
  { k: 'thong-bao', mode: 'notify', icon: '📢', label: 'Văn bản thông báo', sub: 'Gửi để biết / bắt buộc đọc', tone: 'k-amber',
    title: 'Thả văn bản / thông tin cần thông báo vào đây', hint: 'Tự lấy nội dung, hạn xử lý, người liên quan' },
]

export default function Deploy() {
  const [sp, setSp] = useSearchParams()
  const kind = KINDS.find((x) => x.k === sp.get('loai')) || KINDS[0]
  const [drafts, setDrafts] = useState({})

  // Nhận văn bản từ tiện ích Chrome (đang đọc văn bản trên hệ thống quản lý văn bản → bấm "Giao việc")
  useEffect(() => {
    // Nhớ các văn bản đã nhận trong cả phiên (kể cả khi trang dựng lại) để không tạo trùng bản nháp
    let seen = []
    try { seen = JSON.parse(sessionStorage.getItem('gv-ext-seen') || '[]') } catch { seen = [] }
    const ack = (id) => window.postMessage({ source: 'giaoviec-app', type: 'received', id }, '*')
    const onMsg = (e) => {
      if (e.source !== window || e.data?.source !== 'giaoviec-ext' || e.data?.type !== 'doc') return
      if (seen.includes(e.data.id)) { ack(e.data.id); return }
      seen = [...seen, e.data.id].slice(-50)
      try { sessionStorage.setItem('gv-ext-seen', JSON.stringify(seen)) } catch { /* bỏ qua */ }
      const { meta = {}, file, text } = e.data
      const k = KINDS.find((x) => x.k === e.data.kind)?.k || 'kem-van-ban'
      let f = null
      if (file?.b64) {
        const bin = atob(file.b64), u8 = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
        f = new File([u8], file.name || 'van-ban.pdf', { type: file.type || 'application/octet-stream' })
      }
      const d = f && !/^image\//.test(f.type)
        ? { file: f, key: Math.random(), prefill: meta }
        : { text: [meta.summary, meta.number && 'Số: ' + meta.number, meta.issuer, text].filter(Boolean).join('\n'), file: f || undefined, info: true, key: Math.random(), prefill: meta }
      // cùng một văn bản gửi sang nhiều lần (bấm lặp) → chỉ giữ một bản nháp
      const sig = (x) => [x.prefill?.number, x.prefill?.summary, x.file?.name, x.file?.size, x.text].join('|')
      setDrafts((all) => (all[k] || []).some((x) => sig(x) === sig(d)) ? all : { ...all, [k]: [...(all[k] || []), d] })
      setSp(k === 'viec' ? {} : { loai: k })
      ack(e.data.id)
    }
    window.addEventListener('message', onMsg)
    window.postMessage({ source: 'giaoviec-app', type: 'ready' }, '*')
    return () => window.removeEventListener('message', onMsg)
  }, []) // eslint-disable-line

  return (
    <div className={`deploy ${kind.tone}`}>
      <h2 className="page-title">Triển khai công việc</h2>
      <div className="kind-grid">
        {KINDS.map((x) => (
          <button key={x.k} type="button" className={`kind-card ${x.tone} ${x.k === kind.k ? 'on' : ''}`} onClick={() => setSp(x.k === 'viec' ? {} : { loai: x.k })}>
            <span className="kind-icon">{x.icon}</span>
            <span><b>{x.label}</b><span className="kind-sub">{x.sub}</span></span>
            {(drafts[x.k] || []).length > 0 && <span className="kind-n">{drafts[x.k].length}</span>}
          </button>
        ))}
      </div>
      {/* Mỗi cách giữ khung riêng và chỉ ẩn/hiện khi chuyển, không tháo dựng lại — tránh khung thả tệp hiện trùng */}
      {KINDS.map((x) => (
        <div key={x.k} className="deploy-body" hidden={x.k !== kind.k}>
          {!x.mode ? <TaskForm embedded /> : (
            <>
              <DropZone active={x.k === kind.k} title={x.title} hint={x.hint} onFiles={(fs) => setDrafts((d) => ({ ...d, [x.k]: [...(d[x.k] || []), ...fs] }))} />
              {(drafts[x.k] || []).length > 0 && <DocDrafts forceMode={x.mode} drafts={drafts[x.k]}
                setDrafts={(fn) => setDrafts((d) => ({ ...d, [x.k]: typeof fn === 'function' ? fn(d[x.k] || []) : fn }))} onDone={() => {}} />}
            </>
          )}
        </div>
      ))}
    </div>
  )
}
