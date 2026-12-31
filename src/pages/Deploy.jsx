import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import TaskForm from './TaskForm'
import DropZone from '../components/DropZone'
import DocDrafts from '../components/DocDrafts'

// Triển khai công việc: 4 cách — mỗi cách một màu
const KINDS = [
  { k: 'viec', mode: null, icon: '✎', label: 'Giao việc', sub: 'Không kèm văn bản', tone: 'k-mint' },
  { k: 'kem-van-ban', mode: 'task', icon: '📎', label: 'Giao việc kèm văn bản', sub: 'Tải văn bản / ảnh → tạo việc', tone: 'k-blue',
    title: 'Thả văn bản cần giao việc vào đây', hint: 'Tự lấy nội dung làm tên việc, hạn chót, người liên quan' },
  { k: 'thong-bao', mode: 'notify', icon: '📢', label: 'Văn bản thông báo', sub: 'Gửi để biết / bắt buộc đọc', tone: 'k-amber',
    title: 'Thả văn bản / thông tin cần thông báo vào đây', hint: 'Tự lấy nội dung, hạn xử lý, người liên quan' },
  { k: 'nhac-lich', mode: 'exam', icon: '🗓', label: 'Nhắc lịch', sub: 'Lịch coi thi… nhắc từng người', tone: 'k-violet',
    title: 'Thả lịch (Excel, PDF, ảnh chụp) vào đây', hint: 'Tự tách từng buổi: ngày, giờ, phòng, cán bộ — mỗi người được nhắc đúng buổi của mình' },
]

export default function Deploy() {
  const [sp, setSp] = useSearchParams()
  const kind = KINDS.find((x) => x.k === sp.get('loai')) || KINDS[0]
  const [drafts, setDrafts] = useState({})
  const list = drafts[kind.k] || []
  const setList = (fn) => setDrafts((d) => ({ ...d, [kind.k]: typeof fn === 'function' ? fn(d[kind.k] || []) : fn }))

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
      <div className="deploy-body">
        {!kind.mode ? <TaskForm embedded /> : (
          <>
            {kind.mode === 'exam' && <div className="deploy-alt">Phân công coi thi (lịch môn riêng, phiếu điều động môn chung)? <Link to="/coi-thi">→ Dùng Phân lịch coi thi</Link> — tự chia đều và không để một người coi 2 nơi cùng buổi.</div>}
            <DropZone key={kind.k} title={kind.title} hint={kind.hint} onFiles={(fs) => setList((d) => [...d, ...fs])} />
            {list.length > 0 && <DocDrafts key={kind.k} forceMode={kind.mode} drafts={list} setDrafts={setList} onDone={() => {}} />}
          </>
        )}
      </div>
    </div>
  )
}
