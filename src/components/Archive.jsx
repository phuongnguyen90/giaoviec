import { useEffect, useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { displayName, fmtDate, fmtDateTime, safeFileName } from '../lib/utils'

const MB = (b) => (b / 1048576).toFixed(1) + ' MB'
const FREE_LIMIT = 1024 * 1048576

// Lưu trữ theo năm: tải toàn bộ tệp của một năm thành .zip (kèm danh mục Excel),
// sau đó giải phóng bộ nhớ trên máy chủ; thông tin văn bản/minh chứng vẫn giữ để tra cứu.
export default function Archive() {
  const { byId, notify, reload } = useApp()
  const [usage, setUsage] = useState([])
  const [busy, setBusy] = useState('')
  const [ready, setReady] = useState({})

  const load = () => supabase.rpc('storage_usage').then(({ data }) => setUsage(data || []))
  useEffect(() => { load() }, [])

  const total = usage.reduce((s, r) => s + Number(r.bytes), 0)
  const years = [...new Set(usage.map((r) => r.year))].sort((a, b) => b - a)
  const get = (kind, y) => usage.find((r) => r.kind === kind && r.year === y) || { files: 0, bytes: 0 }

  const collect = async (y) => {
    const from = `${y}-01-01`, to = `${y}-12-31`
    const docs = (await supabase.from('documents').select('*').not('file_path', 'is', null)
      .or(`and(issued_date.gte.${from},issued_date.lte.${to}),and(issued_date.is.null,created_at.gte.${from},created_at.lte.${to}T23:59:59)`)).data || []
    const ev = (await supabase.from('evidences').select('*, tasks(title)').is('archived_at', null)
      .gte('uploaded_at', from).lte('uploaded_at', `${to}T23:59:59`)).data || []
    return { docs, ev }
  }

  const makeZip = async (y) => {
    setBusy(`Đang tạo bản lưu trữ năm ${y}…`)
    try {
      const [{ default: JSZip }, XLSX] = await Promise.all([import('jszip'), import('xlsx')])
      const { docs, ev } = await collect(y)
      const zip = new JSZip()
      const docRows = [['Loại', 'Số hiệu', 'Ngày ban hành', 'Cơ quan', 'Trích yếu', 'Tệp trong bản lưu trữ']]
      const seen = new Set()
      for (const d of docs) {
        const name = `VanBan/${safeFileName(`${d.issued_date || ''}_${d.number || ''}_${d.summary}`.slice(0, 90))}${d.file_path.match(/\.[a-z0-9]+$/i)?.[0] || ''}`
        if (!seen.has(d.file_path)) {
          const { data } = await supabase.storage.from('docs').download(d.file_path)
          if (data) zip.file(name, data)
          seen.add(d.file_path)
        }
        docRows.push([d.doc_type, d.number, d.issued_date ? fmtDate(d.issued_date + 'T00:00:00') : '', d.issuer, d.summary, name])
      }
      const evRows = [['Công việc', 'Người nộp', 'Tệp gốc', 'Thời điểm nộp', 'Tệp trong bản lưu trữ']]
      for (const e of ev) {
        const name = `MinhChung/${safeFileName((e.tasks?.title || 'viec').slice(0, 60)).replace(/\.[^.]*$/, '')}/${safeFileName(displayName(byId[e.user_id])).replace(/\.[^.]*$/, '')}/${e.name}`
        const { data } = await supabase.storage.from('evidence').download(e.path)
        if (data) zip.file(name, data)
        evRows.push([e.tasks?.title || '', displayName(byId[e.user_id]), e.name, fmtDateTime(e.uploaded_at), name])
      }
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(docRows), 'Văn bản')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(evRows), 'Minh chứng')
      zip.file(`DanhMuc_LuuTru_${y}.xlsx`, XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))
      setBusy('Đang nén…')
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = `LuuTru_GiaoViec_${y}.zip`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      setReady({ ...ready, [y]: { docs, ev } })
      notify(`Đã tạo bản lưu trữ năm ${y} (${docs.length} văn bản, ${ev.length} minh chứng)`)
    } catch (e) { notify(e.message, 'err') }
    setBusy('')
  }

  const purge = async (y) => {
    const r = ready[y]
    if (!r) return
    const note = prompt(`Đã lưu tệp LuuTru_GiaoViec_${y}.zip an toàn chưa (Google Drive / ổ cứng)?\nNhập nơi lưu (ví dụ đường liên kết Drive) để ghi vào hồ sơ, rồi bấm OK để giải phóng bộ nhớ năm ${y}:`, '')
    if (note === null) return
    setBusy('Đang giải phóng…')
    const chunk = (arr, n = 100) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))
    for (const c of chunk([...new Set(r.docs.map((d) => d.file_path))])) await supabase.storage.from('docs').remove(c)
    for (const c of chunk(r.ev.map((e) => e.path))) await supabase.storage.from('evidence').remove(c)
    const e1 = await supabase.rpc('doc_mark_archived', { p_ids: r.docs.map((d) => d.id), p_note: note })
    const e2 = await supabase.rpc('evidence_mark_archived', { p_ids: r.ev.map((e) => e.id) })
    setBusy('')
    if (e1.error || e2.error) return notify((e1.error || e2.error).message, 'err')
    notify(`Đã giải phóng bộ nhớ năm ${y}`)
    setReady({ ...ready, [y]: undefined }); load(); reload()
  }

  return (
    <div>
      <div className="stats-row">
        <div className="stat"><div className="stat-val">{MB(total)}</div><div className="stat-lbl">Đang dùng / 1 GB (gói miễn phí)</div></div>
        <div className={`stat ${total > FREE_LIMIT * 0.8 ? 'stat-red' : 'stat-green'}`}><div className="stat-val">{Math.round((total / FREE_LIMIT) * 100)}%</div><div className="stat-lbl">Mức sử dụng</div></div>
      </div>
      <div className="alert alert-info" style={{ marginBottom: 12 }}>
        Quy trình đề xuất mỗi năm học: Tải bản lưu trữ (.zip có danh mục Excel) → cất lên Google Drive của Khoa → Giải phóng bộ nhớ.
        Thông tin văn bản, minh chứng, trạng thái công việc vẫn giữ nguyên để tra cứu và thống kê.
      </div>
      {busy && <div className="alert alert-warn"><span className="spinner" /> {busy}</div>}
      <div className="table-wrap">
        <table className="table stack">
          <thead><tr><th>Năm</th><th>Văn bản</th><th>Minh chứng</th><th>Tổng</th><th /></tr></thead>
          <tbody>
            {years.length === 0 && <tr><td colSpan={5} className="muted">Chưa có tệp nào trên máy chủ.</td></tr>}
            {years.map((y) => {
              const d = get('docs', y), e = get('evidence', y)
              return (
                <tr key={y}>
                  <td className="strong">{y}</td>
                  <td data-l="Văn bản">{d.files} tệp · {MB(Number(d.bytes))}</td>
                  <td data-l="Minh chứng">{e.files} tệp · {MB(Number(e.bytes))}</td>
                  <td data-l="Tổng" className="strong">{MB(Number(d.bytes) + Number(e.bytes))}</td>
                  <td className="nowrap">
                    <button className="btn btn-xs" disabled={!!busy} onClick={() => makeZip(y)}>1. Tải bản lưu trữ (.zip)</button>{' '}
                    <button className="btn btn-xs btn-danger" disabled={!!busy || !ready[y]} onClick={() => purge(y)}>2. Giải phóng bộ nhớ</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
