import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Empty } from '../components/ui'
import Icon from '../components/Icons'
import { MINUTE_SCOPES } from '../lib/constants'
import { displayName, fmtDateTime, normalize } from '../lib/utils'
import { exportMinutes } from '../lib/exporters'

export default function Minutes() {
  const { minutes, byId } = useApp()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [scope, setScope] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [group, setGroup] = useState('month')

  const list = minutes.filter((m) => {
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

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Biên bản họp</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => exportMinutes(list, byId)}><Icon name="download" size={15} /> Xuất Excel ({list.length})</button>
        <button className="btn btn-primary btn-sm" onClick={() => nav('/bien-ban/moi')}>+ Tạo biên bản</button>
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

      {list.length > 0 && (
        <div className="grid-2 gap-lg">
          <section className="vchart" style={{ flex: 2 }}>
            <div className="row-gap" style={{ marginBottom: 6 }}>
              <b className="small">Số cuộc họp theo thời gian</b><span className="spacer" />
              <div className="seg-sm">
                {[['month', 'Tháng'], ['quarter', 'Quý'], ['year', 'Năm']].map(([k, l]) => <button key={k} className={group === k ? 'on' : ''} onClick={() => setGroup(k)}>{l}</button>)}
              </div>
            </div>
            <div className="vbars">{stats.map((s) => <div key={s.k} className="vbar"><b>{s.n}</b><span style={{ height: `${(s.n / max) * 100}%` }} /></div>)}</div>
            <div className="vbar-lbls">{stats.map((s) => <span key={s.k}>{s.k}</span>)}</div>
          </section>
          <section className="vchart" style={{ flex: 1 }}>
            <b className="small">Theo cấp họp</b>
            <table className="table compact" style={{ border: 0, marginTop: 6 }}>
              <tbody>{byScope.map(([k, n]) => <tr key={k}><td>{MINUTE_SCOPES[k]}</td><td className="strong" style={{ textAlign: 'right' }}>{n}</td></tr>)}</tbody>
            </table>
          </section>
        </div>
      )}

      {list.length === 0 ? <Empty>Chưa có biên bản nào. Bấm “Tạo biên bản” để soạn trực tuyến.</Empty> : (
        <div className="table-wrap">
          <table className="table stack">
            <thead><tr><th>Thời gian</th><th>Cấp họp</th><th>Tiêu đề</th><th>Chủ trì · Thư ký</th><th>Tham dự</th><th>Người lập</th></tr></thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id} className="clickable" onClick={() => nav(`/bien-ban/${m.id}`)}>
                  <td className="nowrap">{fmtDateTime(m.meeting_at)}</td>
                  <td><span className="tag">{MINUTE_SCOPES[m.scope]}</span></td>
                  <td className="strong">{m.title}{m.meeting_type && <div className="muted small">{m.meeting_type}</div>}</td>
                  <td data-l="Chủ trì" className="small">{m.chair || '—'}{m.secretary && <div className="muted">TK: {m.secretary}</div>}</td>
                  <td data-l="Tham dự" className="small">{m.attendees.length} người</td>
                  <td data-l="Người lập" className="small">{displayName(byId[m.created_by])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
