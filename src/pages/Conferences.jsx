import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Empty } from '../components/ui'
import { fmtDateTime, fmtDay } from '../lib/utils'
import { CONF_LEVELS, CONF_STATUS, PAPER_STATUS, REVIEW_STATUS, canOrganize, deadlineState, isConfStaff } from '../lib/conf'

export default function Conferences() {
  const { me } = useApp()
  const nav = useNavigate()
  const [confs, setConfs] = useState(null)
  const [counts, setCounts] = useState({})
  const [papers, setPapers] = useState([])
  const [reviews, setReviews] = useState([])
  const [tab, setTab] = useState('conf')

  useEffect(() => {
    (async () => {
      const [c, n, p, r] = await Promise.all([
        supabase.from('conferences').select('*').order('created_at', { ascending: false }),
        supabase.rpc('conf_counts'),
        supabase.from('papers').select('id, conference_id, code, title, status, author_id, updated_at').order('updated_at', { ascending: false }),
        supabase.rpc('my_reviews'),
      ])
      setConfs(c.data || [])
      setCounts(Object.fromEntries((n.data || []).map((x) => [x.conference_id, x])))
      setPapers(p.data || [])
      setReviews(r.data || [])
    })()
  }, [])

  if (!confs) return <div className="empty"><span className="spinner" /></div>
  const confById = Object.fromEntries(confs.map((c) => [c.id, c]))
  const myPapers = papers.filter((p) => p.author_id === me.id)
  const managed = confs.filter((c) => isConfStaff(c, me))
  const toAssign = papers.filter((p) => p.author_id !== me.id && ['submitted', 'revised'].includes(p.status) && isConfStaff(confById[p.conference_id], me))
  const toDecide = papers.filter((p) => p.author_id !== me.id && p.status === 'reviewed' && isConfStaff(confById[p.conference_id], me))
  const invites = reviews.filter((r) => r.review_status === 'assigned')
  const doing = reviews.filter((r) => r.review_status === 'accepted')
  const needFix = myPapers.filter((p) => p.status === 'revision' || p.status === 'accepted')

  return (
    <div>
      <div className="page-head">
        <h2>Hội thảo khoa học</h2>
        <span className="spacer" />
        {canOrganize(me) && <button className="btn btn-primary btn-sm" onClick={() => nav('/hoi-thao/moi')}>+ Tổ chức hội thảo</button>}
      </div>

      {(invites.length + doing.length + toAssign.length + toDecide.length + needFix.length) > 0 && (
        <div className="alerts">
          {invites.map((r) => <button key={r.review_id} className="alert alert-err pulse" onClick={() => nav(`/hoi-thao/phan-bien/${r.review_id}`)}>✉ Mời phản biện bài <b>{r.code}</b> — {r.conference_title}</button>)}
          {doing.map((r) => <button key={r.review_id} className={`alert ${deadlineState(r.due_at) ? 'alert-err' : 'alert-warn'}`} onClick={() => nav(`/hoi-thao/phan-bien/${r.review_id}`)}>✍ Cần nộp phản biện bài <b>{r.code}</b>{r.due_at && <> — hạn {fmtDay(r.due_at)}</>}</button>)}
          {toAssign.length > 0 && <button className="alert alert-warn" onClick={() => setTab('manage')}>🗂 {toAssign.length} bài chờ phân công phản biện</button>}
          {toDecide.length > 0 && <button className="alert alert-warn" onClick={() => setTab('manage')}>⚖ {toDecide.length} bài đủ phản biện, chờ quyết định</button>}
          {needFix.map((p) => <button key={p.id} className="alert alert-warn" onClick={() => nav(`/hoi-thao/bai/${p.id}`)}>{p.status === 'revision' ? '✎ Bài' : '📄 Nộp bản hoàn chỉnh bài'} <b>{p.code}</b>{p.status === 'revision' ? ' cần chỉnh sửa' : ''}</button>)}
        </div>
      )}

      <div className="tabs">
        <button className={tab === 'conf' ? 'on' : ''} onClick={() => setTab('conf')}>Hội thảo ({confs.length})</button>
        <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>Bài của tôi ({myPapers.length})</button>
        <button className={tab === 'review' ? 'on' : ''} onClick={() => setTab('review')}>Phản biện của tôi ({reviews.length})</button>
        {managed.length > 0 && <button className={tab === 'manage' ? 'on' : ''} onClick={() => setTab('manage')}>Tôi phụ trách ({managed.length})</button>}
      </div>

      {tab === 'conf' && (confs.length === 0 ? <Empty>Chưa có hội thảo nào được công bố.</Empty> : (
        <div className="conf-grid">{confs.map((c) => <ConfCard key={c.id} c={c} n={counts[c.id]} me={me} onOpen={() => nav(`/hoi-thao/${c.id}`)} />)}</div>
      ))}

      {tab === 'manage' && (
        <div className="conf-grid">{managed.map((c) => <ConfCard key={c.id} c={c} n={counts[c.id]} me={me} onOpen={() => nav(`/hoi-thao/${c.id}`)} />)}</div>
      )}

      {tab === 'mine' && (myPapers.length === 0 ? <Empty>Bạn chưa nộp bài nào. Mở một hội thảo đang nhận bài để nộp.</Empty> : (
        <div className="table-wrap"><table className="table compact stack">
          <thead><tr><th>Mã</th><th>Tên bài</th><th>Hội thảo</th><th>Trạng thái</th><th>Cập nhật</th></tr></thead>
          <tbody>{myPapers.map((p) => (
            <tr key={p.id} className="row-link" onClick={() => nav(`/hoi-thao/bai/${p.id}`)}>
              <td data-l="Mã" className="strong">{p.code}</td><td data-l="Tên bài">{p.title}</td>
              <td data-l="Hội thảo" className="muted">{confById[p.conference_id]?.title}</td>
              <td data-l="Trạng thái"><span className={`badge ${PAPER_STATUS[p.status]?.cls}`}>{PAPER_STATUS[p.status]?.label}</span></td>
              <td data-l="Cập nhật" className="nowrap muted">{fmtDateTime(p.updated_at)}</td>
            </tr>))}</tbody>
        </table></div>
      ))}

      {tab === 'review' && (reviews.length === 0 ? <Empty>Bạn chưa được mời phản biện bài nào.</Empty> : (
        <div className="table-wrap"><table className="table compact stack">
          <thead><tr><th>Mã</th><th>Tên bài</th><th>Hội thảo</th><th>Vòng</th><th>Hạn</th><th>Trạng thái</th></tr></thead>
          <tbody>{reviews.map((r) => (
            <tr key={r.review_id} className="row-link" onClick={() => nav(`/hoi-thao/phan-bien/${r.review_id}`)}>
              <td data-l="Mã" className="strong">{r.code}</td><td data-l="Tên bài">{r.title}</td>
              <td data-l="Hội thảo" className="muted">{r.conference_title}</td><td data-l="Vòng">{r.round}</td>
              <td data-l="Hạn" className={`nowrap ${r.review_status !== 'submitted' && deadlineState(r.due_at) === 'past' ? 'text-red strong' : ''}`}>{r.due_at ? fmtDay(r.due_at) : '—'}</td>
              <td data-l="Trạng thái"><span className={`badge ${REVIEW_STATUS[r.review_status]?.cls}`}>{REVIEW_STATUS[r.review_status]?.label}</span></td>
            </tr>))}</tbody>
        </table></div>
      ))}
    </div>
  )
}

