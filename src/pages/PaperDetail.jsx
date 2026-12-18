import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Modal } from '../components/ui'
import { displayName, fmtDateTime, fmtDay, fmtSize } from '../lib/utils'
import {
  ACCEPT_FILES, CRITERIA, FILE_KIND, PAPER_STATUS, PAPER_STEPS, RECOMMEND, REVIEW_STATUS, avgScore, confMail, isConfStaff, openConfFile, uploadConfFile, reviewSlots,
} from '../lib/conf'
import { AssignModal } from './ConfDetail'

export default function PaperDetail() {
  const { id } = useParams()
  const { me, notify } = useApp()
  const nav = useNavigate()
  const [p, setP] = useState(null)
  const [c, setC] = useState(null)
  const [reviews, setReviews] = useState([])
  const [authorReviews, setAuthorReviews] = useState([])
  const [events, setEvents] = useState([])
  const [people, setPeople] = useState({})
  const [assign, setAssign] = useState(false)
  const [decide, setDecide] = useState(null)
  const [edit, setEdit] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('papers').select('*, paper_files(*)').eq('id', id).maybeSingle()
    setP(data || false)
    if (!data) return
    const [cc, ev] = await Promise.all([
      supabase.from('conferences').select('*').eq('id', data.conference_id).maybeSingle(),
      supabase.from('paper_events').select('*').eq('paper_id', id).order('at'),
    ])
    setC(cc.data); setEvents(ev.data || [])
    if (isConfStaff(cc.data, me)) {
      const [r, ppl] = await Promise.all([supabase.from('reviews').select('*').eq('paper_id', id).order('assigned_at'), supabase.rpc('conf_people')])
      setReviews(r.data || []); setPeople(Object.fromEntries((ppl.data || []).map((x) => [x.id, x])))
    }
    if (data.author_id === me.id) {
      const ar = await supabase.rpc('paper_reviews_for_author', { p_paper: id })
      setAuthorReviews(ar.data || [])
    }
  }, [id, me])
  useEffect(() => { load() }, [load])

  if (p === null || (p && !c)) return <div className="empty"><span className="spinner" /></div>
  if (p === false) return <div className="empty">Không tìm thấy bài hoặc bạn không có quyền xem.</div>
  const staff = isConfStaff(c, me)
  const isAuthor = p.author_id === me.id
  const st = PAPER_STATUS[p.status]
  const files = [...(p.paper_files || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  const step = st?.step || 0
  const sl = reviewSlots(c, p, reviews)

  const addFile = async (kind, file) => {
    if (!file) return
    try {
      const up = await uploadConfFile(c.id, file, { uid: me.id })
      const { error } = await supabase.rpc('paper_add_file', { p_paper: p.id, p_kind: kind, p_path: up.path, p_name: up.name, p_size: up.size })
      if (error) throw error
      notify(`Đã nộp ${FILE_KIND[kind].toLowerCase()}`); load()
    } catch (e) { notify(e.message, 'err') }
  }
  const withdraw = async () => {
    const reason = prompt('Lý do rút bài (không bắt buộc):', '')
    if (reason === null) return
    const { error } = await supabase.rpc('paper_withdraw', { p_paper: p.id, p_reason: reason })
    if (error) return notify(error.message, 'err')
    notify('Đã rút bài'); load()
  }
  const unassign = async (r) => {
    if (!confirm('Gỡ người phản biện này khỏi bài?')) return
    const { error } = await supabase.rpc('review_unassign', { p_review: r.id })
    if (error) return notify(error.message, 'err')
    load()
  }

  return (
    <div>
      <div className="page-head">
        <button className="btn btn-ghost btn-sm" onClick={() => nav(`/hoi-thao/${c.id}`)}>← {c.short_name || 'Hội thảo'}</button>
        <span className={`badge ${st?.cls}`}>{st?.label}</span>
        <span className="spacer" />
        {staff && sl.free > 0 && <button className={`btn btn-sm ${sl.tie ? 'btn-gold' : 'btn-primary'}`} onClick={() => setAssign(true)}>{sl.tie ? `⚖ ${sl.agree}–${sl.disagree}: mời PB quyết định` : '+ Phản biện'}</button>}
        {staff && p.status !== 'withdrawn' && <button className="btn btn-sm btn-gold" onClick={() => setDecide('accepted')}>Ra quyết định</button>}
        {isAuthor && !['withdrawn', 'rejected'].includes(p.status) && <button className="btn btn-sm btn-danger-ghost" onClick={withdraw}>Rút bài</button>}
      </div>
      <h2 className="conf-title"><span className="paper-code">{p.code}</span> {p.title}</h2>
      <p className="muted small" style={{ marginTop: -6 }}>{c.title} · nộp lúc {fmtDateTime(p.created_at)}</p>

      {p.status !== 'withdrawn' && (
        <ol className="steps">
          {PAPER_STEPS.map((s, i) => {
            const n = i + 1
            const cls = p.status === 'rejected' && n >= 4 ? (n === 4 ? 'bad' : '') : n < step || (n === step && ['camera_ready'].includes(p.status)) ? 'done' : n === step ? 'cur' : ''
            return <li key={s} className={cls}><span>{n}</span>{p.status === 'rejected' && n === 4 ? 'Không chấp nhận' : s}</li>
          })}
        </ol>
      )}

      {p.decision_note && <div className={`alert ${p.status === 'revision' ? 'alert-warn' : p.status === 'rejected' ? 'alert-info' : 'alert-ok'}`} style={{ marginBottom: 12 }}>
        <b>Ban tổ chức:</b>&nbsp;{p.decision_note}</div>}
      {isAuthor && p.status === 'revision' && <div className="alert alert-err pulse" style={{ marginBottom: 12 }}>Bài cần chỉnh sửa theo ý kiến phản biện — nộp bản chỉnh sửa và bảng giải trình bên dưới.</div>}
      {isAuthor && p.status === 'accepted' && <div className="alert alert-ok" style={{ marginBottom: 12 }}>Bài đã được chấp nhận. Vui lòng nộp bản hoàn chỉnh{c.final_deadline ? ` trước ${fmtDay(c.final_deadline)}` : ''}.</div>}

      <div className="conf-info">
        <div className="conf-main">
          <section className="side-box">
            <div className="row-gap"><h4 style={{ margin: 0 }}>Thông tin bài</h4><span className="spacer" />
              {(staff || (isAuthor && ['submitted', 'revision', 'accepted'].includes(p.status))) && <button className="link" onClick={() => setEdit(true)}>Sửa</button>}</div>
            <dl className="kv kv-wide">
              {(isAuthor || staff) && <><dt>Tác giả</dt><dd className="pre">{p.authors || '—'}</dd></>}
              <dt>Đơn vị</dt><dd>{p.affiliation || '—'}</dd>
              {staff && people[p.author_id] && <><dt>Người nộp</dt><dd>{displayName(people[p.author_id])} · {people[p.author_id].email}{people[p.author_id].is_external && <span className="tag tag-sm" style={{ marginLeft: 6 }}>Ngoài khoa</span>}</dd></>}
              <dt>Từ khoá</dt><dd>{p.keywords || '—'}</dd>
            </dl>
            {p.abstract && <><h4>Tóm tắt</h4><p className="pre small">{p.abstract}</p></>}
          </section>

          {/* Phản biện — Ban tổ chức thấy đầy đủ; tác giả thấy ẩn danh sau khi có quyết định */}
          {staff && (
            <section className="side-box">
              <h4>Phản biện ({reviews.filter((r) => r.status === 'submitted').length}/{reviews.filter((r) => r.status !== 'declined').length} đã nộp)</h4>
              {reviews.length === 0 && <p className="muted small">Chưa phân công phản biện.</p>}
              {reviews.map((r) => <ReviewCard key={r.id} r={r} who={people[r.reviewer_id]} staff onRemove={r.status !== 'submitted' ? () => unassign(r) : null} />)}
            </section>
          )}
          {isAuthor && !staff && (
            <section className="side-box">
              <h4>Ý kiến phản biện</h4>
              {authorReviews.length === 0
                ? <p className="muted small">{['submitted', 'under_review', 'reviewed'].includes(p.status) ? 'Bài đang trong quá trình phản biện. Ý kiến phản biện sẽ hiển thị khi Ban tổ chức thông báo kết quả.' : 'Không có ý kiến phản biện.'}</p>
                : authorReviews.map((r, i) => <ReviewCard key={i} r={{ ...r, status: 'submitted' }} label={`${r.label}${r.round > 1 ? ' (vòng 2)' : ''}`} />)}
            </section>
          )}
        </div>

        <aside className="conf-side">
          <div className="side-box">
            <h4>Tệp bài viết</h4>
            <ul className="file-list">{files.map((f) => (
              <li key={f.id}><button className="link" onClick={() => openConfFile(f.path, f.name)}>{f.name}</button>
                <div className="muted small">{FILE_KIND[f.kind]} · {fmtSize(f.size)} · {fmtDateTime(f.created_at)}</div></li>))}</ul>
            {isAuthor && p.status === 'submitted' && <FilePick label="Thay tệp bài (trước hạn nộp)" onPick={(f) => addFile('submission', f)} />}
            {isAuthor && ['revision', 'revised'].includes(p.status) && <>
              <FilePick label="Nộp bản chỉnh sửa" primary onPick={(f) => addFile('revision', f)} />
              <FilePick label="Nộp bảng giải trình" onPick={(f) => addFile('response', f)} />
            </>}
            {isAuthor && ['accepted', 'camera_ready'].includes(p.status) && <FilePick label={p.status === 'camera_ready' ? 'Nộp lại bản hoàn chỉnh' : 'Nộp bản hoàn chỉnh'} primary onPick={(f) => addFile('camera_ready', f)} />}
          </div>
          <div className="side-box">
            <h4>Lịch sử xử lý</h4>
            <ul className="timeline">{events.map((e) => (
              <li key={e.id} className={e.internal ? 'internal' : ''}><span className="muted small">{fmtDateTime(e.at)}</span><div>{e.note}</div></li>))}</ul>
            {staff && <p className="muted small">Dòng nền vàng: chỉ Ban tổ chức thấy.</p>}
          </div>
        </aside>
      </div>

      {assign && <AssignModal c={c} paper={p} reviews={reviews} people={people} allReviews={reviews} onClose={() => setAssign(false)} onDone={() => { setAssign(false); load() }} />}
      {decide && <DecideModal p={p} reviews={reviews} onClose={() => setDecide(null)} onDone={() => { setDecide(null); load() }} />}
      {edit && <EditInfo p={p} onClose={() => setEdit(false)} onDone={() => { setEdit(false); load() }} />}
    </div>
  )
}

function FilePick({ label, onPick, primary }) {
  const [busy, setBusy] = useState(false)
  return (
    <label className={`btn btn-sm btn-block ${primary ? 'btn-primary' : ''}`} style={{ marginTop: 6 }}>
      {busy ? 'Đang tải lên…' : `⬆ ${label}`}
      <input type="file" hidden accept={ACCEPT_FILES} onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; setBusy(true); await onPick(f); setBusy(false) }} />
    </label>
  )
}

