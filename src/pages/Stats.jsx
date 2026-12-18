import { useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { Stat, Empty } from '../components/ui'
import { DEPARTMENTS, ROLES } from '../lib/constants'
import { deptName, displayName, taskStatus, personStatus } from '../lib/utils'
import { exportXlsx, stamp } from '../lib/excel'

const blank = () => ({ total: 0, done: 0, late_done: 0, overdue: 0, soon: 0, ok: 0, review: 0, returned: 0 })
const add = (o, st) => { o.total++; o[st]++ }
const byRate = ([, a], [, b]) => rate(b) - rate(a) || onTime(b) - onTime(a) || b.total - a.total
const rate = (o) => (o.total ? Math.round(((o.done + o.late_done) / o.total) * 100) : 0)
const onTime = (o) => (o.total ? Math.round((o.done / o.total) * 100) : 0)

function schoolYearStart() {
  const d = new Date()
  const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1 // năm học bắt đầu tháng 8
  return `${y}-08-01`
}

export default function Stats() {
  const { tasks, byId, profiles } = useApp()
  const [from, setFrom] = useState(schoolYearStart())
  const [to, setTo] = useState('')
  const [dept, setDept] = useState('')
  const [sortKey, setSortKey] = useState('rate')

  const data = useMemo(() => {
    const fromT = from ? new Date(from + 'T00:00:00').getTime() : -Infinity
    const toT = to ? new Date(to + 'T23:59:59').getTime() : Infinity
    const inRange = tasks.filter((t) => { const d = new Date(t.deadline).getTime(); return d >= fromT && d <= toT })

    const all = blank()
    const perPerson = {}
    const perDept = Object.fromEntries([...Object.keys(DEPARTMENTS), 'none'].map((k) => [k, blank()]))
    const perRole = Object.fromEntries(Object.keys(ROLES).map((k) => [k, { tasks: 0, ...blank() }]))
    const taskSt = blank()

    for (const t of inRange) {
      perRole[t.assigned_as].tasks++
      let counted = false
      for (const a of t.task_assignees) {
        const p = byId[a.user_id]
        if (dept && p?.department !== dept) continue
        counted = true
        const st = personStatus(t, a)
        add(all, st)
        add(perPerson[a.user_id] ||= blank(), st)
        add(perDept[p?.department || 'none'], st)
        add(perRole[t.assigned_as], st)
      }
      if (counted) add(taskSt, taskStatus(t))
    }
    return { all, perPerson, perDept, perRole, taskSt }
  }, [tasks, byId, from, to, dept])

  const people = profiles
    .filter((p) => p.active && !p.is_service && (!dept || p.department === dept))
    .map((p) => ({ p, s: data.perPerson[p.id] || blank() }))
    .sort((a, b) => {
      if (sortKey === 'name') return (a.p.full_name || '').localeCompare(b.p.full_name || '', 'vi')
      if (sortKey === 'rate') return (b.s.total > 0) - (a.s.total > 0) || rate(b.s) - rate(a.s) || onTime(b.s) - onTime(a.s)
        || (b.s.done + b.s.late_done) - (a.s.done + a.s.late_done) || a.s.overdue - b.s.overdue
        || (a.p.full_name || '').localeCompare(b.p.full_name || '', 'vi')
      return b.s[sortKey] - a.s[sortKey] || b.s.total - a.s.total
    })

  const exportCSV = () => {
    const per = [['Hạng', 'Họ tên', 'Bộ môn', 'Được giao', 'Hoàn thành đúng hạn', 'Hoàn thành trễ hạn', 'Quá hạn chưa xong', 'Sắp đến hạn', 'Đang thực hiện', 'Tỉ lệ hoàn thành (%)', 'Tỉ lệ đúng hạn (%)']]
    people.forEach(({ p, s }, i) => per.push([s.total ? i + 1 : '', displayName(p), deptName(p.department), s.total, s.done, s.late_done, s.overdue, s.soon, s.ok, rate(s), onTime(s)]))
    const dep = [['Bộ môn', 'Lượt giao', 'Đúng hạn', 'Trễ hạn', 'Quá hạn', 'Sắp hạn', 'Đang làm', 'Tỉ lệ hoàn thành (%)']]
    Object.entries(data.perDept).filter(([, s]) => s.total).sort(byRate).forEach(([k, s]) => dep.push([k === 'none' ? 'Chưa xếp BM' : deptName(k), s.total, s.done, s.late_done, s.overdue, s.soon, s.ok, rate(s)]))
    const rol = [['Tư cách giao', 'Số việc', 'Lượt giao', 'Đúng hạn', 'Trễ hạn', 'Quá hạn', 'Tỉ lệ hoàn thành (%)']]
    Object.entries(data.perRole).filter(([, s]) => s.tasks).sort(byRate).forEach(([k, s]) => rol.push([ROLES[k], s.tasks, s.total, s.done, s.late_done, s.overdue, rate(s)]))
    exportXlsx(`thong-ke-giao-viec_${stamp()}`, [{ name: 'Theo giảng viên', rows: per }, { name: 'Theo bộ môn', rows: dep }, { name: 'Theo người giao', rows: rol }])
  }

  const a = data.all
  return (
    <div>
      <h2 className="page-title">Thống kê</h2>
      <div className="filters">
        <label className="inline">Hạn chót từ <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="inline">đến <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <select className="input" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">Toàn khoa</option>
          {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k}>BM {v}</option>)}
        </select>
        <div className="spacer" />
        <button className="btn" onClick={exportCSV}>Xuất Excel (.xlsx)</button>
      </div>

      <h4 className="section-title">Theo công việc</h4>
      <div className="stats-row">
        <Stat label="Số việc" value={data.taskSt.total} />
        <Stat label="Hoàn thành" value={data.taskSt.done + data.taskSt.late_done} tone="green" />
        <Stat label="Sắp đến hạn" value={data.taskSt.soon} tone="amber" />
        <Stat label="Quá hạn" value={data.taskSt.overdue} tone="red" />
      </div>

      <h4 className="section-title">Theo lượt thực hiện (mỗi người × mỗi việc)</h4>
      <div className="stats-row">
        <Stat label="Lượt giao" value={a.total} />
        <Stat label="Hoàn thành đúng hạn" value={a.done} tone="green" />
        <Stat label="Hoàn thành trễ hạn" value={a.late_done} tone="orange" />
        <Stat label="Quá hạn chưa xong" value={a.overdue} tone="red" />
        <Stat label="Đang thực hiện" value={a.ok + a.soon} tone="blue" />
        <Stat label="Tỉ lệ đúng hạn" value={`${onTime(a)}%`} />
      </div>
      {a.total > 0 && <StackBar s={a} />}

      <div className="grid-2 gap-lg">
        <section>
          <h4 className="section-title">Theo bộ môn</h4>
          <div className="table-wrap"><table className="table compact">
            <thead><tr><th>Bộ môn</th><th>Lượt</th><th>Đúng hạn</th><th>Trễ</th><th>Quá hạn</th><th>Hoàn thành</th></tr></thead>
            <tbody>
              {Object.entries(data.perDept).filter(([, s]) => s.total).sort(byRate).map(([k, s]) => (
                <tr key={k}><td className="nowrap">{k === 'none' ? 'Chưa xếp BM' : deptName(k)}</td><td>{s.total}</td><td>{s.done}</td><td>{s.late_done}</td>
                  <td className={s.overdue ? 'text-red' : ''}>{s.overdue}</td><td><Bar pct={rate(s)} /></td></tr>
              ))}
            </tbody>
          </table></div>
        </section>
        <section>
          <h4 className="section-title">Theo người giao</h4>
          <div className="table-wrap"><table className="table compact">
            <thead><tr><th>Tư cách giao</th><th>Số việc</th><th>Lượt</th><th>Quá hạn</th><th>Hoàn thành</th></tr></thead>
            <tbody>
              {Object.entries(data.perRole).filter(([, s]) => s.tasks).sort(byRate).map(([k, s]) => (
                <tr key={k}><td className="nowrap">{ROLES[k]}</td><td>{s.tasks}</td><td>{s.total}</td>
                  <td className={s.overdue ? 'text-red' : ''}>{s.overdue}</td><td><Bar pct={rate(s)} /></td></tr>
              ))}
            </tbody>
          </table></div>
        </section>
      </div>

      <h4 className="section-title">Theo giảng viên</h4>
      {people.length === 0 ? <Empty>Không có dữ liệu.</Empty> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th className="rank-col">#</th><Th k="name" cur={sortKey} set={setSortKey}>Giảng viên</Th><th>BM</th>
                <Th k="total" cur={sortKey} set={setSortKey}>Được giao</Th>
                <Th k="done" cur={sortKey} set={setSortKey}>Đúng hạn</Th>
                <Th k="late_done" cur={sortKey} set={setSortKey}>Trễ hạn</Th>
                <Th k="overdue" cur={sortKey} set={setSortKey}>Quá hạn</Th>
                <Th k="soon" cur={sortKey} set={setSortKey}>Sắp hạn</Th>
                <Th k="rate" cur={sortKey} set={setSortKey}>Hoàn thành</Th>
              </tr>
            </thead>
            <tbody>
              {people.map(({ p, s }, i) => (
                <tr key={p.id}>
                  <td className="rank-col">{sortKey === 'rate' && s.total ? <span className={`rank rank-${i + 1}`}>{i + 1}</span> : <span className="muted">{s.total ? i + 1 : '—'}</span>}</td>
                  <td>{displayName(p)}</td><td>{p.department || '—'}</td><td>{s.total}</td><td>{s.done}</td>
                  <td className={s.late_done ? 'text-orange' : ''}>{s.late_done}</td>
                  <td className={s.overdue ? 'text-red strong' : ''}>{s.overdue}</td>
                  <td className={s.soon ? 'text-amber' : ''}>{s.soon}</td>
                  <td>{s.total ? <Bar pct={rate(s)} /> : <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Th({ k, cur, set, children }) {
  return <th className="sortable" onClick={() => set(k)}>{children}{cur === k ? ' ▾' : ''}</th>
}

function Bar({ pct }) {
  return (
    <div className="mini-bar"><div><span style={{ width: `${pct}%` }} /></div><b>{pct}%</b></div>
  )
}

function StackBar({ s }) {
  const parts = [
    ['done', 'Đúng hạn'], ['late_done', 'Trễ hạn'], ['ok', 'Đang làm'], ['soon', 'Sắp hạn'], ['overdue', 'Quá hạn'],
  ].filter(([k]) => s[k])
  return (
    <div className="stackbar-wrap">
      <div className="stackbar">
        {parts.map(([k, l]) => <span key={k} className={`sb-${k}`} style={{ flexGrow: s[k] }} title={`${l}: ${s[k]}`} />)}
      </div>
      <div className="legend">
        {parts.map(([k, l]) => <span key={k}><i className={`sb-${k}`} />{l} {s[k]}</span>)}
      </div>
    </div>
  )
}