function ConfCard({ c, n, me, onOpen }) {
  const st = CONF_STATUS[c.status] || CONF_STATUS.draft
  const dl = c.status === 'open' ? deadlineState(c.submission_deadline) : ''
  const role = c.chair_id === me.id ? 'Chủ trì' : c.secretary_id === me.id ? 'Thư ký' : ''
  return (
    <button className="conf-card" onClick={onOpen}>
      <div className="row-gap small">
        <span className={`badge ${st.cls}`}>{st.label}</span>
        <span className="tag">{CONF_LEVELS[c.level]}</span>
        {role && <span className="tag tag-role">{role}</span>}
      </div>
      <h3>{c.title}</h3>
      <div className="conf-meta">
        {c.held_at && <span>🗓 {fmtDateTime(c.held_at)}</span>}
        {c.venue && <span>📍 {c.venue}</span>}
        {c.submission_deadline && <span className={dl === 'past' ? 'text-red' : dl === 'soon' ? 'text-amber strong' : ''}>⏳ Hạn nộp bài: {fmtDateTime(c.submission_deadline)}</span>}
      </div>
      {n && (
        <div className="conf-nums">
          <span><b>{n.total}</b> bài</span><span><b>{n.under_review}</b> đang xét</span>
          <span className="text-green"><b>{n.accepted}</b> chấp nhận</span>{n.rejected > 0 && <span><b>{n.rejected}</b> từ chối</span>}
        </div>
      )}
    </button>
  )
}
