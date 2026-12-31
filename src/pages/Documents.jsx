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
import { InlineFile, viewerUrl } from '../components/FileView'

const PAGE = 40
const DOCS = 'docs'
const clean = (s) => s.replace(/[,()%*\\]/g, ' ').trim()
const dmy = (d) => (d ? fmtDate(d + 'T00:00:00') : '')

export default function Documents() {
  const { me, byId, setDocUnread } = useApp()
  const manager = canAssign(me)
  const [tab, setTab] = useState('list')
  const [f, setF] = useState({ q: '', year: '', type: '', unread: false, mine: false })
  const [open, setOpen] = useState(null)
  const [openReads, setOpenReads] = useState([])
  const [tick, setTick] = useState(0)
  const [total, setTotal] = useState({ must: 0, info: 0 })
  const nav = useNavigate()

  // Truy vấn chung cho cả hai cột; must = true: văn bản phải đọc (yêu cầu xác nhận), false: văn bản thông báo
  const build = useCallback(async (must, from = 0, to = 4999) => {
    let q = supabase.from('documents').select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
    if (must !== undefined) q = q.eq('require_ack', must)
    if (f.year) q = q.gte('issued_date', `${f.year}-01-01`).lte('issued_date', `${f.year}-12-31`)
    if (f.type) q = q.eq('doc_type', f.type)
    if (f.mine) q = q.contains('recipients', [me.id])
    const s = clean(f.q)
    if (s) q = q.or(`summary.ilike.%${s}%,number.ilike.%${s}%,issuer.ilike.%${s}%,excerpt.ilike.%${s}%`)
    if (f.unread) {
      const { data } = await supabase.rpc('doc_unread_ids')
      q = q.in('id', (data || []).length ? data : ['00000000-0000-0000-0000-000000000000'])
    }
    return q.range(from, to)
  }, [f, me.id])

  const refresh = useCallback(() => {
    setTick((n) => n + 1)
    supabase.rpc('doc_unread_count').then(({ data: n }) => setDocUnread(n || 0))
  }, [setDocUnread])
  useEffect(() => { supabase.rpc('doc_unread_count').then(({ data: n }) => setDocUnread(n || 0)) }, [setDocUnread])
  const count = total.must + total.info
  const openDoc = (d, rr) => { setOpen(d); setOpenReads(rr) }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i)

  const exportAll = async () => {
    const { data } = await (await build())
    const out = [['STT', 'Loại', 'Số hiệu', 'Ngày ban hành', 'Cơ quan ban hành', 'Trích yếu', 'Người nhận', 'Yêu cầu xác nhận', 'Hạn xử lý', 'Tệp', 'Liên kết', 'Người đăng', 'Ngày đăng']]
    ;(data || []).forEach((d, i) => out.push([i + 1, d.doc_type, d.number, dmy(d.issued_date), d.issuer, d.summary, d.recipients.length,
      d.require_ack ? 'Có' : 'Không', dmy(d.due_date), d.file_name, d.external_url, displayName(byId[d.created_by]), fmtDateTime(d.created_at)]))
    exportXlsx(`van-ban_${stamp()}`, [{ name: 'Văn bản', rows: out }])
  }

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Văn bản / Thông tin triển khai</h2>
        <span className="page-sub">{count} văn bản</span>
        <span className="spacer" />
        {manager && <button className="btn btn-primary btn-sm" onClick={() => nav('/giao-viec?loai=thong-bao')}>＋ Gửi văn bản / thông tin</button>}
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

          <div className="split2 doc-split">
            <DocColumn must build={build} tick={tick} me={me} manager={manager} onOpen={openDoc}
              onCount={(n) => setTotal((t) => (t.must === n ? t : { ...t, must: n }))} />
            <DocColumn must={false} build={build} tick={tick} me={me} manager={manager} onOpen={openDoc}
              onCount={(n) => setTotal((t) => (t.info === n ? t : { ...t, info: n }))} />
          </div>
        </>
      )}
      {open && <DocDetail doc={open} reads={openReads} onClose={() => setOpen(null)} onChanged={refresh} />}
    </div>
  )
}