export function ReviewCard({ r, who, staff, label, onRemove }) {
  const avg = avgScore(r.scores)
  return (
    <div className="review-card">
      <div className="row-gap">
        <b>{label || (who ? displayName(who) : '…')}</b>
        {staff && who && <span className="muted small">{who.is_external ? who.affiliation || 'Ngoài khoa' : 'Khoa CNTT'}{r.round > 1 && ' · vòng 2'}</span>}
        <span className="spacer" />
        {staff && <span className={`badge ${REVIEW_STATUS[r.status]?.cls}`}>{REVIEW_STATUS[r.status]?.label}</span>}
        {onRemove && <button className="link danger small" onClick={onRemove}>gỡ</button>}
      </div>
      {staff && r.status !== 'submitted' && <div className="muted small">Mời lúc {fmtDateTime(r.assigned_at)}{r.due_at && ` · hạn ${fmtDay(r.due_at)}`}{r.status === 'declined' && r.comments_chair && ` · Lý do: ${r.comments_chair}`}</div>}
      {r.status === 'submitted' && <>
        <div className="row-gap small" style={{ marginTop: 4 }}>
          <span className={`tag ${r.recommendation === 'reject' ? '' : 'tag-role'}`}>Kết luận: {RECOMMEND[r.recommendation]}</span>
          {avg && <span className="tag">Điểm TB {avg}/5</span>}
          {CRITERIA.map(([k, l]) => r.scores?.[k] ? <span key={k} className="muted" title={l}>{l.split(',')[0]}: {r.scores[k]}</span> : null)}
        </div>
        {r.comments_author && <p className="pre small"><b>Ý kiến gửi tác giả:</b> {r.comments_author}</p>}
        {staff && r.comments_chair && <p className="pre small conf-private"><b>Ý kiến riêng gửi Ban tổ chức:</b> {r.comments_chair}</p>}
        {r.file_path && <button className="link small" onClick={() => openConfFile(r.file_path, r.file_name)}>📎 Phiếu phản biện: {r.file_name}</button>}
        {r.submitted_at && <div className="muted small">Nộp lúc {fmtDateTime(r.submitted_at)}</div>}
      </>}
    </div>
  )
}

