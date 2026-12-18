import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Modal } from './ui'

const OFFICE = /\.(docx?|xlsx?|pptx?)$/i
const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i

// Xem trọn tệp ngay trên trang (PDF, ảnh, Word/Excel/PowerPoint qua trình xem Office) — không cần tải về
export function viewerUrl(url, name) {
  if (OFFICE.test(name || '')) return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`
  return url
}

export function InlineFile({ bucket, path, name, height = '72vh' }) {
  const [url, setUrl] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let off = false
    setUrl(null); setErr('')
    supabase.storage.from(bucket).createSignedUrl(path, 3600).then(({ data, error }) => {
      if (off) return
      if (error || !data?.signedUrl) setErr('Không mở được tệp')
      else setUrl(data.signedUrl)
    })
    return () => { off = true }
  }, [bucket, path])
  const style = { height }
  if (err) return <div className="fv fv-msg" style={{ height: 120 }}>{err}</div>
  if (!url) return <div className="fv fv-msg" style={{ height: 120 }}><span className="spinner" /></div>
  if (IMG.test(name || '')) return <div className="fv" style={style}><img src={url} alt={name} /></div>
  if (/\.pdf$/i.test(name || '') || OFFICE.test(name || '') || /\.(txt|csv)$/i.test(name || ''))
    return <iframe className="fv" style={style} src={viewerUrl(url, name)} title={name} />
  return <div className="fv fv-msg" style={{ height: 120 }}>Không xem trực tiếp được loại tệp này — dùng nút Tải về.</div>
}

// Mở văn bản (theo id) trong cửa sổ xem lớn
export function DocViewer({ docId, onClose }) {
  const [doc, setDoc] = useState(null)
  useEffect(() => { supabase.from('documents').select('summary, file_path, file_name, external_url').eq('id', docId).maybeSingle().then(({ data }) => setDoc(data || {})) }, [docId])
  const download = async () => {
    const { data } = await supabase.storage.from('docs').createSignedUrl(doc.file_path, 600, { download: doc.file_name || true })
    if (data) window.open(data.signedUrl, '_blank', 'noopener')
  }
  return (
    <Modal title={doc?.summary || 'Văn bản'} onClose={onClose} wide>
      {!doc ? <span className="spinner" /> : doc.file_path ? (
        <>
          <div className="row-gap small" style={{ marginBottom: 6 }}>
            <span className="muted">📄 {doc.file_name}</span><span className="spacer" />
            <button className="btn btn-xs" onClick={download}>Tải về</button>
          </div>
          <InlineFile bucket="docs" path={doc.file_path} name={doc.file_name} />
        </>
      ) : doc.external_url ? <a className="btn btn-sm" href={doc.external_url} target="_blank" rel="noreferrer">Mở liên kết</a>
        : <div className="muted">Văn bản không còn tệp đính kèm (có thể đã chuyển lưu trữ).</div>}
    </Modal>
  )
}