// Một cột văn bản: tự tải, tự phân trang
function DocColumn({ must, build, tick, me, manager, onOpen, onCount }) {
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(0)
  const [reads, setReads] = useState({})
  const [loading, setLoading] = useState(false)
  useEffect(() => { setPage(0) }, [build])
  useEffect(() => {
    let live = true
    ;(async () => {
      setLoading(true)
      const { data, count: c } = await (await build(must, page * PAGE, page * PAGE + PAGE - 1))
      if (!live) return
      setRows(data || []); setCount(c || 0); onCount(c || 0)
      const ids = (data || []).map((d) => d.id)
      const m = {}
      if (ids.length) {
        const r = await supabase.from('document_reads').select('*').in('document_id', ids)
        ;(r.data || []).forEach((x) => { (m[x.document_id] ||= []).push(x) })
      }
      if (live) { setReads(m); setLoading(false) }
    })()
    return () => { live = false }
  }, [build, must, page, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  const unreadN = rows.filter((d) => d.recipients.includes(me.id) && !(reads[d.id] || []).some((x) => x.user_id === me.id)).length
  return (
    <section className={`pane ${must ? 'pane-tre' : 'pane-moi'}`}>
      <header>
        <b>{must ? 'Văn bản phải đọc' : 'Văn bản thông báo'}</b><span className="count">{count}</span>
        <small>{unreadN ? `${unreadN} chưa đọc` : must ? 'cần xác nhận đã đọc' : 'để biết'}</small>
      </header>
      <div className="pane-list">
        {rows.length === 0 && <p className="pane-empty">{loading ? 'Đang tải…' : 'Chưa có văn bản.'}</p>}
        {rows.map((d) => {
          const rr = reads[d.id] || []
          const mineRead = rr.find((x) => x.user_id === me.id)
          const unread = d.recipients.includes(me.id) && !mineRead
          const isOwner = d.created_by === me.id || me.is_admin
          return (
            <button key={d.id} className={`prow ${unread ? 'prow-unread' : ''}`} onClick={() => onOpen(d, rr)}>
              <span className="prow-main">
                <span className="prow-t">{unread && <i className="tag-new">Chưa đọc</i>}{d.summary}</span>
                <span className="prow-m">
                  {d.audience?.includes('exam') && <span className="tag tag-exam">Lịch thi</span>}
                  {must && mineRead?.acknowledged_at && <span className="tag tag-acked">✓ Đã xác nhận</span>}
                  {[d.number && `Số ${d.number}`, d.issuer, d.archived_at && 'Đã lưu trữ'].filter(Boolean).join('. ')}
                </span>
              </span>
              <span className="prow-r">
                <b>{dmy(d.issued_date) || fmtDate(d.created_at)}</b>
                {d.due_date && <span className="due-amber">Hạn {dmy(d.due_date)}</span>}
                <span>{isOwner || manager ? `Đã đọc ${rr.length}/${d.recipients.length}` : mineRead ? 'Đã đọc' : ''}</span>
              </span>
            </button>
          )
        })}
      </div>
      {count > PAGE && (
        <div className="load-more" style={{ gap: 8 }}>
          <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>← Trước</button>
          <span className="small muted" style={{ alignSelf: 'center' }}>Trang {page + 1}/{Math.ceil(count / PAGE)}</span>
          <button className="btn btn-sm" disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Sau →</button>
        </div>
      )}
    </section>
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
      const { data, error } = await supabase.storage.from(DOCS).createSignedUrl(doc.file_path, 3600, download ? { download: doc.file_name || true } : undefined)
      if (error) return notify(error.message, 'err')
      window.open(download ? data.signedUrl : viewerUrl(data.signedUrl, doc.file_name), '_blank', 'noopener')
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
        {(doc.file_path || doc.external_url) && <button className="btn btn-primary btn-sm" onClick={() => openFile(false)}>{doc.file_path ? 'Mở trong tab mới' : 'Mở liên kết'}</button>}
        {doc.file_path && <button className="btn btn-sm" onClick={() => openFile(true)}>Tải về</button>}
        {doc.archived_at && <span className="tag">Tệp đã chuyển sang lưu trữ năm{doc.external_url ? '' : ' — liên hệ Quản trị'}</span>}
        {isRecipient && doc.require_ack && !mine?.acknowledged_at && <button className="btn btn-gold btn-sm pulse-amber" onClick={ack}>Xác nhận đã đọc</button>}
        {mine?.acknowledged_at && <span className="badge st-done">Đã xác nhận {fmtDateTime(mine.acknowledged_at)}</span>}
        <span className="spacer" />
        {canAssign(me) && <button className="btn btn-sm" onClick={() => nav(`/giao-viec?doc=${doc.id}`)}>+ Giao việc từ văn bản</button>}
      </div>
      {doc.file_path && !doc.archived_at && <div style={{ marginTop: 10 }}><InlineFile bucket={DOCS} path={doc.file_path} name={doc.file_name} height="66vh" /></div>}
      {doc.excerpt && !doc.file_path && <details style={{ marginTop: 12 }}><summary className="small muted">Nội dung trích (trang đầu)</summary><div className="desc small">{doc.excerpt}</div></details>}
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