function DecideModal({ p, reviews, onClose, onDone }) {
  const { notify } = useApp()
  const done = reviews.filter((r) => r.status === 'submitted')
  const [s, setS] = useState(p.status === 'accepted' || p.status === 'camera_ready' ? 'accepted' : p.status === 'rejected' ? 'rejected' : 'revision')
  const [note, setNote] = useState(p.decision_note || '')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('paper_decide', { p_paper: p.id, p_status: s, p_note: note })
    setBusy(false)
    if (error) return notify(error.message, 'err')
    confMail('decision', p.id)
    notify('Đã thông báo kết quả cho tác giả'); onDone()
  }
  return (
    <Modal title={`Quyết định — ${p.code}`} onClose={onClose}>
      {done.length > 0 && <div className="small" style={{ marginBottom: 10 }}>Kết luận phản biện: {done.map((r) => RECOMMEND[r.recommendation]).join(' · ')}</div>}
      {done.length === 0 && <p className="hint">Bài chưa có kết quả phản biện nào.</p>}
      <div className="seg" style={{ marginBottom: 10 }}>
        {[['accepted', 'Chấp nhận'], ['revision', 'Yêu cầu chỉnh sửa'], ['rejected', 'Không chấp nhận']].map(([k, l]) => <button key={k} type="button" className={s === k ? 'on' : ''} onClick={() => setS(k)}>{l}</button>)}
      </div>
      <label className="field">Ghi chú gửi tác giả<textarea className="input" rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder={s === 'revision' ? 'VD: Tác giả chỉnh sửa theo ý kiến phản biện, nộp bản sửa và bảng giải trình trước ngày …' : ''} /></label>
      <p className="muted small">Khi ra quyết định, tác giả thấy ý kiến phản biện (ẩn danh người phản biện, không gồm ý kiến riêng gửi Ban tổ chức) và nhận email thông báo.</p>
      <div className="form-actions"><button className="btn btn-ghost" onClick={onClose}>Huỷ</button><button className="btn btn-primary" disabled={busy} onClick={go}>Xác nhận quyết định</button></div>
    </Modal>
  )
}

