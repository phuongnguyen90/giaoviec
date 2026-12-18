import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Empty } from '../components/ui'
import Icon from '../components/Icons'
import { MINUTE_SCOPES, MINUTE_STATUS } from '../lib/constants'
import { canChair, displayName, fmtDateTime, normalize, newMeetings, markMeetingsSeen } from '../lib/utils'
import { exportMinutes } from '../lib/exporters'

export default function Minutes() {
  const { me, minutes, byId } = useApp()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [scope, setScope] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [group, setGroup] = useState('month')
  const [view, setView] = useState('all')
  const mySec = minutes.filter((m) => m.secretary_id === me.id && m.status !== 'final' && new Date(m.meeting_at) <= new Date())
  const toFinal = minutes.filter((m) => m.chair_id === me.id && m.status === 'draft')
  const [, setTick] = useState(0)
  useEffect(() => { const f = () => setTick((x) => x + 1); window.addEventListener('meetings-seen', f); return () => window.removeEventListener('meetings-seen', f) }, [])
  const fresh = newMeetings(minutes, me)
  const openMeeting = (m) => { markMeetingsSeen(me.id, [m.id]); nav(`/bien-ban/${m.id}`) }
  const upcoming = minutes.filter((m) => new Date(m.meeting_at) > new Date() && (m.attendees.includes(me.id) || m.chair_id === me.id || m.secretary_id === me.id))

  const list = minutes.filter((m) => {
    if (view === 'upcoming' && !upcoming.includes(m)) return false
    if (view === 'mine' && !(m.attendees.includes(me.id) || m.chair_id === me.id || m.secretary_id === me.id)) return false
    if (scope && m.scope !== scope) return false
    const t = new Date(m.meeting_at).getTime()
    if (from && t < new Date(from + 'T00:00:00').getTime()) return false
    if (to && t > new Date(to + 'T23:59:59').getTime()) return false
    if (q && !normalize(`${m.title} ${m.meeting_type} ${m.content} ${m.conclusions} ${m.chair}`).includes(normalize(q))) return false
    return true
  })

  // Thống kê theo tháng / quý / năm
  const stats = useMemo(() => {
    const key = (d) => {
      const x = new Date(d)
      if (group === 'year') return `${x.getFullYear()}`
      if (group === 'quarter') return `Q${Math.floor(x.getMonth() / 3) + 1}/${x.getFullYear()}`
      return `${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`
    }
    const sortKey = (d) => { const x = new Date(d); return x.getFullYear() * 100 + (group === 'quarter' ? Math.floor(x.getMonth() / 3) : group === 'year' ? 0 : x.getMonth()) }
    const m = new Map()
    list.forEach((x) => {
      const k = key(x.meeting_at)
      const cur = m.get(k) || { k, s: sortKey(x.meeting_at), n: 0 }
      cur.n++; m.set(k, cur)
    })
    return [...m.values()].sort((a, b) => a.s - b.s).slice(-18)
  }, [list, group])
  const max = Math.max(1, ...stats.map((s) => s.n))
  const byScope = Object.keys(MINUTE_SCOPES).map((k) => [k, list.filter((m) => m.scope === k).length]).filter(([, n]) => n)

  const next = [...upcoming].sort((a, b) => new Date(a.meeting_at) - new Date(b.meeting_at)).slice(0, 6)
  const dd = (v) => { const d = new Date(v); return { day: String(d.getDate()).padStart(2, '0'), mon: `Th${d.getMonth() + 1}`, hm: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) } }

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Cuộc họp & Biên bản</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => exportMinutes(list, byId)}><Icon name="download" size={15} /> Xuất Excel ({list.length})</button>
        {canChair(me) && <button className="btn btn-primary btn-sm" onClick={() => nav('/bien-ban/moi')}>+ Tạo cuộc họp</button>}
      </div>

      {fresh.length > 0 && (
        <div className="mt-new">
          {fresh.map((m) => {
            const d = dd(m.meeting_at)
            return (
              <div key={m.id} className="mt-new-card pulse-mint">
                <div className="mt-date"><b>{d.day}</b><span>{d.mon}</span></div>
                <div className="mt-new-body">
                  <div className="mt-new-tag">🔔 Lịch họp mới{m.secretary_id === me.id ? ' — bạn là thư ký' : m.chair_id === me.id ? ' — bạn chủ trì' : ''}</div>
                  <div className="strong">{m.title}</div>
                  <div className="small muted">{d.hm} · {fmtDateTime(m.meeting_at).split(' ').slice(-1)[0]}{m.location ? ` · ${m.location}` : ''}{m.chair ? ` · Chủ trì: ${m.chair}` : ''}</div>
                </div>
                <div className="mt-new-act">
                  <button className="btn btn-sm btn-primary" onClick={() => openMeeting(m)}>Xem</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => markMeetingsSeen(me.id, [m.id])}>Đã biết</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {(mySec.length > 0 || toFinal.length > 0) && (
        <div className="alerts">
          {mySec.map((m) => <button key={m.id} className="alert alert-err pulse" onClick={() => nav(`/bien-ban/${m.id}/sua`)}>✍ Bạn là thư ký — cần soạn biên bản: <b>{m.title}</b></button>)}
          {toFinal.map((m) => <button key={m.id} className="alert alert-warn" onClick={() => nav(`/bien-ban/${m.id}/sua`)}>🖋 Biên bản chờ bạn chốt: <b>{m.title}</b></button>)}
        </div>
      )}

      <div className="mt-layout">
        <div className="mt-main">
          <div className="tabs">
            <button className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>Tất cả</button>
            <button className={view === 'upcoming' ? 'on' : ''} onClick={() => setView('upcoming')}>Sắp diễn ra <span className="count">{upcoming.length}</span></button>
            <button className={view === 'mine' ? 'on' : ''} onClick={() => setView('mine')}>Tôi tham dự</button>
          </div>
          <div className="toolbar">
            <input className="input search" placeholder="Tìm tiêu đề, nội dung, kết luận…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">Mọi cấp họp</option>
              {Object.entries(MINUTE_SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <label className="inline">Từ <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="inline">đến <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>

          {list.length === 0 ? <Empty>Chưa có cuộc họp nào.</Empty> : (
            <div className="mt-list">
              {[...list].sort((x, y) => {
                const now = Date.now(), a = new Date(x.meeting_at).getTime(), b = new Date(y.meeting_at).getTime()
                const fa = a > now, fb = b > now
                return fa !== fb ? (fa ? -1 : 1) : fa ? a - b : b - a
              }).map((m) => {
                const d = dd(m.meeting_at)
                const isNew = fresh.some((x) => x.id === m.id)
                const future = new Date(m.meeting_at) > new Date()
                return (
                  <button key={m.id} className={`mt-row ${future ? 'mt-future' : 'mt-past'} ${isNew ? 'mt-isnew' : ''}`} onClick={() => openMeeting(m)}>
                    <div className="mt-date"><b>{d.day}</b><span>{d.mon}</span></div>
                    <div className="mt-body">
                      <div className="mt-title">{future && <span className="unread-pill">{soonLabel(m.meeting_at)}</span>}{isNew && !future && <span className="mt-dot" />}{m.title}</div>
                      <div className="mt-meta">
                        <span>{d.hm}</span>{m.location && <span>{m.location}</span>}
                        <span>Chủ trì: {m.chair || '—'}</span>{m.secretary && <span>TK: {m.secretary}</span>}
                        <span>{m.attendees.length} người</span>{m.number && <span className="doc-no">Số {m.number}</span>}
                      </div>
                    </div>
                    <div className="mt-side">
                      <span className="tag">{MINUTE_SCOPES[m.scope]}</span>
                      <span className={`badge ${MINUTE_STATUS[m.status]?.cls}`}>{MINUTE_STATUS[m.status]?.label}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <aside className="mt-aside">
          <section className="side-box">
            <h4>Sắp diễn ra</h4>
            {next.length === 0 ? <p className="muted small">Không có cuộc họp sắp tới.</p> : next.map((m) => {
              const d = dd(m.meeting_at)
              return <button key={m.id} className="mt-next" onClick={() => openMeeting(m)}><span className="mt-next-d">{d.day}/{d.mon.replace('Th', '')} {d.hm}</span><span className="mt-next-t">{m.title}</span></button>
            })}
          </section>
          {list.length > 0 && (
            <section className="side-box">
              <div className="row-gap" style={{ marginBottom: 6 }}>
                <h4 style={{ margin: 0 }}>Số cuộc họp</h4><span className="spacer" />
                <div className="seg-sm">
                  {[['month', 'Tháng'], ['quarter', 'Quý'], ['year', 'Năm']].map(([k, l]) => <button key={k} className={group === k ? 'on' : ''} onClick={() => setGroup(k)}>{l}</button>)}
                </div>
              </div>
              <div className="vbars mt-bars">{stats.slice(-8).map((s) => <div key={s.k} className="vbar"><b>{s.n}</b><span style={{ height: `${(s.n / max) * 100}%` }} /></div>)}</div>
              <div className="vbar-lbls">{stats.slice(-8).map((s) => <span key={s.k}>{s.k}</span>)}</div>
            </section>
          )}
          {byScope.length > 0 && (
            <section className="side-box">
              <h4>Theo cấp họp</h4>
              {byScope.map(([k, n]) => (
                <div key={k} className="mt-scope"><span>{MINUTE_SCOPES[k]}</span><span className="mt-scope-bar"><i style={{ width: `${(n / Math.max(...byScope.map((x) => x[1]))) * 100}%` }} /></span><b>{n}</b></div>
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

// Nhãn thời gian cho cuộc họp sắp tới: Hôm nay / Ngày mai / N ngày nữa
function soonLabel(at) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  const d1 = new Date(at); d1.setHours(0, 0, 0, 0)
  const n = Math.round((d1 - d0) / 86400000)
  return n <= 0 ? 'Hôm nay' : n === 1 ? 'Ngày mai' : `Sắp họp · ${n} ngày nữa`
}
