import { useEffect, useState } from 'react'
import ShotPicker from './ShotPicker'
import { attachToTasks } from '../lib/taskfiles'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { QUICK_GROUPS } from '../lib/constants'
import { analyzeInfo, ocrImage } from '../lib/infoscan'
import { DOC_TYPES, extractDocMeta, extractDocxMeta, extractPdfMeta, extractPdfRows, sha256 } from '../lib/pdfmeta'
import { parseDispatch, parseExamFile } from '../lib/exam'
import { displayName, fmtSize, roleName, toLocalInput, userRoles, issuableUnits, ISSUING_UNITS } from '../lib/utils'

const DOCS = 'docs'
// Thông tin lấy sẵn từ hệ thống văn bản (tiện ích Chrome): trích yếu, số ký hiệu, ngày, đơn vị ban hành
const cap1 = (t) => (t ? t.charAt(0).toLocaleUpperCase('vi') + t.slice(1) : t)
function prefillOf(d) {
  const p = d.prefill
  if (!p) return {}
  const out = {}
  if (p.summary) out.summary = cap1(p.summary.replace(/^v\/v\s*/i, '').replace(/^về việc\s*/i, ''))
  if (p.doc_type) out.doc_type = p.doc_type
  if (p.issued_date) out.issued_date = p.issued_date
  if (p.issuer) out.issuer = p.issuer
  return out
}

const normRole = (r) => ({ 'Chấm thi': 'cham', 'Ra đề': 'de', 'Phản biện đề': 'pb' }[r] || 'coi')
const MODES = [['notify', 'Thông báo'], ['task', 'Kèm giao việc'], ['exam', 'Lịch coi thi']]

function plusDays(d) { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(17, 0, 0, 0); return toLocalInput(x) }

