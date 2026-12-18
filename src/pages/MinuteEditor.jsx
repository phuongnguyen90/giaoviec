import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { MEETING_TYPES, MINUTE_SCOPES, QUICK_GROUPS } from '../lib/constants'
import { displayName, toLocalInput } from '../lib/utils'

export default function MinuteEditor() {
  const { id } = useParams()
  const { me, minutes, activeProfiles, reload, notify } = useApp()
  const nav = useNavigate()
  const src = id ? minutes.find((m) => m.id === id) : null
  const start = new Date(); start.setMinutes(0, 0, 0)

  const [f, setF] = useState(() => ({
    scope: src?.scope || 'khoa', meeting_type: src?.meeting_type || 'Họp định kỳ', title: src?.title || '',
    meeting_at: toLocalInput(src?.meeting_at || start), ended_at: src?.ended_at ? toLocalInput(src.ended_at) : '',
    location: src?.location || '', chair: src?.chair || '', secretary: src?.secretary || displayName(me),
    guests: src?.guests || '', absent: src?.absent || '', agenda: src?.agenda || '', content: src?.content || '', conclusions: src?.conclusions || '',
  }))
  const [att, setAtt] = useState(src?.attendees || [])
  const [busy, setBusy] = useState(false)
  if (id && (!src || (src.created_by !== me.id && !me.is_admin))) return <div className="empty">Không tìm thấy biên bản hoặc bạn không có quyền sửa.</div>

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const sel = new Set(att)
  const toggle = (pid) => setAtt(sel.has(pid) ? att.filter((x) => x !== pid) : [...att, pid])
  const addGroup = (g) => {
    const ids = activeProfiles.filter(g.match).map((p) => p.id)
    const all = ids.every((x) => sel.has(x))
    setAtt(all ? att.filter((x) => !ids.includes(x)) : [...new Set([...att, ...ids])])
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    const row = { ...f, meeting_at: new Date(f.meeting_at).toISOString(), ended_at: f.ended_at ? new Date(f.ended_at).toISOString() : null, attendees: att }
    const res = src
      ? await supabase.from('minutes').update(row).eq('id', src.id).select('id').single()
      : await supabase.from('minutes').insert({ ...row, created_by: me.id }).select('id').single()
    setBusy(false)
    if (res.error) return notify(res.error.message, 'err')
    notify('Đã lưu biên bản')
    await reload()
    nav(`/bien-ban/${res.data.id}`)
  }

  const names = activeProfiles.map((p) => displayName(p))
  return (
    <form className="form-page" onSubmit={save}>
      <div className="page-head"><h2 className="page-title">{src ? 'Sửa biên bản' : 'Tạo biên bản họp'}</h2></div>
      <div className="panel">
        <div className="grid-3">
          <label className="field">Cấp họp
            <select className="input" value={f.scope} onChange={set('scope')}>{Object.entries(MINUTE_SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="field">Loại cuộc họp
            <input className="input" list="mtypes" value={f.meeting_type} onChange={set('meeting_type')} />
            <datalist id="mtypes">{MEETING_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label className="field">Địa điểm<input className="input" value={f.location} onChange={set('location')} placeholder="Phòng họp Khoa" /></label>
        </div>
        <label className="field">Tiêu đề / Về việc<input className="input" value={f.title} onChange={set('title')} required placeholder="VD: Họp Khoa tháng 12/2026 — triển khai kế hoạch học kỳ II" /></label>
        <div className="grid-4">
          <label className="field">Bắt đầu<input className="input" type="datetime-local" value={f.meeting_at} onChange={set('meeting_at')} required /></label>
          <label className="field">Kết thúc<input className="input" type="datetime-local" value={f.ended_at} onChange={set('ended_at')} /></label>
          <label className="field">Chủ trì<input className="input" list="people" value={f.chair} onChange={set('chair')} /></label>
          <label className="field">Thư ký<input className="input" list="people" value={f.secretary} onChange={set('secretary')} /></label>
        </div>
        <datalist id="people">{names.map((n) => <option key={n} value={n} />)}</datalist>
      </div>

      <div className="panel">
        <div className="field" style={{ marginBottom: 8 }}>Thành phần tham dự <span className="muted">({att.length} người)</span></div>
        <div className="quick-groups" style={{ marginBottom: 10 }}>
          {QUICK_GROUPS.slice(0, 6).map((g) => {
            const ids = activeProfiles.filter(g.match).map((p) => p.id)
            const on = ids.length && ids.every((x) => sel.has(x))
            return <button type="button" key={g.key} className={`qg ${on ? 'on' : ''}`} onClick={() => addGroup(g)}>{on ? '✓ ' : '+ '}{g.label}</button>
          })}
        </div>
        <div className="chips">
          {activeProfiles.map((p) => (
            <button type="button" key={p.id} className={`chip ${sel.has(p.id) ? 'chip-sel' : ''}`} onClick={() => toggle(p.id)}>
              {sel.has(p.id) ? '✓ ' : ''}{displayName(p)}
            </button>
          ))}
        </div>
        <div className="grid-2" style={{ marginTop: 12 }}>
          <label className="field">Khách mời<input className="input" value={f.guests} onChange={set('guests')} /></label>
          <label className="field">Vắng (lý do)<input className="input" value={f.absent} onChange={set('absent')} /></label>
        </div>
      </div>

      <div className="panel">
        <label className="field">Nội dung chương trình<textarea className="input" rows={3} value={f.agenda} onChange={set('agenda')} placeholder={'1. ...\n2. ...'} /></label>
        <label className="field">Diễn biến cuộc họp<textarea className="input" rows={10} value={f.content} onChange={set('content')} /></label>
        <label className="field">Kết luận / Phân công<textarea className="input" rows={5} value={f.conclusions} onChange={set('conclusions')} /></label>
      </div>

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => nav(-1)}>Hủy</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu biên bản'}</button>
      </div>
    </form>
  )
}
