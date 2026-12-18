import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { MEETING_TYPES, MINUTE_SCOPES, QUICK_GROUPS } from '../lib/constants'
import { canChair, displayName, toLocalInput } from '../lib/utils'

// Chủ trì: tạo/sửa thông tin cuộc họp, chỉ định thư ký, chốt biên bản.
// Thư ký: soạn nội dung biên bản.
export default function MinuteEditor() {
  const { id } = useParams()
  const { me, minutes, activeProfiles, byId, reload, notify } = useApp()
  const nav = useNavigate()
  const src = id ? minutes.find((m) => m.id === id) : null
  const isChair = src ? (src.chair_id === me.id || me.is_admin) : canChair(me)
  const isSecretary = src && src.secretary_id === me.id
  const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(14, 0, 0, 0)

  const [f, setF] = useState(() => ({
    scope: src?.scope || (me.is_head && me.department) || (me.is_union_chair && !me.is_dean ? 'union' : 'khoa'),
    meeting_type: src?.meeting_type || 'Họp định kỳ', title: src?.title || '',
    meeting_at: toLocalInput(src?.meeting_at || start), ended_at: src?.ended_at ? toLocalInput(src.ended_at) : '',
    location: src?.location || 'Phòng họp Khoa', secretary_id: src?.secretary_id || '',
    guests: src?.guests || '', absent: src?.absent || '', agenda: src?.agenda || '', content: src?.content || '', conclusions: src?.conclusions || '',
  }))
  const [att, setAtt] = useState(src?.attendees || [])
  const [busy, setBusy] = useState(false)
  if (!src && !isChair) return <div className="empty">Chỉ Lãnh đạo khoa, Trưởng bộ môn, Chủ tịch Công đoàn, Bí thư Liên chi đoàn được tạo cuộc họp.</div>
  if (id && (!src || !(isChair || isSecretary))) return <div className="empty">Không tìm thấy cuộc họp hoặc bạn không có quyền sửa.</div>
  if (src?.status === 'final' && !isChair) return <div className="empty">Biên bản đã được chủ trì chốt.</div>

  const writing = Boolean(src)        // đã có cuộc họp -> soạn biên bản
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const sel = new Set(att)
  const toggle = (pid) => isChair && setAtt(sel.has(pid) ? att.filter((x) => x !== pid) : [...att, pid])
  const addGroup = (g) => {
    const ids = activeProfiles.filter(g.match).map((p) => p.id)
    const all = ids.every((x) => sel.has(x))
    setAtt(all ? att.filter((x) => !ids.includes(x)) : [...new Set([...att, ...ids])])
  }

  const save = async (status) => {
    if (!f.title.trim()) return notify('Cần nhập tiêu đề cuộc họp', 'err')
    setBusy(true)
    const row = {
      ...f, secretary_id: f.secretary_id || null,
      meeting_at: new Date(f.meeting_at).toISOString(), ended_at: f.ended_at ? new Date(f.ended_at).toISOString() : null, attendees: att,
      chair: displayName(byId[src?.chair_id || me.id]), secretary: f.secretary_id ? displayName(byId[f.secretary_id]) : '',
      status: status || src?.status || 'scheduled',
    }
    const res = src
      ? await supabase.from('minutes').update(row).eq('id', src.id).select('id').single()
      : await supabase.from('minutes').insert({ ...row, chair_id: me.id, created_by: me.id }).select('id').single()
    setBusy(false)
    if (res.error) return notify(res.error.message, 'err')
    notify(status === 'final' ? 'Đã chốt biên bản' : src ? 'Đã lưu' : 'Đã tạo cuộc họp — thư ký sẽ thấy để soạn biên bản')
    await reload()
    nav(`/bien-ban/${res.data.id}`)
  }

  return (
    <form className="form-page" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="page-head">
        <h2 className="page-title">{!src ? 'Tạo cuộc họp' : isChair ? 'Cuộc họp & biên bản' : 'Soạn biên bản (thư ký)'}</h2>
      </div>
      <fieldset disabled={!isChair} className="panel" style={{ margin: '0 0 16px' }}>
        <div className="grid-3">
          <label className="field">Cấp họp
            <select className="input" value={f.scope} onChange={set('scope')}>{Object.entries(MINUTE_SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="field">Loại cuộc họp
            <input className="input" list="mtypes" value={f.meeting_type} onChange={set('meeting_type')} />
            <datalist id="mtypes">{MEETING_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label className="field">Địa điểm<input className="input" value={f.location} onChange={set('location')} /></label>
        </div>
        <label className="field">Tiêu đề / Về việc<input className="input" value={f.title} onChange={set('title')} required placeholder="VD: Họp Khoa tháng 12/2026 — triển khai kế hoạch học kỳ II" /></label>
        <div className="grid-3">
          <label className="field">Thời gian<input className="input" type="datetime-local" value={f.meeting_at} onChange={set('meeting_at')} required /></label>
          <label className="field">Chủ trì<input className="input" value={displayName(byId[src?.chair_id || me.id])} disabled /></label>
          <label className="field">Thư ký (người soạn biên bản)
            <select className="input" value={f.secretary_id} onChange={set('secretary_id')}>
              <option value="">— Chọn thư ký —</option>
              {activeProfiles.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
            </select>
          </label>
        </div>
        <label className="field">Nội dung chương trình<textarea className="input" rows={3} value={f.agenda} onChange={set('agenda')} placeholder={'1. ...\n2. ...'} /></label>
        <div className="field" style={{ marginBottom: 8 }}>Thành phần mời họp <span className="muted">({att.length} người)</span></div>
        <div className="quick-groups" style={{ marginBottom: 10 }}>
          {QUICK_GROUPS.slice(0, 6).map((g) => {
            const ids = activeProfiles.filter(g.match).map((p) => p.id)
            const on = ids.length && ids.every((x) => sel.has(x))
            return <button type="button" key={g.key} className={`qg ${on ? 'on' : ''}`} onClick={() => addGroup(g)}>{on ? '✓ ' : ''}<span className="qg-ic">{g.icon}</span>{g.label}</button>
          })}
        </div>
        <div className="chips">
          {activeProfiles.map((p) => (
            <button type="button" key={p.id} className={`chip ${sel.has(p.id) ? 'chip-sel' : ''}`} onClick={() => toggle(p.id)}>{sel.has(p.id) ? '✓ ' : ''}{displayName(p)}</button>
          ))}
        </div>
      </fieldset>

      {writing && (
        <div className="panel">
          <div className="grid-3">
            <label className="field">Kết thúc lúc<input className="input" type="datetime-local" value={f.ended_at} onChange={set('ended_at')} /></label>
            <label className="field">Khách mời<input className="input" value={f.guests} onChange={set('guests')} /></label>
            <label className="field">Vắng (lý do)<input className="input" value={f.absent} onChange={set('absent')} /></label>
          </div>
          <label className="field">Diễn biến cuộc họp<textarea className="input" rows={12} value={f.content} onChange={set('content')} /></label>
          <label className="field">Kết luận / Phân công<textarea className="input" rows={6} value={f.conclusions} onChange={set('conclusions')} /></label>
        </div>
      )}

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => nav(-1)}>Hủy</button>
        {!src && <button className="btn btn-primary" disabled={busy}>Tạo cuộc họp</button>}
        {src && <button type="button" className="btn" disabled={busy} onClick={() => save(src.status === 'scheduled' && (f.content || f.conclusions) ? 'draft' : undefined)}>Lưu</button>}
        {src && isChair && <button type="button" className="btn btn-primary" disabled={busy || !f.content} onClick={() => confirm('Chốt biên bản? Sau khi chốt, thư ký không sửa được nữa.') && save('final')}>Chốt biên bản</button>}
      </div>
    </form>
  )
}