// Văn bản chờ gửi: 3 chế độ — thông báo / kèm giao việc / lịch coi thi (tự giao cho cán bộ có tên trong lịch)
export default function DocDrafts({ drafts, setDrafts, onDone, forceMode }) {
  const { me, activeProfiles, byId, notify, reload } = useApp()
  const [items, setItems] = useState({})
  const [busy, setBusy] = useState('')
  const [shots, setShots] = useState([])
  const roles = userRoles(me)
  const defRole = roles.find((r) => r === 'academic') || roles.find((r) => r !== 'admin') || roles[0]

  useEffect(() => {
    drafts.forEach(async (d) => {
      if (items[d.key]) return
      setItems((s) => ({ ...s, [d.key]: { loading: true } }))
      if (d.info) {
        let text = d.text || ''
        let hash = null
        try {
          if (d.file) {
            hash = await sha256(d.file)
            text = await ocrImage(d.file, (p) => setItems((s) => ({ ...s, [d.key]: { loading: true, progress: p } })))
          }
        } catch { text = '' }
        setItems((s) => ({ ...s, [d.key]: base({ doc_type: 'Thông tin', hash, ...infoFields(text), ...(forceMode ? { mode: forceMode } : {}), ...prefillOf(d) }) }))
        return
      }
      const f = d.file
      const isPdf = /\.pdf$/i.test(f.name)
      const isSheet = /\.(xlsx|xls|csv)$/i.test(f.name)
      const examHint = isSheet || /coi[\s_-]*thi|l[iị]ch[\s_-]*thi/i.test(f.name)
      const [meta, hash] = await Promise.all([
        isPdf ? extractPdfMeta(f) : /\.docx$/i.test(f.name) ? extractDocxMeta(f)
          : /\.doc$/i.test(f.name) ? supabase.auth.getSession().then(({ data }) => extractDocMeta(f, data.session?.access_token || ''))
          : Promise.resolve({ summary: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), scanned: !isSheet }),
        sha256(f),
      ])
      const dup = (await supabase.from('documents').select('id, file_path').eq('file_hash', hash).limit(1)).data?.[0] || null
      let slots = []
      const examLike = forceMode === 'exam' || examHint || /coi thi|lịch thi/i.test(meta.excerpt || '')
      if (examLike) {
        try {
          const pdfRows = isPdf ? await extractPdfRows(f) : null
          const full = meta.text || (pdfRows ? pdfRows.map((r) => r.join('\t')).join('\n') : '')
          const dp = full ? parseDispatch(full, activeProfiles) : null
          if (dp) { slots = dp.slots; slots.info = dp.info }
          else slots = await parseExamFile(f, activeProfiles, pdfRows)
        } catch { slots = [] }
      }
      const dl = meta.deadline
      const auto = dl ? { deadline_hint: dl.quote, due_date: dl.date, deadline: `${dl.date}T${dl.time || '17:00'}` } : {}
      setItems((s) => ({ ...s, [d.key]: base({ ...meta, ...auto, doc_type: meta.doc_type || (examLike ? 'Thông báo' : ''), hash, dup, slots,
        mode: forceMode || (examLike && slots.length ? 'exam' : 'notify'),
        summary: slots.info?.title ? slots.info.title.charAt(0).toLocaleUpperCase('vi') + slots.info.title.slice(1).toLocaleLowerCase('vi').replace(/kỳ i\b/, 'kỳ I').replace(/kỳ ii\b/, 'kỳ II') : meta.summary,
        ...prefillOf(d) }) }))
    })
  }, [drafts]) // eslint-disable-line

  // Phân tích chữ của thông tin (ảnh chụp / tin nhắn): nội dung, hạn, người liên quan gợi ý
  function infoFields(text) {
    const a = analyzeInfo(text, activeProfiles, forceMode === 'exam')
    const dl = a.deadline
    return { info_text: text, excerpt: text.slice(0, 2500), summary: a.summary, people: a.people, suggested: a.people,
      audience: a.people.length ? [] : ['all'], slots: a.slots, mode: a.slots.length ? 'exam' : 'notify',
      deadline_hint: dl?.quote || '', due_date: dl?.date || '', deadline: dl ? `${dl.date}T${dl.time || '17:00'}` : plusDays(7), dl_touched: false }
  }
  const reanalyze = (k) => setItems((s) => ({ ...s, [k]: { ...s[k], ...infoFields(s[k].info_text || ''), ...(forceMode ? { mode: forceMode } : {}) } }))

  function base(x) {
    return { doc_type: '', number: '', issued_date: '', issuer: '', summary: '', external_url: '', audience: ['all'], people: [],
      require_ack: true, due_date: '', mode: 'notify', deadline: plusDays(7), requires_evidence: false, report_mode: 'all',
      role: defRole, duration: 120, slots: [], unit: '', ...x }
  }
  const units = issuableUnits(me)
  const [peek, setPeek] = useState({})
  const loadPeek = async (unit, type) => {
    const { data } = await supabase.rpc('peek_doc_number', { p_unit: unit, p_type: type || '', p_kind: 'vb' })
    if (data) setPeek((x) => ({ ...x, [`${unit}|${type || ''}`]: data }))
  }
  const upd = (k, patch) => setItems((s) => ({ ...s, [k]: { ...s[k], ...patch } }))
  const updSlot = (k, key, patch) => setItems((s) => ({ ...s, [k]: { ...s[k], slots: s[k].slots.map((x) => (x.key === key ? { ...x, ...patch } : x)) } }))
  const remove = (k) => setDrafts((ds) => ds.filter((d) => d.key !== k))

  const recipientsOf = (it) => {
    if (it.mode === 'exam') return [...new Set(it.slots.flatMap((x) => x.people))]
    const ids = new Set(it.people)
    it.audience.forEach((a) => { const g = QUICK_GROUPS.find((x) => x.key === a); if (g) activeProfiles.filter(g.match).forEach((p) => ids.add(p.id)) })
    return [...ids]
  }

  const publishOne = async (d) => {
    const it = items[d.key]
    if (!it || it.loading) return false
    if (!it.summary?.trim()) { notify('Thiếu trích yếu', 'err'); return false }
    const recipients = recipientsOf(it)
    if (!recipients.length) { notify('Chưa có người nhận', 'err'); return false }
    if (it.mode !== 'notify' && !it.role) { notify('Bạn không có chức danh để giao việc', 'err'); return false }

    let file_path = null, file_name = '', file_size = 0
    if (d.file) {
      const year = (it.issued_date || new Date().toISOString()).slice(0, 4)
      const ext = (d.file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.pdf').toLowerCase()
      file_path = it.dup?.file_path || `${year}/${it.hash}${ext}`
      file_name = d.info ? `Anh-thong-tin_${(it.hash || '').slice(0, 8)}${ext}` : d.file.name; file_size = d.file.size
      if (!it.dup?.file_path) {
        const up = await supabase.storage.from(DOCS).upload(file_path, d.file, { upsert: false, contentType: d.file.type || undefined })
        if (up.error && !/exists|Duplicate/i.test(up.error.message)) { notify(up.error.message, 'err'); return false }
      }
    }
    const ins = await supabase.from('documents').insert({
      doc_type: it.doc_type || '', number: '', issued_date: it.issued_date || null, issuer: it.issuer || '',
      issuing_unit: it.unit || null,
      summary: it.summary.trim(), excerpt: (it.excerpt || '').slice(0, 2500), file_path, file_hash: it.hash || null, file_name, file_size,
      external_url: it.external_url || '', audience: it.mode === 'exam' ? ['exam'] : it.audience, recipients,
      require_ack: it.require_ack, due_date: it.due_date || (it.mode === 'task' ? it.deadline.slice(0, 10) : null), created_by: me.id,
    }).select('id, number').single()
    if (ins.error) { notify(ins.error.message, 'err'); return false }
    const docId = ins.data.id
    const num = ins.data.number || ''
    if (it.unit) notify(`Đã cấp số văn bản: ${num}`)
    const ref = `${it.doc_type || 'Văn bản'}${num ? ' số ' + num : ''}`

    const created = []
    const mk = async (title, description, deadline, people, req, report) => {
      const r = await supabase.rpc('create_task', { p_title: title.slice(0, 200), p_description: description, p_deadline: deadline,
        p_requires_evidence: req, p_assigned_as: it.role, p_assignees: people })
      if (r.error) { notify(r.error.message, 'err'); return false }
      await supabase.rpc('task_set_extra', { p_id: r.data, p_report_mode: report, p_document: docId })
      created.push(r.data)
      return true
    }
    if (it.mode === 'task') {
      await mk(it.summary, `Thực hiện theo ${ref}${it.issuer ? ' của ' + it.issuer : ''}. Xem văn bản kèm theo.`,
        new Date(it.deadline).toISOString(), recipients, it.requires_evidence, it.report_mode)
    }
    if (it.mode === 'exam') {
      let n = 0
      for (const s of it.slots.filter((x) => x.people.length && x.date)) {
        setBusy(`Đang tạo nhắc lịch ${++n}/${it.slots.length}…`)
        const role = s.role || 'Coi thi'
        const hp = `${s.subject || 'học phần'}${s.cls ? ' – ' + s.cls : ''}`
        const dd = (x) => new Date(x + 'T00:00:00').toLocaleDateString('vi-VN')
        const others = s.people.length > 1 ? ` Cùng thực hiện: ${s.people.map((id) => displayName(byId[id])).join(', ')}.` : ''
        let title, desc, due
        const buoi = s.session ? `buổi ${s.session}` : ''
        if (role === 'Ra đề' || role === 'Phản biện đề') {
          due = new Date(`${s.date}T17:00:00`)
          title = `${role}: ${hp} – nộp trước ${dd(s.date)}`
          desc = `${role} học phần ${hp} (thi ngày ${dd(s.examDate || s.date)}). Nộp đề trước ngày ${dd(s.date)}.${others} Theo ${ref}.`
        } else if (role === 'Chấm thi') {
          const start = new Date(`${s.date}T${s.time || '07:00'}:00`)
          due = new Date(start.getTime() + 4 * 3600000)
          title = `Chấm thi: ${hp} – ${buoi ? buoi + ' ' : ''}${dd(s.date)}`
          desc = `Chấm thi học phần ${hp}, ${buoi ? buoi + ' ' : ''}ngày ${dd(s.date)}${s.time ? ' (' + s.time + ')' : ''}.${others} Theo ${ref}.`
        } else {
          const start = new Date(`${s.date}T${s.time || '07:00'}:00`)
          due = new Date(start.getTime() + (Number(s.duration) || Number(it.duration) || 120) * 60000)
          title = `${role}: ${hp}${s.room ? ' – ' + (/^[A-Z]?\d/.test(s.room) ? 'P.' : '') + s.room : ''} – ${buoi ? buoi + ' ' : ''}${dd(s.date)} ${s.time}`
          desc = `${role} ${buoi ? buoi + ' ' : ''}lúc ${s.time} ngày ${dd(s.date)}${s.room ? ', ' + s.room : ''}.${others} Theo ${ref}.`
        }
        await mk(title, desc, due.toISOString(), s.people, false, 'none')
      }
    }
    const extra = d.info && d.file ? [d.file] : []
    if (created.length && (shots.length || extra.length)) {
      try { await attachToTasks(created, [...extra, ...shots]) } catch (e) { notify('Chưa đính kèm được ảnh: ' + e.message, 'err') }
    }
    return true
  }

  const publishAll = async () => {
    setBusy('Đang gửi…')
    let ok = 0
    for (const d of drafts) if (await publishOne(d)) { ok++; remove(d.key) }
    setBusy('')
    if (ok) { notify(`Đã gửi ${ok} văn bản`); setShots([]); onDone(); reload() }
  }

  return (
    <div className="panel drafts-panel">
      <div className="row-gap" style={{ marginBottom: 8 }}>
        <b className="drafts-title">{{ task: '📎 Giao việc kèm văn bản', notify: '📢 Văn bản thông báo', exam: '🗓 Nhắc lịch' }[forceMode] || '✉ Đang soạn gửi'} · {drafts.length} mục</b><span className="spacer" />
        {busy && <span className="small muted"><span className="spinner" /> {busy}</span>}
        <button className="btn btn-ghost btn-sm" onClick={() => setDrafts([])}>Bỏ tất cả</button>
        <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={publishAll}>{forceMode === 'task' ? 'Giao việc' : forceMode === 'exam' ? 'Gửi nhắc lịch' : 'Gửi'} ({drafts.length})</button>
      </div>
      {drafts.some((d) => items[d.key] && items[d.key].mode !== 'notify') && (
        <div className="shot-wrap">
          <div className="small strong" style={{ marginBottom: 4 }}>Ảnh chụp màn hình kèm theo việc được giao / nhắc coi thi <span className="muted" style={{ fontWeight: 400 }}>(tuỳ chọn — đính kèm vào mọi việc tạo ra)</span></div>
          <ShotPicker files={shots} busy={!!busy} onAdd={(l) => setShots((x) => [...x, ...l])} onRemove={(i) => setShots((x) => x.filter((_, j) => j !== i))} />
        </div>
      )}
      {drafts.map((d) => {
        const it = items[d.key]
        if (!it || it.loading) return <div key={d.key} className="draft muted small"><span className="spinner" /> {d.info && d.file ? `Đang nhận diện chữ trong ảnh${it?.progress ? ` ${Math.round(it.progress * 100)}%` : ''}… (lần đầu tải bộ đọc tiếng Việt, hơi lâu)` : `Đang đọc ${d.file?.name || 'nội dung'}…`}</div>
        const unmatched = [...new Set(it.slots.flatMap((s) => s.unmatched))]
        return (
          <div key={d.key} className="draft">
            <div className="row-gap small">
              {d.info ? <b>{d.file ? '🖼 Thông tin từ ảnh chụp' : '💬 Thông tin dán vào'}</b> : <b>📄 {d.file.name}</b>}
              {d.file && !d.info && <span className="muted">{fmtSize(d.file.size)}{it.pages ? ` · ${it.pages} trang` : ''}</span>}
              {it.scanned && d.file && /\.pdf$/i.test(d.file.name) && <span className="tag">PDF scan — kiểm tra thông tin</span>}
              {it.dup && <span className="tag tag-role">Tệp đã có — không tải lại</span>}
              <span className="spacer" />
              {!forceMode && <div className="seg-sm">{MODES.map(([k, l]) => <button key={k} className={it.mode === k ? 'on' : ''} onClick={() => upd(d.key, { mode: k })}>{l}</button>)}</div>}
              <button className="link danger" onClick={() => remove(d.key)}>bỏ</button>
            </div>
            <label className="sum-box">
              <span className="sum-label">{`Nội dung ${d.info ? 'thông tin' : 'văn bản'}`}{it.mode === 'task' ? ' — cũng là tên công việc' : ' (về việc gì)'}</span>
              <textarea className="input sum-input" rows={2} placeholder="Ví dụ: Nộp đề cương chi tiết học phần học kỳ II" value={it.summary} onChange={(e) => upd(d.key, { summary: e.target.value })} />
            </label>
            {d.info && <InfoSource d={d} it={it} onText={(t) => upd(d.key, { info_text: t })} onRedo={() => reanalyze(d.key)} />}
            {!d.info && <div className="meta-line">
              {it.showMeta ? (
                <div className="draft-grid">
                  <select className="input input-sm" value={it.doc_type} onChange={(e) => upd(d.key, { doc_type: e.target.value })}>
                    <option value="">Loại…</option>{DOC_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <input className="input input-sm" type="date" value={it.issued_date} onChange={(e) => upd(d.key, { issued_date: e.target.value })} title="Ngày ban hành" />
                  <input className="input input-sm" placeholder="Cơ quan ban hành" value={it.issuer} onChange={(e) => upd(d.key, { issuer: e.target.value })} />
                </div>
              ) : (
                <button type="button" className="meta-sum" onClick={() => upd(d.key, { showMeta: true })} title="Thông tin tự đọc từ văn bản — bấm để sửa">
                  {[it.doc_type, it.issued_date && it.issued_date.split('-').reverse().join('/'), it.issuer].filter(Boolean).join(' · ') || 'Chưa có loại, ngày ban hành…'}
                  <span className="meta-edit">✎ sửa</span>
                </button>
              )}
            </div>}
            {d.link && <input className="input input-sm no-cap" style={{ marginTop: 6 }} placeholder="Dán đường liên kết tới văn bản" value={it.external_url} onChange={(e) => upd(d.key, { external_url: e.target.value })} />}

            {it.mode !== 'exam' && (it.deadline_hint
              ? <div className="dl-found">⏰ Đã lấy hạn từ văn bản: <i>“{it.deadline_hint}”</i> → điền sẵn <b>{it.mode === 'task' ? 'Hạn chót' : 'Hạn xử lý'}</b> bên dưới, kiểm tra lại nếu cần</div>
              : <div className="dl-none">Không thấy hạn trong văn bản — tự chọn hạn nếu có</div>)}
            {it.mode !== 'exam' && (
              <div className="row-gap" style={{ marginTop: 6 }}>
                <span className="small muted">{it.mode === 'task' ? 'Giao cho:' : 'Gửi tới:'}</span>
                {QUICK_GROUPS.slice(0, 6).map((g) => {
                  const on = it.audience.includes(g.key)
                  return <button key={g.key} type="button" className={`qg ${on ? 'on' : ''}`} style={{ padding: '2px 9px' }}
                    onClick={() => upd(d.key, { audience: on ? it.audience.filter((x) => x !== g.key) : [...it.audience.filter((x) => g.key === 'all' ? false : x !== 'all'), g.key] })}><span className="qg-ic">{g.icon}</span>{g.label}</button>
                })}
                <select className="input input-sm" style={{ width: 170 }} value="" onChange={(e) => e.target.value && upd(d.key, { people: [...new Set([...it.people, e.target.value])] })}>
                  <option value="">+ Thêm người…</option>
                  {activeProfiles.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
                </select>
                {it.suggested?.length > 0 && <span className="tag tag-sug" title="Tự nhận diện từ nội dung — kiểm tra lại">✨ gợi ý {it.suggested.length} người</span>}
                {it.people.map((id) => <span key={id} className={`chip chip-sel ${it.suggested?.includes(id) ? 'chip-sug' : ''}`}>{displayName(byId[id])}<button onClick={() => upd(d.key, { people: it.people.filter((x) => x !== id) })}>✕</button></span>)}
                <span className="small strong">{recipientsOf(it).length} người</span>
              </div>
            )}

            {it.mode === 'notify' && (
              <div className="row-gap" style={{ marginTop: 6 }}>
                <div className={`ack-switch ${it.require_ack ? 'right' : ''}`} role="radiogroup" aria-label="Mức yêu cầu đọc">
                  <button type="button" className={!it.require_ack ? 'on' : ''} onClick={() => upd(d.key, { require_ack: false })}>Chỉ thông báo</button>
                  <button type="button" className={it.require_ack ? 'on' : ''} onClick={() => upd(d.key, { require_ack: true })}>✓ Bắt buộc đọc</button>
                </div>
                <span className="small muted">{it.require_ack ? 'Người nhận phải bấm "Xác nhận đã đọc"' : 'Mở xem là được tính đã đọc'}</span>
                <span className="spacer" />
                <label className="inline small">Hạn xử lý <input className={`input input-sm ${it.deadline_hint && !it.dl_touched ? 'dl-auto' : ''}`} type="date" value={it.due_date} onChange={(e) => upd(d.key, { due_date: e.target.value, dl_touched: true })} /></label>
              </div>
            )}

            {it.mode === 'task' && (
              <div className="row-gap draft-task">
                <label className="inline small">Hạn chót <input className={`input input-sm ${it.deadline_hint && !it.dl_touched ? 'dl-auto' : ''}`} type="datetime-local" value={it.deadline} onChange={(e) => upd(d.key, { deadline: e.target.value, dl_touched: true })} /></label>
                <label className="check small"><input type="checkbox" checked={it.requires_evidence} onChange={(e) => upd(d.key, { requires_evidence: e.target.checked })} /> Bắt buộc minh chứng</label>
                <select className="input input-sm" style={{ width: 'auto' }} value={it.report_mode} onChange={(e) => upd(d.key, { report_mode: e.target.value })}>
                  <option value="all">Email khi tất cả xong</option><option value="each">Email mỗi người xong</option><option value="none">Không email</option>
                </select>
                <select className="input input-sm" style={{ width: 'auto' }} value={it.role} onChange={(e) => upd(d.key, { role: e.target.value })}>
                  {roles.map((r) => <option key={r} value={r}>Giao với tư cách {roleName(r)}</option>)}
                </select>
              </div>
            )}

            {it.mode === 'exam' && (
              <div style={{ marginTop: 8 }}>
                <div className="row-gap small" style={{ marginBottom: 6 }}>
                  <b>{it.slots.length} việc cần nhắc · {recipientsOf(it).length} cán bộ</b>
                  {it.slots.info && <span className="muted">{[it.slots.info.khaothi && `${it.slots.info.khaothi} môn do Phòng Khảo thí phân — không hiển thị`, it.slots.info.giaovu && `${it.slots.info.giaovu} môn khảo thí phân Khoa → giao vụ`, it.slots.info.past && `${it.slots.info.past} mục đã qua`].filter(Boolean).join(' · ')}</span>}
                  <label className="inline" title="Dùng khi tệp không ghi thời gian làm bài">Thời lượng mặc định <input className="input input-sm" style={{ width: 70 }} type="number" value={it.duration} onChange={(e) => upd(d.key, { duration: e.target.value })} /> phút</label>
                  <select className="input input-sm" style={{ width: 'auto' }} value={it.role} onChange={(e) => upd(d.key, { role: e.target.value })}>
                    {roles.map((r) => <option key={r} value={r}>Giao với tư cách {roleName(r)}</option>)}
                  </select>
                </div>
                {it.slots.length === 0 && <div className="alert alert-warn">Không nhận diện được tên giảng viên nào trong tệp. Tệp Excel có cột “Cán bộ coi thi” cho kết quả tốt nhất; PDF scan không đọc được.</div>}
                {unmatched.length > 0 && <div className="alert alert-warn small" style={{ marginBottom: 6 }}>Tên không có trong danh sách Khoa (bỏ qua hoặc gán tay ở từng dòng): {unmatched.join(', ')}</div>}
                {it.slots.length > 0 && (
                  <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
                    <table className="table compact stack">
                      <thead><tr><th>Việc</th><th>Ngày</th><th>Buổi</th><th>Học phần · Lớp</th><th>Phòng</th><th>Cán bộ</th><th /></tr></thead>
                      <tbody>
                        {it.slots.map((s) => (
                          <tr key={s.key}>
                            <td><span className={`role-tag rt-${normRole(s.role)}`}>{s.role || 'Coi thi'}</span></td>
                            <td><input className="input input-sm" type="date" value={s.date} onChange={(e) => updSlot(d.key, s.key, { date: e.target.value })} /></td>
                            <td>
                              {s.role === 'Ra đề' || s.role === 'Phản biện đề' ? <span className="muted small">hạn nộp</span> : (
                                <select className="input input-sm" style={{ width: 84 }} value={s.session || (s.time >= '12:00' ? 'chiều' : 'sáng')}
                                  onChange={(e) => updSlot(d.key, s.key, { session: e.target.value, time: e.target.value === 'chiều' ? '13:30' : e.target.value === 'tối' ? '18:00' : '07:00' })}>
                                  <option value="sáng">Sáng</option><option value="chiều">Chiều</option><option value="tối">Tối</option>
                                </select>)}
                            </td>
                            <td className="small">{s.subject}{s.cls && <div className="muted">{s.cls}</div>}</td>
                            <td className="small">{s.room}</td>
                            <td>
                              <div className="chips">
                                {s.people.map((id) => <span key={id} className="chip chip-sel">{displayName(byId[id])}<button onClick={() => updSlot(d.key, s.key, { people: s.people.filter((x) => x !== id) })}>✕</button></span>)}
                                {s.unmatched.map((n) => <span key={n} className="chip chip-overdue" title="Không có trong danh sách Khoa">{n}</span>)}
                                <select className="input input-sm" style={{ width: 120 }} value="" onChange={(e) => e.target.value && updSlot(d.key, s.key, { people: [...new Set([...s.people, e.target.value])] })}>
                                  <option value="">+ Gán</option>{activeProfiles.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
                                </select>
                              </div>
                            </td>
                            <td><button className="link danger" onClick={() => upd(d.key, { slots: it.slots.filter((x) => x.key !== s.key) })}>bỏ</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="muted small">Mỗi dòng tạo một việc giao đúng cán bộ: Coi thi, Chấm thi (buổi sáng/chiều lấy theo cột Sáng/Chiều của lịch), Ra đề / Phản biện đề (hạn nộp trước ngày thi 2 tuần). Mỗi cán bộ được nhắc trên trang "Việc của tôi" và qua email: chiều hôm trước (theo ngày) và tối Chủ nhật (lịch cả tuần). Tên gọi được đổi ra họ tên đầy đủ; môn do Phòng Khảo thí phân không hiển thị, nếu phân cho Khoa thì giao cho giáo vụ.</p>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// Ảnh gốc + chữ nhận diện được (sửa được), bấm phân tích lại để cập nhật gợi ý
function InfoSource({ d, it, onText, onRedo }) {
  const [url, setUrl] = useState('')
  const [open, setOpen] = useState(!it.info_text)
  useEffect(() => { if (!d.file) return undefined; const u = URL.createObjectURL(d.file); setUrl(u); return () => URL.revokeObjectURL(u) }, [d.file])
  return (
    <div className="info-src">
      {url && <a href={url} target="_blank" rel="noreferrer" title="Xem ảnh gốc"><img src={url} alt="" /></a>}
      <div className="info-txt">
        <button type="button" className="link small" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} {d.file ? 'Chữ nhận diện từ ảnh' : 'Nội dung gốc'}{it.info_text ? '' : ' (không đọc được — gõ hoặc dán vào)'}</button>
        {open && <>
          <textarea className="input input-sm no-cap" rows={5} value={it.info_text} onChange={(e) => onText(e.target.value)} placeholder="Nội dung tin nhắn / lịch…" />
          <button type="button" className="btn btn-xs" onClick={onRedo}>↻ Phân tích lại (nội dung, hạn, người liên quan)</button>
        </>}
      </div>
    </div>
  )
}
