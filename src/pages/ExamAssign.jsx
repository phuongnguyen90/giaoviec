import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../lib/store'
import { displayName, normalize, shortName, userRoles } from '../lib/utils'
import { exportXlsx } from '../lib/excel'
import { SESSIONS, autoAssign, busyMap, callNames, fmtD, sessionOrder, weekday } from '../lib/examAssign'
import { Empty } from '../components/ui'

const todayISO = () => new Date().toISOString().slice(0, 10)

export default function ExamAssign() {
  const { me, activeProfiles, byId, leaves, notify, reload } = useApp()
  const canEdit = !!(me.is_academic_affairs || me.is_dean || me.is_admin)
  const [sp, setSp] = useSearchParams()
  const [rounds, setRounds] = useState([])
  const [sessions, setSessions] = useState([])
  const [proc, setProc] = useState({}) // session_id -> [user_id]
  const [busyMsg, setBusyMsg] = useState('')
  const [onlyMine, setOnlyMine] = useState(!canEdit)
  const rid = sp.get('dot') || rounds[0]?.id
  const round = rounds.find((r) => r.id === rid)

  const loadRounds = async () => {
    const { data } = await supabase.from('exam_rounds').select('*').order('created_at', { ascending: false })
    setRounds(data || [])
  }
  const loadRound = async (id) => {
    if (!id) { setSessions([]); setProc({}); return }
    const { data: ss } = await supabase.from('exam_sessions').select('*').eq('round_id', id)
    const ids = (ss || []).map((s) => s.id)
    const { data: ps } = ids.length ? await supabase.from('exam_proctors').select('*').in('session_id', ids) : { data: [] }
    const m = {}; (ps || []).forEach((p) => { (m[p.session_id] ||= []).push(p.user_id) })
    setSessions(ss || []); setProc(m)
  }
  useEffect(() => { loadRounds() }, [])
  useEffect(() => { loadRound(rid) }, [rid])

  const lecturers = useMemo(() => activeProfiles.filter((p) => !p.is_external), [activeProfiles])
  const pool = useMemo(() => (round?.pool?.length ? round.pool.filter((id) => byId[id]) : lecturers.map((p) => p.id)), [round, lecturers, byId])
  const names = useMemo(() => callNames(lecturers), [lecturers])
  const busy = useMemo(() => busyMap(leaves), [leaves])
  const sorted = useMemo(() => [...sessions].sort((a, b) => a.exam_date.localeCompare(b.exam_date) || sessionOrder(a.session) - sessionOrder(b.session) || (a.room || '').localeCompare(b.room || '')), [sessions])
  const byDate = useMemo(() => { const g = {}; sorted.forEach((s) => { (g[s.exam_date] ||= []).push(s) }); return Object.entries(g) }, [sorted])
  const stats = useMemo(() => {
    const st = Object.fromEntries(pool.map((id) => [id, { total: 0, 'sáng': 0, 'chiều': 0, 'tối': 0 }]))
    sessions.forEach((s) => (proc[s.id] || []).forEach((u) => { (st[u] ||= { total: 0, 'sáng': 0, 'chiều': 0, 'tối': 0 }).total++; st[u][s.session]++ }))
    return st
  }, [sessions, proc, pool])
  const need = sessions.reduce((n, s) => n + s.need, 0)
  const filled = sessions.reduce((n, s) => n + Math.min(s.need, (proc[s.id] || []).length), 0)

  // ---- thao tác ----
  const newRound = async () => {
    const title = prompt('Tên đợt thi', `Coi thi học kỳ ${new Date().getMonth() < 6 ? 'II' : 'I'} năm học ${new Date().getFullYear()}-${new Date().getFullYear() + 1}`)
    if (!title) return
    const { data, error } = await supabase.from('exam_rounds').insert({ title, place: 'Khoa CNTT' }).select().single()
    if (error) return notify(error.message, 'err')
    await loadRounds(); setSp({ dot: data.id })
  }
  const updRound = async (f) => {
    setRounds((rs) => rs.map((r) => (r.id === rid ? { ...r, ...f } : r)))
    const { error } = await supabase.from('exam_rounds').update(f).eq('id', rid)
    if (error) notify(error.message, 'err')
  }
  const delRound = async () => {
    if (!confirm(`Xoá đợt "${round.title}" cùng toàn bộ buổi thi? (Các việc "Coi thi" đã gửi vẫn giữ.)`)) return
    await supabase.from('exam_rounds').delete().eq('id', rid)
    setSp({}); loadRounds()
  }
  const addSessions = async (list) => {
    const { error } = await supabase.from('exam_sessions').insert(list.map((x) => ({ ...x, round_id: rid })))
    if (error) return notify(error.message, 'err')
    loadRound(rid)
  }
  const updSession = async (id, f) => {
    setSessions((ss) => ss.map((s) => (s.id === id ? { ...s, ...f } : s)))
    const { error } = await supabase.from('exam_sessions').update(f).eq('id', id)
    if (error) notify(error.message, 'err')
  }
  const delSession = async (id) => {
    await supabase.from('exam_sessions').delete().eq('id', id)
    setSessions((ss) => ss.filter((s) => s.id !== id))
  }
  const setPeople = async (sid, ids) => {
    const old = proc[sid] || []
    setProc((m) => ({ ...m, [sid]: ids }))
    const add = ids.filter((u) => !old.includes(u)), rm = old.filter((u) => !ids.includes(u))
    if (rm.length) await supabase.from('exam_proctors').delete().eq('session_id', sid).in('user_id', rm)
    if (add.length) { const { error } = await supabase.from('exam_proctors').insert(add.map((u) => ({ session_id: sid, user_id: u }))); if (error) notify(error.message, 'err') }
  }
  const runAuto = async (reset) => {
    if (reset && !confirm('Phân lại toàn bộ từ đầu? Các phân công hiện tại sẽ bị thay.')) return
    setBusyMsg('Đang phân…')
    const base = reset ? {} : proc
    const res = autoAssign(sessions, base, pool, busy)
    for (const s of sessions) {
      const a = res[s.id] || [], o = proc[s.id] || []
      if (a.join() !== o.join()) await setPeople(s.id, a)
    }
    const left = sessions.reduce((n, s) => n + Math.max(0, s.need - (res[s.id] || []).length), 0)
    setBusyMsg('')
    notify(left ? `Đã phân. Còn ${left} lượt chưa đủ người (do trùng buổi / người bận).` : 'Đã phân đủ tất cả các buổi.')
  }
  const publish = async () => {
    const ready = sorted.filter((s) => (proc[s.id] || []).length)
    if (!ready.length) return notify('Chưa có buổi nào có người coi thi.', 'err')
    if (!confirm(`Gửi lịch coi thi ${ready.length} buổi tới các cán bộ? Mỗi người nhận việc "Coi thi" và được nhắc theo ngày, theo tuần.`)) return
    const roles = userRoles(me)
    const role = roles.includes('academic') ? 'academic' : roles.includes('dean') ? 'dean' : roles[0]
    const hm = (t) => String(t || '').slice(0, 5)
    let n = 0
    for (const s of ready) {
      setBusyMsg(`Đang gửi ${++n}/${ready.length}…`)
      const t = hm(round[{ 'sáng': 't_sang', 'chiều': 't_chieu', 'tối': 't_toi' }[s.session]])
      const start = new Date(`${s.exam_date}T${t}:00`)
      const due = new Date(start.getTime() + (s.session === 'tối' ? 3 : 4) * 3600000)
      const where = s.room || round.place
      const ppl = proc[s.id]
      const title = `Coi thi: ${s.subject || 'Buổi ' + s.session}${where ? ' – ' + where : ''} – buổi ${s.session} ${fmtD(s.exam_date)} ${t}`
      const desc = `${round.title}. Coi thi buổi ${s.session} ${weekday(s.exam_date)} ${fmtD(s.exam_date)}, có mặt lúc ${t}${where ? ' tại ' + where : ''}.`
        + (ppl.length > 1 ? ` Cùng coi: ${ppl.map((u) => displayName(byId[u])).join(', ')}.` : '') + (round.note ? ` Ghi chú: ${round.note}` : '')
      const args = { p_title: title, p_description: desc, p_deadline: due.toISOString(), p_requires_evidence: false, p_assigned_as: role, p_assignees: ppl }
      if (s.task_id) {
        const { error } = await supabase.rpc('update_task', { p_id: s.task_id, ...args })
        if (error) { notify(error.message, 'err'); continue }
      } else {
        const { data, error } = await supabase.rpc('create_task', args)
        if (error) { notify(error.message, 'err'); continue }
        await supabase.from('exam_sessions').update({ task_id: data }).eq('id', s.id)
      }
    }
    await updRound({ published_at: new Date().toISOString() })
    setBusyMsg(''); loadRound(rid); reload?.()
    notify(`Đã gửi lịch coi thi ${ready.length} buổi.`)
  }
  const exportDispatch = async () => {
    const X = await import('docx')
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType } = X
    const F = 'Times New Roman'
    const R = (text, o = {}) => new TextRun({ text, font: F, size: (o.pt || 13) * 2, bold: o.b, italics: o.i })
    const P = (runs, o = {}) => new Paragraph({ children: Array.isArray(runs) ? runs : [runs], alignment: o.c ? AlignmentType.CENTER : undefined, spacing: { after: o.after ?? 60 } })
    const cell = (t, w, o = {}) => new TableCell({ width: { size: w, type: WidthType.DXA }, children: [P(R(t, o), { c: o.c, after: 0 })] })
    const rows = [new TableRow({ tableHeader: true, children: [cell('Ngày', 1500, { b: true, c: true }), cell('Buổi', 1000, { b: true, c: true }), cell('Số lượt CBCT', 1300, { b: true, c: true }), cell('Họ, tên cán bộ coi thi', 5600, { b: true, c: true })] })]
    for (const [d, list] of byDate) {
      for (const ses of SESSIONS) {
        const ss = list.filter((s) => s.session === ses)
        if (!ss.length) continue
        const ppl = [...new Set(ss.flatMap((s) => proc[s.id] || []))]
        rows.push(new TableRow({ children: [cell(fmtD(d), 1500, { c: true }), cell(ses[0].toUpperCase() + ses.slice(1), 1000, { c: true }), cell(String(ss.reduce((n, s) => n + s.need, 0)), 1300, { c: true }), cell(ppl.map((u) => names[u] || displayName(byId[u])).join(', '), 5600)] }))
      }
    }
    const t = (x) => String(x || '').slice(0, 5).replace(':', 'g')
    const doc = new Document({ sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1701, right: 1134 } } }, children: [
      P(R('TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', { b: true, pt: 12 }), { c: true, after: 0 }),
      P(R('KHOA CÔNG NGHỆ THÔNG TIN', { b: true, pt: 12 }), { c: true, after: 240 }),
      P(R('DANH SÁCH CÁN BỘ COI THI', { b: true, pt: 14 }), { c: true, after: 0 }),
      P(R(round.title, { b: true, pt: 13 }), { c: true, after: 200 }),
      new Table({ width: { size: 9400, type: WidthType.DXA }, rows }),
      P(R(''), { after: 120 }),
      P([R('Ghi chú: ', { b: true, i: true }), R(`Buổi sáng có mặt lúc ${t(round.t_sang)}; buổi chiều lúc ${t(round.t_chieu)}.${round.place ? ' Địa điểm tập trung: ' + round.place + '.' : ''}${round.note ? ' ' + round.note : ''}`, { i: true })]),
    ] }] })
    const blob = await Packer.toBlob(doc)
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Danh-sach-coi-thi_${round.title.replace(/[^\p{L}\p{N}]+/gu, '-')}.docx`; a.click()
  }
  const exportStats = () => exportXlsx(`Thong-ke-coi-thi_${round.title.replace(/[^\p{L}\p{N}]+/gu, '-')}`, [
    { name: 'Lịch coi thi', rows: [['Ngày', 'Thứ', 'Buổi', 'Môn / phòng', 'Số lượt', 'Cán bộ coi thi'], ...sorted.map((s) => [fmtD(s.exam_date), weekday(s.exam_date), s.session, [s.subject, s.room].filter(Boolean).join(' – '), s.need, (proc[s.id] || []).map((u) => displayName(byId[u])).join(', ')])] },
    { name: 'Số buổi mỗi người', rows: [['Cán bộ', 'Bộ môn', 'Tổng', 'Sáng', 'Chiều', 'Tối'], ...pool.map((u) => [displayName(byId[u]), byId[u]?.department || '', stats[u]?.total || 0, stats[u]?.['sáng'] || 0, stats[u]?.['chiều'] || 0, stats[u]?.['tối'] || 0]).sort((a, b) => b[2] - a[2])] },
  ])

  const mine = (s) => (proc[s.id] || []).includes(me.id)
  const shown = onlyMine ? byDate.map(([d, l]) => [d, l.filter(mine)]).filter(([, l]) => l.length) : byDate

  return (
    <div className="ea">
      <div className="page-head">
        <h2 className="page-title">Phân lịch coi thi</h2>
        <span className="spacer" />
        {rounds.length > 0 && (
          <select className="input input-sm" style={{ maxWidth: 320 }} value={rid || ''} onChange={(e) => setSp({ dot: e.target.value })}>
            {rounds.map((r) => <option key={r.id} value={r.id}>{r.title}{r.published_at ? ' · đã gửi' : ''}</option>)}
          </select>
        )}
        {canEdit && <button className="btn btn-primary btn-sm" onClick={newRound}>＋ Đợt thi mới</button>}
      </div>

      {!round ? <Empty>{canEdit ? 'Chưa có đợt thi nào — bấm "＋ Đợt thi mới" để bắt đầu phân lịch.' : 'Chưa có lịch coi thi nào.'}</Empty> : (
        <>
          {canEdit ? (
            <div className="ea-info panel">
              <label className="ea-f ea-title"><span>Tên đợt</span><input className="input input-sm" value={round.title} onChange={(e) => setRounds((rs) => rs.map((r) => (r.id === rid ? { ...r, title: e.target.value } : r)))} onBlur={(e) => updRound({ title: e.target.value })} /></label>
              <label className="ea-f"><span>Địa điểm tập trung</span><input className="input input-sm" defaultValue={round.place} key={'p' + rid} onBlur={(e) => updRound({ place: e.target.value })} /></label>
              <label className="ea-f ea-t"><span>Sáng</span><input className="input input-sm" type="time" defaultValue={String(round.t_sang).slice(0, 5)} key={'s' + rid} onBlur={(e) => updRound({ t_sang: e.target.value })} /></label>
              <label className="ea-f ea-t"><span>Chiều</span><input className="input input-sm" type="time" defaultValue={String(round.t_chieu).slice(0, 5)} key={'c' + rid} onBlur={(e) => updRound({ t_chieu: e.target.value })} /></label>
              <label className="ea-f ea-note"><span>Ghi chú gửi kèm</span><input className="input input-sm" defaultValue={round.note} key={'n' + rid} placeholder="Ví dụ: Coi thi 2 ca, mang theo thẻ CBCT" onBlur={(e) => updRound({ note: e.target.value })} /></label>
              <button className="link small text-red" onClick={delRound}>Xoá đợt</button>
            </div>
          ) : (
            <div className="muted small" style={{ marginBottom: 8 }}>{round.place && <>Tập trung: <b>{round.place}</b> · </>}Sáng {String(round.t_sang).slice(0, 5)} · Chiều {String(round.t_chieu).slice(0, 5)}{round.note && <> · {round.note}</>}</div>
          )}

          <div className="ea-layout">
            <div className="ea-main">
              {canEdit && <AddSessions onAdd={addSessions} />}
              <div className="row-gap ea-bar">
                <b>{sessions.length} buổi · đã phân {filled}/{need} lượt</b>
                <div className="ea-prog"><i style={{ width: `${need ? (filled / need) * 100 : 0}%` }} /></div>
                <label className="check small"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Chỉ lịch của tôi</label>
                <span className="spacer" />
                {canEdit && sessions.length > 0 && <>
                  <button className="btn btn-sm btn-auto" disabled={!!busyMsg} onClick={() => runAuto(false)} title="Lấp các chỗ còn trống, chia đều số buổi, tránh trùng buổi và người đang bận">✨ Tự phân chỗ trống</button>
                  <button className="btn btn-xs" disabled={!!busyMsg} onClick={() => runAuto(true)}>↻ Phân lại từ đầu</button>
                </>}
              </div>
              {busyMsg && <div className="muted small"><span className="spinner" /> {busyMsg}</div>}
              {shown.length === 0 && <Empty>{onlyMine ? 'Bạn chưa có buổi coi thi nào trong đợt này.' : 'Chưa có buổi thi — thêm buổi ở khung phía trên.'}</Empty>}
              {shown.map(([d, list]) => (
                <div key={d} className={`ea-day ${d < todayISO() ? 'ea-past' : ''}`}>
                  <div className="ea-dayh"><b>{weekday(d)}</b> {fmtD(d)}</div>
                  {list.map((s) => (
                    <SessionCard key={s.id} s={s} people={proc[s.id] || []} canEdit={canEdit} pool={pool} lecturers={lecturers} names={names} byId={byId} me={me}
                      clash={(u) => sessions.some((x) => x.id !== s.id && x.exam_date === s.exam_date && x.session === s.session && (proc[x.id] || []).includes(u))}
                      busy={(u) => busy(u, s.exam_date, s.session)} stats={stats}
                      onUpd={(f) => updSession(s.id, f)} onDel={() => delSession(s.id)} onPeople={(ids) => setPeople(s.id, ids)} />
                  ))}
                </div>
              ))}
            </div>

            <aside className="ea-side">
              {canEdit && (
                <div className="panel ea-actions">
                  <button className="btn btn-primary" disabled={!!busyMsg || !filled} onClick={publish}>{round.published_at ? '↻ Cập nhật & gửi lại lịch' : '✓ Chốt & gửi lịch coi thi'}</button>
                  <div className="small muted">{round.published_at ? `Đã gửi lúc ${new Date(round.published_at).toLocaleString('vi-VN')}. Sửa xong bấm cập nhật để người được phân nhận lịch mới.` : 'Mỗi cán bộ nhận việc "Coi thi" đúng buổi, được nhắc chiều hôm trước và tối Chủ nhật.'}</div>
                  <div className="row-gap">
                    <button className="btn btn-sm" disabled={!sessions.length} onClick={exportDispatch}>⬇ Danh sách coi thi (Word)</button>
                    <button className="btn btn-sm" disabled={!sessions.length} onClick={exportStats}>⬇ Thống kê (Excel)</button>
                  </div>
                </div>
              )}
              <div className="panel ea-stats">
                <div className="ea-sh"><b>Số buổi mỗi người</b>{canEdit && <span className="small muted"> · bỏ tick = không phân đợt này</span>}</div>
                {[...(canEdit ? lecturers.map((p) => p.id) : pool)].sort((a, b) => (stats[b]?.total || 0) - (stats[a]?.total || 0) || normalize(byId[a]?.full_name || '').localeCompare(normalize(byId[b]?.full_name || ''))).map((u) => {
                  const inPool = pool.includes(u)
                  const st = stats[u] || { total: 0 }
                  const max = Math.max(1, ...Object.values(stats).map((x) => x.total))
                  return (
                    <div key={u} className={`ea-srow ${inPool ? '' : 'off'} ${u === me.id ? 'me' : ''}`}>
                      {canEdit && <input type="checkbox" checked={inPool} onChange={() => updRound({ pool: inPool ? pool.filter((x) => x !== u) : [...pool, u] })} />}
                      <span className="ea-sn" title={displayName(byId[u])}>{shortName(byId[u])}</span>
                      <span className="ea-sbar"><i style={{ width: `${(st.total / max) * 100}%` }} /></span>
                      <b className="ea-sc">{st.total}</b>
                      <span className="ea-ss">{st['sáng'] ? `S${st['sáng']}` : ''} {st['chiều'] ? `C${st['chiều']}` : ''}</span>
                    </div>
                  )
                })}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

function SessionCard({ s, people, canEdit, pool, lecturers, names, byId, me, clash, busy, stats, onUpd, onDel, onPeople }) {
  const lack = s.need - people.length
  const opts = lecturers.filter((p) => !people.includes(p.id))
    .map((p) => ({ p, b: busy(p.id), c: clash(p.id), inPool: pool.includes(p.id) }))
    .sort((a, b) => Number(!!(a.b.length || a.c)) - Number(!!(b.b.length || b.c)) || Number(!a.inPool) - Number(!b.inPool) || (stats[a.p.id]?.total || 0) - (stats[b.p.id]?.total || 0))
  return (
    <div className={`ea-card ${lack > 0 ? 'lack' : 'full'} ${people.includes(me.id) ? 'mine' : ''}`}>
      <div className="ea-ch">
        {canEdit ? (
          <>
            <select className="input input-xs ea-ses" value={s.session} onChange={(e) => onUpd({ session: e.target.value })}>{SESSIONS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select>
            <input className="input input-xs ea-room" placeholder="Môn / phòng (tuỳ chọn)" defaultValue={[s.subject, s.room].filter(Boolean).join(' – ')}
              onBlur={(e) => { const [a, ...b] = e.target.value.split(' – '); onUpd({ subject: (a || '').trim(), room: b.join(' – ').trim() }) }} />
            <label className="ea-need" title="Số lượt cán bộ coi thi cần">
              <input className="input input-xs" type="number" min="1" max="60" value={s.need} onChange={(e) => onUpd({ need: Math.max(1, +e.target.value || 1) })} /> lượt
            </label>
            <button className="link small text-red" onClick={() => confirm('Xoá buổi này?') && onDel()}>✕</button>
          </>
        ) : (
          <><b className="ea-sesv">{s.session[0].toUpperCase() + s.session.slice(1)}</b>{(s.subject || s.room) && <span className="muted small">{[s.subject, s.room].filter(Boolean).join(' – ')}</span>}<span className="muted small">{s.need} lượt</span></>
        )}
        <span className={`ea-cnt ${lack > 0 ? 'lack' : lack < 0 ? 'over' : 'ok'}`}>{people.length}/{s.need}</span>
      </div>
      <div className="ea-people">
        {people.map((u) => {
          const b = busy(u), c = clash(u)
          return (
            <span key={u} className={`chip chip-xs ea-chip ${u === me.id ? 'me' : ''} ${b.length || c ? 'warn' : ''}`} title={`${displayName(byId[u])}${b.length ? ' — bận: ' + b.join(', ') : ''}${c ? ' — đã coi buổi khác cùng giờ' : ''}`}>
              {names[u] || displayName(byId[u])}{(b.length > 0 || c) && ' ⚠'}
              {canEdit && <button type="button" onClick={() => onPeople(people.filter((x) => x !== u))}>✕</button>}
            </span>
          )
        })}
        {canEdit && (
          <select className="input input-xs ea-add" value="" onChange={(e) => e.target.value && onPeople([...people, e.target.value])}>
            <option value="">＋ Thêm…</option>
            {opts.map(({ p, b, c, inPool }) => <option key={p.id} value={p.id}>{displayName(p)} · {stats[p.id]?.total || 0} buổi{c ? ' · trùng buổi' : b.length ? ' · bận: ' + b[0] : !inPool ? ' · ngoài danh sách' : ''}</option>)}
          </select>
        )}
      </div>
    </div>
  )
}

function AddSessions({ onAdd }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [ses, setSes] = useState(['sáng', 'chiều'])
  const [need, setNeed] = useState(5)
  const [skipSun, setSkipSun] = useState(true)
  const add = () => {
    if (!from) return
    const end = to && to >= from ? to : from
    const list = []
    for (let d = new Date(from + 'T00:00:00'); d <= new Date(end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
      if (skipSun && d.getDay() === 0) continue
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      ses.forEach((x) => list.push({ exam_date: iso, session: x, need }))
    }
    if (list.length > 120 && !confirm(`Tạo ${list.length} buổi?`)) return
    onAdd(list)
  }
  return (
    <div className="panel ea-add-box">
      <b className="small">＋ Thêm buổi thi</b>
      <label className="ea-f"><span>Từ ngày</span><input className="input input-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="ea-f"><span>Đến ngày <i className="muted">(tuỳ chọn)</i></span><input className="input input-sm" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      <div className="ea-f"><span>Buổi</span><div className="seg-sm">{SESSIONS.map((x) => <button type="button" key={x} className={ses.includes(x) ? 'on' : ''} onClick={() => setSes(ses.includes(x) ? ses.filter((y) => y !== x) : [...ses, x])}>{x[0].toUpperCase() + x.slice(1)}</button>)}</div></div>
      <label className="ea-f ea-t"><span>Số lượt CBCT</span><input className="input input-sm" type="number" min="1" max="60" value={need} onChange={(e) => setNeed(Math.max(1, +e.target.value || 1))} /></label>
      <label className="check small"><input type="checkbox" checked={skipSun} onChange={(e) => setSkipSun(e.target.checked)} /> Bỏ Chủ nhật</label>
      <button className="btn btn-primary btn-sm" disabled={!from || !ses.length} onClick={add}>Thêm</button>
    </div>
  )
}
