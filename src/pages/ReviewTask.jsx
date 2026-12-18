import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { fmtDateTime, fmtDay, fmtSize } from '../lib/utils'
import { CRITERIA, FILE_KIND, RECOMMEND, REVIEW_STATUS, confMail, deadlineState, openConfFile, uploadConfFile } from '../lib/conf'

export default function ReviewTask() {
  const { rid } = useParams()
  const { me, notify } = useApp()
  const nav = useNavigate()
  const [r, setR] = useState(null)
  const [f, setF] = useState(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('my_reviews')
    const x = (data || []).find((y) => y.review_id === rid)
    setR(x || false)
    if (x) setF({ recommendation: x.recommendation || '', scores: x.scores || {}, comments_author: x.comments_author || '', comments_chair: x.comments_chair || '' })
  }, [rid])
  useEffect(() => { load() }, [load])

  if (r === null) return <div className="empty"><span className="spinner" /></div>
  if (r === false) return <div className="empty">Không tìm thấy phân công phản biện.</div>
  const locked = r.review_status === 'submitted' || r.review_status === 'declined'
  const dl = deadlineState(r.due_at)

  const respond = async (accept) => {
    let reason = ''
    if (!accept) { reason = prompt('Lý do từ chối phản biện (gửi Ban tổ chức):', ''); if (reason === null) return }
    const { error } = await supabase.rpc('review_respond', { p_review: r.review_id, p_accept: accept, p_reason: reason })
    if (error) return notify(error.message, 'err')
    notify(accept ? 'Đã nhận phản biện' : 'Đã từ chối phản biện'); load()
  }
  const save = async (final) => {
    if (final) {
      if (!f.recommendation) return notify('Chưa chọn kết luận phản biện', 'err')
      if (!f.comments_author.trim() && !file && !r.file_path) return notify('Cần nhập ý kiến gửi tác giả hoặc tải phiếu phản biện', 'err')
      if (!confirm('Nộp kết quả phản biện? Sau khi nộp sẽ không sửa được.')) return
    }
    setBusy(true)
    try {
      let up = null
      if (file) up = await uploadConfFile(r.conference_id, file, { uid: me.id })
      const { error } = await supabase.rpc('review_submit', { p_review: r.review_id, p_recommendation: f.recommendation || null, p_scores: f.scores,
        p_comments_author: f.comments_author, p_comments_chair: f.comments_chair, p_path: up?.path || null, p_name: up?.name || null, p_final: final })
      if (error) throw error
      if (final) confMail('reviewed', r.review_id)
      notify(final ? 'Đã nộp kết quả phản biện. Cảm ơn thầy/cô!' : 'Đã lưu bản nháp')
      setFile(null); load()
    } catch (e) { notify(e.message, 'err') }
    setBusy(false)
  }

  return (
    <div>
      <div className="page-head">
        <button className="btn btn-ghost btn-sm" onClick={() => nav('/hoi-thao')}>← Hội thảo</button>
        <span className={`badge ${REVIEW_STATUS[r.review_status]?.cls}`}>{REVIEW_STATUS[r.review_status]?.label}</span>
        {r.round > 1 && <span className="tag">Vòng 2 — bản đã chỉnh sửa</span>}
      </div>
      <h2 className="conf-title"><span className="paper-code">{r.code}</span> {r.title}</h2>
      <p className="muted small" style={{ marginTop: -6 }}>{r.conference_title} · mời lúc {fmtDateTime(r.assigned_at)}
        {r.due_at && <> · <span className={dl === 'past' && !locked ? 'text-red strong' : dl === 'soon' && !locked ? 'text-amber strong' : ''}>hạn phản biện {fmtDay(r.due_at)}</span></>}</p>

      {r.review_status === 'assigned' && (
        <div className="alert alert-warn" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          Ban tổ chức mời thầy/cô phản biện bài viết này. Vui lòng xác nhận:
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => respond(true)}>Nhận phản biện</button>
          <button className="btn btn-sm" onClick={() => respond(false)}>Từ chối</button>
        </div>
      )}

      <div className="conf-info">
        <div className="conf-main">
          <section className="side-box">
            <h4>Thông tin bài</h4>
            {r.blind ? <p className="muted small">Phản biện kín — thông tin tác giả được ẩn.</p> : <dl className="kv kv-wide"><dt>Tác giả</dt><dd className="pre">{r.authors}</dd><dt>Đơn vị</dt><dd>{r.affiliation}</dd></dl>}
            {r.keywords && <p className="small"><b>Từ khoá:</b> {r.keywords}</p>}
            {r.abstract && <><h4>Tóm tắt</h4><p className="pre small">{r.abstract}</p></>}
          </section>

          {f && r.review_status !== 'assigned' && r.review_status !== 'declined' && (
            <section className="side-box">
              <h4>Phiếu phản biện</h4>
              <table className="table compact score-table">
                <thead><tr><th>Tiêu chí</th>{[1, 2, 3, 4, 5].map((n) => <th key={n} className="center">{n}</th>)}</tr></thead>
                <tbody>{CRITERIA.map(([k, l]) => (
                  <tr key={k}><td>{l}</td>{[1, 2, 3, 4, 5].map((n) => (
                    <td key={n} className="center"><input type="radio" disabled={locked} name={k} checked={Number(f.scores[k]) === n}
                      onChange={() => setF({ ...f, scores: { ...f.scores, [k]: n } })} /></td>))}</tr>
                ))}</tbody>
              </table>
              <p className="muted small">1 = rất yếu · 3 = đạt · 5 = xuất sắc</p>
              <div className="field">Kết luận
                <div className="rec-pick">{Object.entries(RECOMMEND).map(([k, l]) => (
                  <label key={k} className={`pick ${f.recommendation === k ? 'on' : ''}`}><input type="radio" disabled={locked} checked={f.recommendation === k} onChange={() => setF({ ...f, recommendation: k })} /> {l}</label>))}
                </div>
              </div>
              <label className="field">Ý kiến gửi tác giả (nhận xét, yêu cầu chỉnh sửa)
                <textarea className="input" rows={8} disabled={locked} value={f.comments_author} onChange={(e) => setF({ ...f, comments_author: e.target.value })} /></label>
              <label className="field">Ý kiến riêng gửi Ban tổ chức (tác giả không thấy)
                <textarea className="input" rows={3} disabled={locked} value={f.comments_chair} onChange={(e) => setF({ ...f, comments_chair: e.target.value })} /></label>
              {!locked && <label className="field">Phiếu phản biện đã điền (tuỳ chọn){r.file_name && <span className="muted small"> — đã tải: {r.file_name}</span>}
                <input className="input" type="file" accept=".pdf,.doc,.docx" onChange={(e) => setFile(e.target.files[0] || null)} /></label>}
              {locked ? <div className="alert alert-ok">Đã nộp kết quả phản biện lúc {fmtDateTime(r.submitted_at)}.</div> : (
                <div className="form-actions">
                  <button className="btn" disabled={busy} onClick={() => save(false)}>Lưu nháp</button>
                  <button className="btn btn-primary" disabled={busy} onClick={() => save(true)}>{busy ? 'Đang nộp…' : 'Nộp kết quả phản biện'}</button>
                </div>
              )}
            </section>
          )}
        </div>
        <aside className="conf-side">
          <div className="side-box">
            <h4>Tệp bài viết</h4>
            {r.review_status === 'assigned' ? <p className="muted small">Nhận phản biện để tải bài viết.</p> : (
              <ul className="file-list">{[...(r.files || [])].reverse().map((x, i) => (
                <li key={i}><button className="link" onClick={() => openConfFile(x.path, x.name)}>{x.name}</button>
                  <div className="muted small">{FILE_KIND[x.kind]} · {fmtSize(x.size)} · {fmtDateTime(x.created_at)}</div></li>))}</ul>
            )}
          </div>
          <div className="side-box">
            <h4>Mẫu phiếu phản biện</h4>
            {r.review_form_path ? <button className="btn btn-sm btn-block" onClick={() => openConfFile(r.review_form_path, r.review_form_name)}>⬇ {r.review_form_name}</button> : <p className="muted small">Ban tổ chức không yêu cầu phiếu riêng — điền trực tiếp trên hệ thống.</p>}
            {r.file_path && <button className="link small" onClick={() => openConfFile(r.file_path, r.file_name)}>📎 Phiếu đã tải: {r.file_name}</button>}
          </div>
        </aside>
      </div>
    </div>
  )
}