function EditInfo({ p, onClose, onDone }) {
  const { notify } = useApp()
  const [f, setF] = useState({ title: p.title, authors: p.authors, affiliation: p.affiliation, abstract: p.abstract, keywords: p.keywords })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    const { error } = await supabase.rpc('paper_update_info', { p_paper: p.id, p_title: f.title, p_authors: f.authors, p_affiliation: f.affiliation, p_abstract: f.abstract, p_keywords: f.keywords })
    if (error) return notify(error.message, 'err')
    notify('Đã cập nhật thông tin bài'); onDone()
  }
  return (
    <Modal title="Sửa thông tin bài" onClose={onClose} wide>
      <div className="stack-form">
        <label className="field">Tên bài<input className="input" value={f.title} onChange={set('title')} /></label>
        <label className="field">Tác giả<textarea className="input" rows={3} value={f.authors} onChange={set('authors')} /></label>
        <label className="field">Đơn vị<input className="input" value={f.affiliation} onChange={set('affiliation')} /></label>
        <label className="field">Tóm tắt<textarea className="input" rows={5} value={f.abstract} onChange={set('abstract')} /></label>
        <label className="field">Từ khoá<input className="input" value={f.keywords} onChange={set('keywords')} /></label>
        <div className="form-actions"><button className="btn btn-ghost" onClick={onClose}>Huỷ</button><button className="btn btn-primary" onClick={save}>Lưu</button></div>
      </div>
    </Modal>
  )
}
