import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Empty, Modal, Stat } from '../components/ui'
import { displayName, fmtDateTime, fmtDay, normalize, toLocalInput } from '../lib/utils'
import { exportXlsx, stamp } from '../lib/excel'
import {
  ACCEPT_FILES, CONF_LEVELS, CONF_STATUS, PAPER_STATUS, RECOMMEND, REVIEW_STATUS, avgScore, confMail, deadlineState,
  isConfStaff, openConfFile, uploadConfFile, confLink, reviewSlots,
} from '../lib/conf'

export default function ConfDetail() {
  const { id } = useParams()
  const { me, notify } = useApp()
  const nav = useNavigate()
  const [c, setC] = useState(null)
  const [papers, setPapers] = useState([])
  const [reviews, setReviews] = useState([])
  const [people, setPeople] = useState({})
  const [tab, setTab] = useState('info')

  const staff = isConfStaff(c, me)
  const load = useCallback(async () => {
    const { data } = await supabase.from('conferences').select('*').eq('id', id).maybeSingle()
    setC(data || false)
    if (!data) return
    const p = await supabase.from('papers').select('*, paper_files(*)').eq('conference_id', id).order('code')
    setPapers(p.data || [])
    if (isConfStaff(data, me)) {
      const ids = (p.data || []).map((x) => x.id)
      const [r, ppl] = await Promise.all([
        ids.length ? supabase.from('reviews').select('*').in('paper_id', ids) : { data: [] },
        supabase.rpc('conf_people'),
      ])
      setReviews(r.data || [])
      setPeople(Object.fromEntries((ppl.data || []).map((x) => [x.id, x])))
      setTab((t) => (t === 'info' ? 'papers' : t))
    }
  }, [id, me])
  useEffect(() => { load() }, [load])

  if (c === null) return <div className="empty"><span className="spinner" /></div>
  if (c === false) return <div className="empty">Không tìm thấy hội thảo.</div>
  const st = CONF_STATUS[c.status]
  const mine = papers.filter((p) => p.author_id === me.id)
  const canSubmit = c.status === 'open' && (!c.submission_deadline || new Date(c.submission_deadline) > new Date())

  return (
    <div>
      <div className="page-head">
        <button className="btn btn-ghost btn-sm" onClick={() => nav('/hoi-thao')}>← Hội thảo</button>
        <span className={`badge ${st.cls}`}>{st.label}</span>
        <span className="tag">{CONF_LEVELS[c.level]}</span>
        <span className="spacer" />
        {c.status !== 'draft' && <button className="btn btn-sm link-copy" title="Bấm để sao chép, gửi cho tác giả ngoài khoa" onClick={() => { navigator.clipboard?.writeText(confLink(c)); notify('Đã sao chép: ' + confLink(c)) }}>🔗 <span>{confLink(c).replace(/^https?:\/\//, '')}</span></button>}
        {staff && <button className="btn btn-sm" onClick={() => nav(`/hoi-thao/${c.id}/sua`)}>Sửa thông tin</button>}
      </div>
      <h2 className="conf-title">{c.title}{c.short_name && <span className="muted"> ({c.short_name})</span>}</h2>

      {staff && (
        <div className="tabs">
          <button className={tab === 'papers' ? 'on' : ''} onClick={() => setTab('papers')}>Quản lý bài ({papers.filter((p) => p.status !== 'withdrawn').length})</button>
          <button className={tab === 'reviewers' ? 'on' : ''} onClick={() => setTab('reviewers')}>Tiến độ phản biện</button>
          <button className={tab === 'info' ? 'on' : ''} onClick={() => setTab('info')}>Thông báo & nộp bài</button>
        </div>
      )}

      {tab === 'info' && <InfoTab c={c} mine={mine} canSubmit={canSubmit} reload={load} />}
      {tab === 'papers' && staff && <PapersTab c={c} papers={papers} reviews={reviews} people={people} reload={load} />}
      {tab === 'reviewers' && staff && <ReviewersTab papers={papers} reviews={reviews} people={people} />}
    </div>
  )
}

/* ---------------- Thông báo viết bài + nộp bài ---------------- */
function InfoTab({ c, mine, canSubmit, reload }) {
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const dl = deadlineState(c.submission_deadline)
  return (
    <div className="conf-info">
      <div className="conf-main">
        {c.call_text ? <div className="call-text">{c.call_text}</div> : <p className="muted">Ban tổ chức chưa đăng nội dung thông báo.</p>}
        {c.topics && (<><h4 className="section-title">Chủ đề nhận bài</h4><ul className="topics">{c.topics.split('\n').filter(Boolean).map((t, i) => <li key={i}>{t}</li>)}</ul></>)}
      </div>
      <aside className="conf-side">
        <div className="side-box">
          <h4>Mốc thời gian</h4>
          <dl className="kv">
            <dt>Hạn nộp bài</dt><dd className={dl === 'past' ? 'text-red' : dl === 'soon' ? 'text-amber strong' : 'strong'}>{c.submission_deadline ? fmtDateTime(c.submission_deadline) : '—'}</dd>
            <dt>Hạn phản biện</dt><dd>{c.review_deadline ? fmtDay(c.review_deadline) : '—'}</dd>
            <dt>Thông báo kết quả</dt><dd>{c.notify_date ? fmtDay(c.notify_date) : '—'}</dd>
            <dt>Nộp bản hoàn chỉnh</dt><dd>{c.final_deadline ? fmtDay(c.final_deadline) : '—'}</dd>
            <dt>Tổ chức</dt><dd className="strong">{c.held_at ? fmtDateTime(c.held_at) : 'Dự kiến, sẽ thông báo'}</dd>
            <dt>Địa điểm</dt><dd>{c.venue || '—'}</dd>
          </dl>
        </div>
        <div className="side-box">
          <h4>Tài liệu</h4>
          {c.template_path ? <button className="btn btn-sm btn-block" onClick={() => openConfFile(c.template_path, c.template_name)}>⬇ Mẫu trình bày bài viết</button> : <p className="muted small">Chưa có mẫu bài viết.</p>}
        </div>
        <div className="side-box">
          <h4>Bài của tôi</h4>
          {mine.length === 0 && <p className="muted small">Bạn chưa nộp bài cho hội thảo này.</p>}
          {mine.map((p) => (
            <button key={p.id} className="mini-paper" onClick={() => nav(`/hoi-thao/bai/${p.id}`)}>
              <b>{p.code}</b> {p.title}<br /><span className={`badge ${PAPER_STATUS[p.status]?.cls}`}>{PAPER_STATUS[p.status]?.label}</span>
            </button>
          ))}
          {canSubmit ? <button className="btn btn-primary btn-block" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>+ Nộp bài</button>
            : <p className="muted small">{c.status === 'open' ? 'Đã hết hạn nộp bài.' : 'Hội thảo hiện không nhận bài.'}</p>}
        </div>
      </aside>
      {open && <SubmitModal c={c} onClose={() => setOpen(false)} onDone={(pid) => { setOpen(false); reload(); nav(`/hoi-thao/bai/${pid}`) }} />}
    </div>
  )
}

function SubmitModal({ c, onClose, onDone }) {
  const { me, notify } = useApp()
  const [f, setF] = useState({ title: '', authors: me.full_name ? `${me.title ? me.title + ' ' : ''}${me.full_name} – ${me.affiliation || 'Trường Đại học Phạm Văn Đồng'} – ${me.email}` : '',
    affiliation: me.affiliation || (me.is_external ? '' : 'Khoa Công nghệ thông tin, Trường Đại học Phạm Văn Đồng'), abstract: '', keywords: '' })
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return notify('Chưa nhập tên bài', 'err')
    if (!file) return notify('Chưa chọn tệp bài viết', 'err')
    setBusy(true)
    try {
      const up = await uploadConfFile(c.id, file, { uid: me.id })
      const { data, error } = await supabase.rpc('paper_submit', { p_conf: c.id, p_title: f.title, p_authors: f.authors, p_affiliation: f.affiliation,
        p_abstract: f.abstract, p_keywords: f.keywords, p_path: up.path, p_name: up.name, p_size: up.size })
      if (error) throw error
      confMail('submitted', data)
      notify('Đã nộp bài thành công')
      onDone(data)
    } catch (err) { notify(err.message, 'err') }
    setBusy(false)
  }
  return (
    <Modal title={`Nộp bài — ${c.short_name || c.title}`} onClose={onClose} wide>
      <form onSubmit={submit} className="stack-form">
        <label className="field">Tên bài viết<input className="input" value={f.title} onChange={set('title')} /></label>
        <label className="field">Tác giả (mỗi dòng: Họ tên – Đơn vị – Email; tác giả liên hệ ghi trước)
          <textarea className="input" rows={3} value={f.authors} onChange={set('authors')} /></label>
        <label className="field">Đơn vị công tác<input className="input" value={f.affiliation} onChange={set('affiliation')} /></label>
        <label className="field">Tóm tắt<textarea className="input" rows={5} value={f.abstract} onChange={set('abstract')} /></label>
        <label className="field">Từ khoá<input className="input" value={f.keywords} onChange={set('keywords')} placeholder="Cách nhau bởi dấu phẩy" /></label>
        <label className="field">Tệp bài viết (PDF/Word, tối đa 30 MB)<input className="input" type="file" accept={ACCEPT_FILES} onChange={(e) => setFile(e.target.files[0] || null)} /></label>
        {c.blind && <p className="hint">Hội thảo phản biện kín: tệp bài viết không ghi tên, đơn vị tác giả.</p>}
        <div className="form-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>Huỷ</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang nộp…' : 'Nộp bài'}</button></div>
      </form>
    </Modal>
  )
}

/* ---------------- Ban tổ chức: quản lý bài ---------------- */
function PapersTab({ c, papers, reviews, people, reload }) {
  const nav = useNavigate()
  const [fs, setFs] = useState('')
  const [q, setQ] = useState('')
  const [assign, setAssign] = useState(null)
  const byPaper = useMemo(() => {
    const m = {}; reviews.forEach((r) => { (m[r.paper_id] ||= []).push(r) }); return m
  }, [reviews])
  const live = papers.filter((p) => p.status !== 'withdrawn')
  const cnt = (s) => papers.filter((p) => s.includes(p.status)).length
  const list = papers.filter((p) => (!fs || fs.split(',').includes(p.status))
    && (!q || normalize(`${p.code} ${p.title} ${p.authors} ${people[p.author_id]?.full_name || ''}`).includes(normalize(q))))

  const exportAll = () => {
    const rows = [['Mã', 'Tên bài', 'Tác giả', 'Đơn vị', 'Người nộp', 'Email', 'Ngoài khoa', 'Trạng thái', 'Số phản biện', 'Đã nộp PB', 'Điểm TB', 'Kết luận phản biện', 'Ghi chú quyết định', 'Ngày nộp']]
    papers.forEach((p) => {
      const rs = (byPaper[p.id] || []).filter((r) => r.status !== 'declined')
      const done = rs.filter((r) => r.status === 'submitted')
      const a = people[p.author_id] || {}
      rows.push([p.code, p.title, p.authors, p.affiliation, a.full_name || '', a.email || '', a.is_external ? 'x' : '', PAPER_STATUS[p.status]?.label,
        rs.length, done.length, done.map((r) => avgScore(r.scores)).filter(Boolean).join(' / '), done.map((r) => RECOMMEND[r.recommendation]).join(' / '),
        p.decision_note, fmtDateTime(p.created_at)])
    })
    const rv = [['Mã bài', 'Tên bài', 'Người phản biện', 'Đơn vị', 'Vòng', 'Trạng thái', 'Hạn', 'Nộp lúc', 'Kết luận', 'Điểm TB', 'Ý kiến gửi tác giả', 'Ý kiến gửi BTC']]
    reviews.forEach((r) => {
      const p = papers.find((x) => x.id === r.paper_id); const u = people[r.reviewer_id] || {}
      rv.push([p?.code, p?.title, u.full_name, u.affiliation || (u.is_external ? '' : 'Khoa CNTT'), r.round, REVIEW_STATUS[r.status]?.label, fmtDay(r.due_at),
        fmtDateTime(r.submitted_at), RECOMMEND[r.recommendation] || '', avgScore(r.scores), r.comments_author, r.comments_chair])
    })
    exportXlsx(`Hoi-thao_${(c.short_name || 'bai').replace(/\W+/g, '-')}_${stamp()}`, [{ name: 'Danh sách bài', rows }, { name: 'Phản biện', rows: rv }])
  }

  return (
    <div>
      <div className="stats-row">
        <Stat label="Tổng số bài" value={live.length} />
        <Stat label="Chờ phân công" value={cnt(['submitted', 'revised'])} tone={cnt(['submitted', 'revised']) ? 'amber' : ''} />
        <Stat label="Đang phản biện" value={cnt(['under_review'])} />
        <Stat label="Chờ quyết định" value={cnt(['reviewed'])} tone={cnt(['reviewed']) ? 'orange' : ''} />
        <Stat label="Chấp nhận" value={cnt(['accepted', 'camera_ready'])} tone="green" />
        <Stat label="Không chấp nhận" value={cnt(['rejected'])} />
      </div>
      <div className="toolbar">
        <input className="input input-sm" style={{ maxWidth: 260 }} placeholder="Tìm mã, tên bài, tác giả…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input input-sm" style={{ width: 230 }} value={fs} onChange={(e) => setFs(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="submitted,revised">Chờ phân công phản biện</option>
          {Object.entries(PAPER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={exportAll}>⬇ Xuất Excel</button>
      </div>
      {list.length === 0 ? <Empty>Chưa có bài nộp.</Empty> : (
        <div className="table-wrap"><table className="table compact stack">
          <thead><tr><th>Mã</th><th>Tên bài / tác giả</th><th>Phản biện</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>{list.map((p) => {
            const rs = (byPaper[p.id] || []).filter((r) => r.status !== 'declined')
            const a = people[p.author_id]
            const sl = reviewSlots(c, p, byPaper[p.id] || [])
            return (
              <tr key={p.id}>
                <td data-l="Mã" className="strong nowrap">{p.code}</td>
                <td data-l="Bài" className="row-link" onClick={() => nav(`/hoi-thao/bai/${p.id}`)}>
                  <div className="strong">{p.title}</div>
                  <div className="muted small">{a ? displayName(a) : ''}{a?.is_external && <span className="tag tag-sm" style={{ marginLeft: 6 }}>Ngoài khoa</span>}{p.affiliation && ` · ${p.affiliation}`}</div>
                </td>
                <td data-l="Phản biện">
                  <div className="chips">{rs.map((r) => (
                    <span key={r.id} className={`chip ${r.status === 'submitted' ? 'chip-done-ok' : r.status === 'assigned' ? 'chip-wait' : ''}`} title={REVIEW_STATUS[r.status]?.label}>
                      {people[r.reviewer_id]?.full_name?.split(' ').slice(-2).join(' ') || '…'}{r.round > 1 && ' (V2)'}{r.status === 'submitted' && ` ✓ ${RECOMMEND[r.recommendation]?.split(',')[0] || ''}`}
                    </span>))}
                    {sl.free > 0 && !sl.tie && <span className="chip chip-overdue">thiếu {sl.free}</span>}
                    {sl.tie && <span className="chip chip-wait" title="Kết quả các phản biện chia đều — mời thêm 1 phản biện để quyết định">⚖ {sl.agree}–{sl.disagree}: cần PB quyết định</span>}
                  </div>
                </td>
                <td data-l="Trạng thái"><span className={`badge ${PAPER_STATUS[p.status]?.cls}`}>{PAPER_STATUS[p.status]?.label}</span></td>
                <td className="nowrap">
                  {sl.free > 0 && <button className={`btn btn-xs ${sl.tie ? 'btn-gold' : 'btn-primary'}`} onClick={() => setAssign(p)}>{sl.tie ? '+ PB quyết định' : '+ Phản biện'}</button>}
                  <button className="btn btn-xs" onClick={() => nav(`/hoi-thao/bai/${p.id}`)}>Mở</button>
                </td>
              </tr>
            )
          })}</tbody>
        </table></div>
      )}
      {assign && <AssignModal c={c} paper={assign} reviews={byPaper[assign.id] || []} people={people} papers={papers} allReviews={reviews}
        onClose={() => setAssign(null)} onDone={() => { setAssign(null); reload() }} />}
    </div>
  )
}

export function AssignModal({ c, paper, reviews, people, allReviews, onClose, onDone }) {
  const { notify } = useApp()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState([])
  const [due, setDue] = useState(toLocalInput(c.review_deadline || new Date(Date.now() + 14 * 86400e3)))
  const [busy, setBusy] = useState(false)
  const taken = new Set(reviews.filter((r) => r.status !== 'declined').map((r) => r.reviewer_id))
  const load = useMemo(() => { const m = {}; allReviews.forEach((r) => { if (r.status !== 'declined' && r.status !== 'submitted') m[r.reviewer_id] = (m[r.reviewer_id] || 0) + 1 }); return m }, [allReviews])
  const sl = reviewSlots(c, paper, reviews)
  const cands = Object.values(people).filter((p) => p.id !== paper.author_id && !taken.has(p.id)
    && (!q || normalize(`${p.full_name} ${p.email} ${p.affiliation}`).includes(normalize(q))))
  const go = async () => {
    if (!sel.length) return notify('Chưa chọn người phản biện', 'err')
    if (sel.length > sl.free) return notify(`Chỉ được mời thêm ${sl.free} phản biện`, 'err')
    setBusy(true)
    for (const uid of sel) {
      const { data, error } = await supabase.rpc('review_assign', { p_paper: paper.id, p_reviewer: uid, p_due: due ? new Date(due).toISOString() : null })
      if (error) { notify(error.message, 'err'); setBusy(false); return }
      confMail('assigned', data)
    }
    notify(`Đã gửi lời mời phản biện cho ${sel.length} người`)
    setBusy(false); onDone()
  }
  return (
    <Modal title={`Chọn phản biện — ${paper.code}`} onClose={onClose} wide>
      <p className="strong" style={{ marginTop: 0 }}>{paper.title}</p>
      {sl.tie
        ? <div className="alert alert-warn" style={{ marginBottom: 8 }}>⚖ Kết quả {sl.agree} đồng ý – {sl.disagree} không đồng ý: mời thêm <b>1 phản biện</b> để quyết định.</div>
        : <div className="muted small" style={{ marginBottom: 6 }}>Vòng {sl.round}: đã có {sl.active}/{sl.required} phản biện — còn mời được <b>{sl.free}</b> người.</div>}
      {paper.keywords && <p className="muted small">Từ khoá: {paper.keywords}</p>}
      <div className="toolbar">
        <input className="input input-sm" placeholder="Tìm theo tên, email, đơn vị…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="inline small">Hạn phản biện <input className="input input-sm" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      </div>
      <div className="pick-list">
        {cands.map((p) => (
          <label key={p.id} className={`pick ${sel.includes(p.id) ? 'on' : ''}`}>
            <input type="checkbox" checked={sel.includes(p.id)} disabled={!sel.includes(p.id) && sel.length >= sl.free}
              onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />
            <span><b>{p.title ? p.title + ' ' : ''}{p.full_name || p.email}</b>
              <span className="muted small"> · {p.is_external ? (p.affiliation || 'Ngoài khoa') : `Khoa CNTT${p.department ? ' – BM ' + p.department : ''}`}</span></span>
            {load[p.id] ? <span className="tag tag-sm">{load[p.id]} bài đang phản biện</span> : null}
          </label>
        ))}
        {cands.length === 0 && <p className="muted small">Không có người phù hợp. Phản biện ngoài khoa cần tự đăng ký tài khoản "Tác giả / phản biện ngoài khoa" trước.</p>}
      </div>
      <div className="form-actions"><span className="muted small">Đã chọn {sel.length}/{sl.free}</span><span className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Huỷ</button>
        <button className="btn btn-primary" disabled={busy} onClick={go}>{busy ? 'Đang gửi…' : 'Gửi lời mời phản biện'}</button></div>
    </Modal>
  )
}

/* ---------------- Tiến độ phản biện theo người ---------------- */
function ReviewersTab({ papers, reviews, people }) {
  const nav = useNavigate()
  const rows = useMemo(() => {
    const m = {}
    reviews.forEach((r) => {
      const x = (m[r.reviewer_id] ||= { id: r.reviewer_id, total: 0, wait: 0, doing: 0, done: 0, declined: 0, late: 0, items: [] })
      x.total++; x.items.push(r)
      if (r.status === 'assigned') x.wait++
      if (r.status === 'accepted') x.doing++
      if (r.status === 'submitted') x.done++
      if (r.status === 'declined') x.declined++
      if (['assigned', 'accepted'].includes(r.status) && r.due_at && new Date(r.due_at) < new Date()) x.late++
    })
    return Object.values(m).sort((a, b) => b.late - a.late || (b.wait + b.doing) - (a.wait + a.doing))
  }, [reviews])
  if (!rows.length) return <Empty>Chưa phân công phản biện.</Empty>
  const code = (pid) => papers.find((p) => p.id === pid)?.code
  return (
    <div className="table-wrap"><table className="table compact stack">
      <thead><tr><th>Người phản biện</th><th>Được mời</th><th>Chờ nhận</th><th>Đang làm</th><th>Đã nộp</th><th>Từ chối</th><th>Quá hạn</th><th>Bài</th></tr></thead>
      <tbody>{rows.map((x) => {
        const u = people[x.id] || {}
        return (
          <tr key={x.id}>
            <td data-l="Phản biện"><b>{displayName(u)}</b><div className="muted small">{u.is_external ? u.affiliation || 'Ngoài khoa' : 'Khoa CNTT'} · {u.email}</div></td>
            <td data-l="Được mời">{x.total}</td><td data-l="Chờ nhận">{x.wait}</td><td data-l="Đang làm">{x.doing}</td>
            <td data-l="Đã nộp" className="text-green strong">{x.done}</td><td data-l="Từ chối">{x.declined}</td>
            <td data-l="Quá hạn" className={x.late ? 'text-red strong' : ''}>{x.late}</td>
            <td data-l="Bài"><div className="chips">{x.items.map((r) => <button key={r.id} className={`chip ${r.status === 'submitted' ? 'chip-done-ok' : ''}`} onClick={() => nav(`/hoi-thao/bai/${r.paper_id}`)}>{code(r.paper_id)}</button>)}</div></td>
          </tr>
        )
      })}</tbody>
    </table></div>
  )
}
