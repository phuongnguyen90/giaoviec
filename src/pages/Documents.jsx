import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Empty, Modal } from '../components/ui'
import Icon from '../components/Icons'
import { QUICK_GROUPS } from '../lib/constants'
import { DOC_TYPES, extractPdfMeta, sha256 } from '../lib/pdfmeta'
import { canAssign, displayName, fmtDate, fmtDateTime, fmtSize } from '../lib/utils'
import { exportXlsx, stamp } from '../lib/excel'
import Archive from '../components/Archive'

const PAGE = 40
const DOCS = 'docs'
const clean = (s) => s.replace(/[,()%*\\]/g, ' ').trim()
const dmy = (d) => (d ? fmtDate(d + 'T00:00:00') : '')

export default function Documents() {
  const { me, byId, setDocUnread } = useApp()
  const manager = canAssign(me)
  const [tab, setTab] = useState('list')
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(0)
  const [reads, setReads] = useState({})
  const [loading, setLoading] = useState(false)
  const [f, setF] = useState({ q: '', year: '', type: '', unread: false, mine: false })
  const [open, setOpen] = useState(null)
  const [drafts, setDrafts] = useState([])

  const build = useCallback(async (withRange = true) => {
    let q = supabase.from('documents').select('*', { count: 'exact' })
      .order('issued_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
    if (f.year) q = q.gte('issued_date', `${f.year}-01-01`).lte('issued_date', `${f.year}-12-31`)
    if (f.type) q = q.eq('doc_type', f.type)
    if (f.mine) q = q.contains('recipients', [me.id])
    const s = clean(f.q)
    if (s) q = q.or(`summary.ilike.%${s}%,number.ilike.%${s}%,issuer.ilike.%${s}%,excerpt.ilike.%${s}%`)
    if (f.unread) {
      const { data } = await supabase.rpc('doc_unread_ids')
      q = q.in('id', (data || []).length ? data : ['00000000-0000-0000-0000-000000000000'])
    }
    return withRange ? q.range(page * PAGE, page * PAGE + PAGE - 1) : q.limit(5000)
  }, [f, page, me.id])

  const load = useCallback(async () => {
    setLoading(true)
    const { data, count: c } = await (await build())
    setRows(data || []); setCount(c || 0)
    const ids = (data || []).map((d) => d.id)
    if (ids.length) {
      const r = await supabase.from('document_reads').select('*').in('document_id', ids)
      const m = {}
      ;(r.data || []).forEach((x) => { (m[x.document_id] ||= []).push(x) })
      setReads(m)
    }
    setLoading(false)
    supabase.rpc('doc_unread_count').then(({ data: n }) => setDocUnread(n || 0))
  }, [build, setDocUnread])

  useEffect(() => { load() }, [load])
  useEffect(() => { setPage(0) }, [f])

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i)

  const exportAll = async () => {
    const { data } = await (await build(false))
    const out = [['STT', 'Loại', 'Số hiệu', 'Ngày ban hành', 'Cơ quan ban hành', 'Trích yếu', 'Người nhận', 'Yêu cầu xác nhận', 'Hạn xử lý', 'Tệp', 'Liên kết', 'Người đăng', 'Ngày đăng']]
    ;(data || []).forEach((d, i) => out.push([i + 1, d.doc_type, d.number, dmy(d.issued_date), d.issuer, d.summary, d.recipients.length,
      d.require_ack ? 'Có' : 'Không', dmy(d.due_date), d.file_name, d.external_url, displayName(byId[d.created_by]), fmtDateTime(d.created_at)]))
    exportXlsx(`van-ban_${stamp()}`, [{ name: 'Văn bản', rows: out }])
  }

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Văn bản triển khai</h2>
        <span className="page-sub">{count} văn bản</span>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={exportAll}><Icon name="download" size={15} /> Xuất Excel</button>
      </div>
      {me.is_admin && (
        <div className="tabs">
          <button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>Danh sách</button>
          <button className={tab === 'archive' ? 'on' : ''} onClick={() => setTab('archive')}>Lưu trữ & dung lượng</button>
        </div>
      )}
      {tab === 'archive' ? <Archive /> : (
        <>
          {manager && <DropZone onFiles={(fs) => setDrafts((d) => [...d, ...fs])} onLink={() => setDrafts((d) => [...d, { link: true, key: Math.random() }])} />}
          {drafts.length > 0 && <Drafts drafts={drafts} setDrafts={setDrafts} onDone={load} />}

          <div className="toolbar">
            <input className="input search" placeholder="Tìm số hiệu, trích yếu, cơ quan, nội dung…" value={f.q} onChange={set('q')} />
            <select className="input" value={f.year} onChange={set('year')}>
              <option value="">Mọi năm</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select className="input" value={f.type} onChange={set('type')}>
              <option value="">Mọi loại</option>
              {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <label className="check"><input type="checkbox" checked={f.unread} onChange={set('unread')} /> Chưa đọc</label>
            {manager && <label className="check"><input type="checkbox" checked={f.mine} onChange={set('mine')} /> Gửi tôi</label>}
          </div>

          {rows.length === 0 ? <Empty>{loading ? 'Đang tải…' : 'Chưa có văn bản.'}</Empty> : (
            <div className="tlist">
              {rows.map((d) => {
                const rr = reads[d.id] || []
                const mineRead = rr.find((x) => x.user_id === me.id)
                const unread = d.recipients.includes(me.id) && !mineRead
                const isOwner = d.created_by === me.id || me.is_admin
                return (
                  <div key={d.id} className={`trow ${unread ? 's-soon' : ''}`} onClick={() => setOpen(d)} role="button" tabIndex={0}>
                    <div className="trow-bar" />
                    <div className="trow-main">
                      <div className="trow-title" title={d.summary}>{unread && <span className="tag tag-role blink" style={{ marginRight: 6 }}>Mới</span>}{d.summary}</div>
                      <div className="trow-meta">
                        <span className="tag">{d.doc_type || 'Văn bản'}</span>
                        {d.number && <span>Số {d.number}</span>}
                        <span className="tm-hide">{d.issuer}</span>
                        {d.require_ack && <span className="tag tag-role">Cần xác nhận</span>}
                        {d.archived_at && <span className="tag">Đã lưu trữ</span>}
                      </div>
                    </div>
                    <div className="trow-due"><span>{dmy(d.issued_date) || fmtDate(d.created_at)}</span>
                      {d.due_date && <span className="due-rel amber">Hạn {dmy(d.due_date)}</span>}</div>
                    <div className="trow-prog small muted">{isOwner || manager ? `Đã đọc ${rr.length}/${d.recipients.length}` : mineRead?.acknowledged_at ? '✓ Đã xác nhận' : mineRead ? 'Đã đọc' : ''}</div>
                    <div className="trow-act">{d.file_path ? '📄' : d.external_url ? '🔗' : ''}</div>
                  </div>
                )
              })}
              {count > PAGE && (
                <div className="load-more" style={{ gap: 8 }}>
                  <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>← Trước</button>
                  <span className="small muted" style={{ alignSelf: 'center' }}>Trang {page + 1}/{Math.ceil(count / PAGE)}</span>
                  <button className="btn btn-sm" disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Sau →</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {open && <DocDetail doc={open} reads={reads[open.id] || []} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  )
}

function DropZone({ onFiles, onLink }) {
  const ref = useRef()
  const [over, setOver] = useState(false)
  const take = (list) => {
    const files = [...list].filter((x) => x.size > 0)
    if (files.length) onFiles(files.map((file) => ({ file, key: Math.random() })))
  }
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} onClick={() => ref.current.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
      <input ref={ref} type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.png" hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      <div className="dz-icon">⤓</div>
      <div><b>Thả tệp PDF văn bản vào đây</b> (được nhiều tệp cùng lúc) hoặc bấm để chọn</div>
      <div className="small muted">Hệ thống tự đọc số hiệu, ngày ban hành, loại văn bản, trích yếu. Tệp trùng chỉ lưu một lần.</div>
      <button type="button" className="link small" onClick={(e) => { e.stopPropagation(); onLink() }}>Hoặc chỉ dán đường liên kết (Google Drive, email…) — không tốn dung lượng</button>
    </div>
  )
}

function Drafts({ drafts, setDrafts, onDone }) {
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState({})
  const { me, activeProfiles, notify } = useApp()

  useEffect(() => {
    drafts.forEach(async (d) => {
      if (items[d.key] || d.link) return
      setItems((s) => ({ ...s, [d.key]: { loading: true } }))
      const isPdf = /\.pdf$/i.test(d.file.name)
      const [meta, hash] = await Promise.all([isPdf ? extractPdfMeta(d.file) : Promise.resolve({ summary: d.file.name.replace(/\.[^.]+$/, ''), scanned: true }), sha256(d.file)])
      const dup = await supabase.from('documents').select('id, number, summary, file_path').eq('file_hash', hash).limit(1)
      setItems((s) => ({ ...s, [d.key]: { ...meta, hash, dup: dup.data?.[0] || null, audience: ['all'], people: [], require_ack: false, due_date: '' } }))
    })
    drafts.filter((d) => d.link && !items[d.key]).forEach((d) => setItems((s) => ({ ...s, [d.key]: {
      doc_type: 'Công văn', number: '', issued_date: '', issuer: '', summary: '', external_url: '', audience: ['all'], people: [], require_ack: false, due_date: '' } })))
  }, [drafts]) // eslint-disable-line

  const upd = (k, patch) => setItems((s) => ({ ...s, [k]: { ...s[k], ...patch } }))
  const remove = (k) => setDrafts((ds) => ds.filter((d) => d.key !== k))

  const recipientsOf = (it) => {
    const ids = new Set(it.people)
    it.audience.forEach((a) => { const g = QUICK_GROUPS.find((x) => x.key === a); if (g) activeProfiles.filter(g.match).forEach((p) => ids.add(p.id)) })
    return [...ids]
  }

  const publishOne = async (d) => {
    const it = items[d.key]
    if (!it || it.loading) return false
    if (!it.summary?.trim()) { notify('Thiếu trích yếu', 'err'); return false }
    const recipients = recipientsOf(it)
    if (!recipients.length) { notify('Chưa chọn người nhận', 'err'); return false }
    let file_path = null, file_name = '', file_size = 0
    if (d.file) {
      const year = (it.issued_date || new Date().toISOString()).slice(0, 4)
      const ext = (d.file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.pdf').toLowerCase()
      file_path = it.dup?.file_path || `${year}/${it.hash}${ext}`
      file_name = d.file.name; file_size = d.file.size
      if (!it.dup?.file_path) {
        const up = await supabase.storage.from(DOCS).upload(file_path, d.file, { upsert: false, contentType: d.file.type || 'application/pdf' })
        if (up.error && !/exists|Duplicate/i.test(up.error.message)) { notify(up.error.message, 'err'); return false }
      }
    }
    const { error } = await supabase.from('documents').insert({
      doc_type: it.doc_type || '', number: it.number || '', issued_date: it.issued_date || null, issuer: it.issuer || '',
      summary: it.summary.trim(), excerpt: (it.excerpt || '').slice(0, 2500), file_path, file_hash: it.hash || null, file_name, file_size,
      external_url: it.external_url || '', audience: it.audience, recipients, require_ack: it.require_ack, due_date: it.due_date || null, created_by: me.id,
    })
    if (error) { notify(error.message, 'err'); return false }
    return true
  }

  const publishAll = async () => {
    setBusy(true)
    let ok = 0
    for (const d of drafts) if (await publishOne(d)) { ok++; remove(d.key) }
    setBusy(false)
    if (ok) { notify(`Đã gửi ${ok} văn bản`); onDone() }
  }

  return (
    <div className="panel" style={{ padding: 12 }}>
      <div className="row-gap" style={{ marginBottom: 8 }}>
        <b>Văn bản chờ gửi ({drafts.length})</b><span className="spacer" />
        <button className="btn btn-ghost btn-sm" onClick={() => setDrafts([])}>Bỏ tất cả</button>
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={publishAll}>{busy ? 'Đang gửi…' : `Gửi ${drafts.length} văn bản`}</button>
      </div>
      {drafts.map((d) => {
        const it = items[d.key]
        if (!it || it.loading) return <div key={d.key} className="draft muted small"><span className="spinner" /> Đang đọc {d.file?.name}…</div>
        return (
          <div key={d.key} className="draft">
            <div className="row-gap small">
              {d.file ? <b>📄 {d.file.name}</b> : <b>🔗 Văn bản dạng liên kết</b>}
              {d.file && <span className="muted">{fmtSize(d.file.size)}{it.pages ? ` · ${it.pages} trang` : ''}</span>}
              {it.scanned && d.file && <span className="tag">PDF ảnh scan — vui lòng kiểm tra thông tin</span>}
              {it.dup && <span className="tag tag-role">Tệp đã có trên hệ thống — không tải lại</span>}
              <span className="spacer" /><button className="link danger" onClick={() => remove(d.key)}>bỏ</button>
            </div>
            <div className="draft-grid">
              <select className="input input-sm" value={it.doc_type} onChange={(e) => upd(d.key, { doc_type: e.target.value })}>
                <option value="">Loại…</option>{DOC_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <input className="input input-sm" placeholder="Số hiệu" value={it.number} onChange={(e) => upd(d.key, { number: e.target.value })} />
              <input className="input input-sm" type="date" value={it.issued_date} onChange={(e) => upd(d.key, { issued_date: e.target.value })} title="Ngày ban hành" />
              <input className="input input-sm" placeholder="Cơ quan ban hành" value={it.issuer} onChange={(e) => upd(d.key, { issuer: e.target.value })} />
            </div>
            <input className="input input-sm" style={{ marginTop: 6 }} placeholder="Trích yếu (về việc…)" value={it.summary} onChange={(e) => upd(d.key, { summary: e.target.value })} />
            {d.link && <input className="input input-sm" style={{ marginTop: 6 }} placeholder="Dán đường liên kết tới văn bản" value={it.external_url} onChange={(e) => upd(d.key, { external_url: e.target.value })} />}
            <div className="row-gap" style={{ marginTop: 6 }}>
              <span className="small muted">Gửi tới:</span>
              {QUICK_GROUPS.slice(0, 6).map((g) => {
                const on = it.audience.includes(g.key)
                return <button key={g.key} type="button" className={`qg ${on ? 'on' : ''}`} style={{ padding: '2px 9px' }}
                  onClick={() => upd(d.key, { audience: on ? it.audience.filter((x) => x !== g.key) : [...it.audience.filter((x) => g.key === 'all' ? false : x !== 'all'), g.key] })}>{g.label}</button>
              })}
              <label className="check small"><input type="checkbox" checked={it.require_ack} onChange={(e) => upd(d.key, { require_ack: e.target.checked })} /> Yêu cầu xác nhận đã đọc</label>
              <label className="inline small">Hạn xử lý <input className="input input-sm" type="date" value={it.due_date} onChange={(e) => upd(d.key, { due_date: e.target.value })} /></label>
              <span className="small muted">{recipientsOf(it).length} người</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function DocDetail({ doc, reads, onClose, onChanged }) {
  const { me, byId, notify } = useApp()
  const nav = useNavigate()
  const isOwner = doc.created_by === me.id || me.is_admin
  const mine = reads.find((r) => r.user_id === me.id)
  const isRecipient = doc.recipients.includes(me.id)

  useEffect(() => { if (isRecipient && !mine) supabase.rpc('doc_mark_read', { p_doc: doc.id, p_ack: false }).then(onChanged) }, []) // eslint-disable-line

  const openFile = async (download) => {
    if (doc.file_path) {
      const { data, error } = await supabase.storage.from(DOCS).createSignedUrl(doc.file_path, 600, download ? { download: doc.file_name || true } : undefined)
      if (error) return notify(error.message, 'err')
      window.open(data.signedUrl, '_blank', 'noopener')
    } else if (doc.external_url) window.open(doc.external_url, '_blank', 'noopener')
  }
  const ack = async () => { await supabase.rpc('doc_mark_read', { p_doc: doc.id, p_ack: true }); notify('Đã xác nhận'); onChanged(); onClose() }
  const del = async () => {
    if (!confirm('Xóa văn bản này khỏi hệ thống?')) return
    const { error } = await supabase.from('documents').delete().eq('id', doc.id)
    if (error) return notify(error.message, 'err')
    notify('Đã xóa văn bản'); onChanged(); onClose()
  }
  const readIds = new Set(reads.map((r) => r.user_id))
  const notRead = doc.recipients.filter((id) => !readIds.has(id))

  return (
    <Modal title={doc.summary} onClose={onClose} wide>
      <div className="detail-meta">
        <div><span className="muted">Loại:</span> {doc.doc_type || '—'}</div>
        <div><span className="muted">Số hiệu:</span> <b>{doc.number || '—'}</b></div>
        <div><span className="muted">Ngày ban hành:</span> {dmy(doc.issued_date) || '—'}</div>
        <div><span className="muted">Cơ quan:</span> {doc.issuer || '—'}</div>
        <div><span className="muted">Người đăng:</span> {displayName(byId[doc.created_by])} · {fmtDateTime(doc.created_at)}</div>
        {doc.due_date && <div><span className="muted">Hạn xử lý:</span> <b className="text-amber">{dmy(doc.due_date)}</b></div>}
      </div>
      <div className="row-gap" style={{ marginTop: 12 }}>
        {(doc.file_path || doc.external_url) && <button className="btn btn-primary btn-sm" onClick={() => openFile(false)}>{doc.file_path ? 'Mở văn bản' : 'Mở liên kết'}</button>}
        {doc.file_path && <button className="btn btn-sm" onClick={() => openFile(true)}>Tải về</button>}
        {doc.archived_at && <span className="tag">Tệp đã chuyển sang lưu trữ năm{doc.external_url ? '' : ' — liên hệ Quản trị'}</span>}
        {isRecipient && doc.require_ack && !mine?.acknowledged_at && <button className="btn btn-gold btn-sm pulse-amber" onClick={ack}>Xác nhận đã đọc</button>}
        {mine?.acknowledged_at && <span className="badge st-done">Đã xác nhận {fmtDateTime(mine.acknowledged_at)}</span>}
        <span className="spacer" />
        {canAssign(me) && <button className="btn btn-sm" onClick={() => nav(`/giao-viec?doc=${doc.id}`)}>+ Giao việc từ văn bản</button>}
      </div>
      {doc.excerpt && <details style={{ marginTop: 12 }}><summary className="small muted">Nội dung trích (trang đầu)</summary><div className="desc small">{doc.excerpt}</div></details>}
      {isOwner && (
        <>
          <h4 className="section-title">Đã đọc {reads.length}/{doc.recipients.length}{doc.require_ack && ` · Đã xác nhận ${reads.filter((r) => r.acknowledged_at).length}`}</h4>
          {notRead.length > 0 && <div className="small"><span className="text-red strong">Chưa đọc:</span> {notRead.map((id) => displayName(byId[id])).join(', ')}</div>}
          <div className="modal-actions"><button className="btn btn-danger-ghost btn-sm" onClick={del}>Xóa văn bản</button></div>
        </>
      )}
    </Modal>
  )
}
