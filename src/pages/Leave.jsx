import { useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Empty, Modal } from '../components/ui'
import Icon from '../components/Icons'
import { DEPARTMENTS, LEAVE_STATUS, MAKEUP_STATUS } from '../lib/constants'
import { canReviewLeave, deptName, displayName, fmtDateTime, fmtDay, isAcademic, normalize } from '../lib/utils'
import { exportLeaves } from '../lib/exporters'

const B = ({ map, k }) => <span className={`badge ${map[k]?.cls || ''}`}>{map[k]?.label || k}</span>

export default function Leave() {
  const { me, leaves, byId, reload, notify } = useApp()
  const academic = isAcademic(me)
  const reviewer = me.is_dean || me.is_admin || me.is_head
  const [tab, setTab] = useState('mine')
  const [edit, setEdit] = useState(null)       // đơn đang sửa / null / {} (mới)
  const [review, setReview] = useState(null)
  const [acad, setAcad] = useState(null)
  const [q, setQ] = useState('')
  const [month, setMonth] = useState('')
  const [dept, setDept] = useState('')
  const [mk, setMk] = useState('')

  const mine = leaves.filter((l) => l.user_id === me.id)
  const toReview = leaves.filter((l) => l.status === 'pending' && canReviewLeave(me, l, byId))
  const tracking = leaves.filter((l) => l.user_id !== me.id || academic)
  const newForAcademic = academic ? leaves.filter((l) => l.status === 'approved' && !l.academic_seen_at) : []

  const base = tab === 'mine' ? mine : tab === 'review' ? toReview : tracking
  const months = useMemo(() => [...new Set(leaves.map((l) => l.leave_date.slice(0, 7)))].sort().reverse(), [leaves])
  const list = base.filter((l) => {
    if (month && l.leave_date.slice(0, 7) !== month) return false
    if (dept && l.department !== dept) return false
    if (mk === 'pending' && l.status !== 'pending') return false
    if (mk && mk !== 'pending' && !(l.status === 'approved' && l.makeup_status === mk)) return false
    if (q && !normalize(`${l.course} ${l.class_name} ${byId[l.user_id]?.full_name} ${l.reason}`).includes(normalize(q))) return false
    return true
  })

  const approved = tracking.filter((l) => l.status === 'approved')
  const cnt = (k) => approved.filter((l) => l.makeup_status === k).length

  const act = async (fn, args, ok) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) return notify(error.message, 'err')
    notify(ok); reload()
  }

  return (
    <div>
      <div className="page-head">
        <h2 className="page-title">Nghỉ dạy – Dạy bù</h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => exportLeaves(list, byId)}><Icon name="download" size={15} /> Xuất Excel ({list.length})</button>
        <button className="btn btn-primary btn-sm" onClick={() => setEdit({})}>+ Đăng ký nghỉ dạy</button>
      </div>

      {(toReview.length > 0 || newForAcademic.length > 0) && (
        <div className="alerts">
          {toReview.length > 0 && <button className="alert alert-err pulse" style={{ border: 0 }} onClick={() => setTab('review')}>📝 <b>{toReview.length}</b> đơn nghỉ dạy đang chờ bạn duyệt</button>}
          {newForAcademic.length > 0 && <button className="alert alert-warn" style={{ cursor: 'pointer' }} onClick={() => { setTab('track'); setMk('') }}>🔔 <b>{newForAcademic.length}</b> đơn đã duyệt mới, Giáo vụ chưa xác nhận nắm thông tin</button>}
        </div>
      )}

      <div className="tabs">
        <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>Đơn của tôi <span className="count">{mine.length}</span></button>
        {reviewer && <button className={tab === 'review' ? 'on' : ''} onClick={() => setTab('review')}>Chờ tôi duyệt <span className={`count ${toReview.length ? 'count-red' : ''}`}>{toReview.length}</span></button>}
        {(academic || reviewer) && <button className={tab === 'track' ? 'on' : ''} onClick={() => setTab('track')}>Theo dõi dạy bù {academic ? '(Giáo vụ)' : ''}</button>}
      </div>

      {tab === 'track' && (
        <div className="stats-row">
          <div className="stat"><div className="stat-val">{approved.length}</div><div className="stat-lbl">Buổi nghỉ đã duyệt</div></div>
          <button className={`stat ${cnt('unscheduled') ? 'stat-red' : ''}`} style={{ textAlign: 'left' }} onClick={() => setMk(mk === 'unscheduled' ? '' : 'unscheduled')}><div className="stat-val">{cnt('unscheduled')}</div><div className="stat-lbl">Chưa xếp lịch bù</div></button>
          <button className="stat stat-blue" style={{ textAlign: 'left' }} onClick={() => setMk(mk === 'scheduled' ? '' : 'scheduled')}><div className="stat-val">{cnt('scheduled')}</div><div className="stat-lbl">Đã có lịch, chờ dạy bù</div></button>
          <button className="stat stat-green" style={{ textAlign: 'left' }} onClick={() => setMk(mk === 'done' ? '' : 'done')}><div className="stat-val">{cnt('done')}</div><div className="stat-lbl">Đã dạy bù</div></button>
          <div className="stat"><div className="stat-val">{tracking.filter((l) => l.status === 'pending').length}</div><div className="stat-lbl">Đơn chờ duyệt</div></div>
        </div>
      )}

      <div className="toolbar">
        <input className="input search" placeholder="Tìm học phần, lớp, giảng viên…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Mọi tháng</option>
          {months.map((m) => <option key={m} value={m}>Tháng {m.slice(5)}/{m.slice(0, 4)}</option>)}
        </select>
        {tab !== 'mine' && (
          <select className="input" value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="">Mọi bộ môn</option>
            {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        <select className="input" value={mk} onChange={(e) => setMk(e.target.value)}>
          <option value="">Mọi trạng thái</option>
          <option value="pending">Chờ duyệt</option>
          {Object.entries(MAKEUP_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      {list.length === 0 ? <Empty>{tab === 'review' ? 'Không có đơn nào chờ duyệt.' : 'Chưa có đơn nghỉ dạy.'}</Empty> : (
        <div className="table-wrap">
          <table className="table stack">
            <thead>
              <tr>
                {tab !== 'mine' && <th>Giảng viên</th>}
                <th>Học phần · Lớp</th><th>Buổi nghỉ</th><th>Lý do</th><th>Đơn</th><th>Lịch dạy bù</th><th>Dạy bù</th><th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((l) => {
                const isNew = academic && l.status === 'approved' && !l.academic_seen_at
                return (
                  <tr key={l.id} className={isNew ? 'row-new' : ''}>
                    {tab !== 'mine' && <td className="strong">{displayName(byId[l.user_id])}<div className="muted small">{deptName(l.department)}</div></td>}
                    <td><b>{l.course}</b><div className="muted small">Lớp {l.class_name}</div></td>
                    <td data-l="Nghỉ" className="nowrap">{fmtDay(l.leave_date)}<div className="muted small">{fmtPeriods(l.periods)}{l.room && ` · ${l.room}`}</div></td>
                    <td data-l="Lý do" className="small">{l.reason || '—'}</td>
                    <td>
                      <B map={LEAVE_STATUS} k={l.status} />
                      {l.reviewed_by && <div className="muted small">{displayName(byId[l.reviewed_by])}</div>}
                      {l.review_note && <div className="small note">“{l.review_note}”</div>}
                    </td>
                    <td data-l="Dạy bù" className="nowrap">
                      {l.makeup_date ? <>{fmtDay(l.makeup_date)}<div className="muted small">{fmtPeriods(l.makeup_periods)}{l.makeup_room && ` · ${l.makeup_room}`}</div></> : <span className="muted">Chưa có</span>}
                    </td>
                    <td>
                      {l.status === 'approved' ? <B map={MAKEUP_STATUS} k={l.makeup_status} /> : <span className="muted">—</span>}
                      {isNew && <div><span className="tag tag-role blink">Mới</span></div>}
                      {l.academic_note && <div className="small note">“{l.academic_note}”</div>}
                    </td>
                    <td className="nowrap">
                      <div className="row-gap" style={{ justifyContent: 'flex-end' }}>
                        {l.user_id === me.id && (l.status === 'pending' || (l.status === 'approved' && ['unscheduled', 'scheduled'].includes(l.makeup_status))) && (
                          <button className="btn btn-xs" onClick={() => setEdit(l)}>{l.status === 'pending' ? 'Sửa' : 'Cập nhật lịch bù'}</button>
                        )}
                        {l.user_id === me.id && ['pending', 'approved'].includes(l.status) && l.makeup_status !== 'done' && (
                          <button className="btn btn-xs btn-danger-ghost" onClick={() => confirm('Hủy đơn nghỉ dạy này?') && act('leave_cancel', { p_id: l.id }, 'Đã hủy đơn')}>Hủy</button>
                        )}
                        {l.status === 'pending' && canReviewLeave(me, l, byId) && (
                          <button className="btn btn-xs btn-primary" onClick={() => setReview(l)}>Duyệt</button>
                        )}
                        {academic && l.status === 'approved' && (
                          <button className={`btn btn-xs ${isNew ? 'btn-gold' : ''}`} onClick={() => setAcad(l)}>{isNew ? 'Xác nhận' : 'Giáo vụ'}</button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {edit && <LeaveForm leave={edit} onClose={() => setEdit(null)} />}
      {review && <ReviewModal leave={review} onClose={() => setReview(null)} act={act} />}
      {acad && <AcademicModal leave={acad} onClose={() => setAcad(null)} act={act} />}
    </div>
  )
}

function LeaveForm({ leave, onClose }) {
  const { reload, notify } = useApp()
  const isNew = !leave.id
  const onlyMakeup = leave.status === 'approved'
  const [f, setF] = useState({
    course: leave.course || '', class_name: leave.class_name || '', leave_date: leave.leave_date || '', periods: leave.periods || 'Sáng 1-4',
    room: leave.room || '', reason: leave.reason || '', makeup_date: leave.makeup_date || '', makeup_periods: leave.makeup_periods || 'Sáng 1-4',
    makeup_room: leave.makeup_room || '',
  })
  const [hasMakeup, setHasMakeup] = useState(Boolean(leave.makeup_date))
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    const args = {
      p_course: f.course, p_class: f.class_name, p_date: f.leave_date, p_periods: f.periods, p_room: f.room, p_reason: f.reason,
      p_makeup_date: hasMakeup && f.makeup_date ? f.makeup_date : null, p_makeup_periods: hasMakeup ? f.makeup_periods : '', p_makeup_room: hasMakeup ? f.makeup_room : '',
    }
    const { error } = isNew ? await supabase.rpc('leave_submit', args) : await supabase.rpc('leave_update', { p_id: leave.id, ...args })
    setBusy(false)
    if (error) return notify(error.message, 'err')
    notify(isNew ? 'Đã gửi đơn — Trưởng bộ môn sẽ duyệt' : 'Đã cập nhật')
    reload(); onClose()
  }

  return (
    <Modal title={isNew ? 'Đăng ký nghỉ dạy' : onlyMakeup ? 'Cập nhật lịch dạy bù' : 'Sửa đơn nghỉ dạy'} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset disabled={onlyMakeup} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grid-2">
            <label className="field">Học phần<input className="input" value={f.course} onChange={set('course')} required /></label>
            <label className="field" style={{ maxWidth: 170 }}>Lớp<input className="input no-cap" value={f.class_name} onChange={set('class_name')} required /></label>
          </div>
          <div className="grid-3">
            <label className="field">Ngày nghỉ<input className="input" type="date" value={f.leave_date} onChange={set('leave_date')} required /></label>
            <label className="field">Buổi / tiết<input className="input no-cap" value={f.periods} onChange={set('periods')} placeholder="VD: Sáng 1-4" />
              <PeriodChips value={f.periods} onPick={(v) => setF((x) => ({ ...x, periods: v }))} /></label>
            <label className="field">Phòng<input className="input no-cap" value={f.room} onChange={set('room')} /></label>
          </div>
          <label className="field">Lý do<textarea className="input" rows={2} value={f.reason} onChange={set('reason')} /></label>
        </fieldset>
        <label className="check" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={hasMakeup} onChange={(e) => setHasMakeup(e.target.checked)} /> Đã có dự kiến lịch dạy bù
        </label>
        {hasMakeup && (
          <div className="grid-3">
            <label className="field">Ngày dạy bù<input className="input" type="date" value={f.makeup_date} onChange={set('makeup_date')} required /></label>
            <label className="field">Tiết<input className="input no-cap" value={f.makeup_periods} onChange={set('makeup_periods')} placeholder="VD: Sáng 1-4" />
              <PeriodChips value={f.makeup_periods} onPick={(v) => setF((x) => ({ ...x, makeup_periods: v }))} /></label>
            <label className="field">Phòng<input className="input no-cap" value={f.makeup_room} onChange={set('makeup_room')} /></label>
          </div>
        )}
        <p className="muted small">{isNew ? 'Đơn được gửi đến Trưởng bộ môn (đơn của Trưởng bộ môn gửi Lãnh đạo khoa). Sau khi duyệt, Giáo vụ khoa nhận thông tin để theo dõi dạy bù.' : ''}</p>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Đóng</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang gửi…' : isNew ? 'Gửi đơn' : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  )
}

function LeaveSummary({ l }) {
  const { byId } = useApp()
  return (
    <div className="desc" style={{ marginTop: 0, marginBottom: 12 }}>
      <b>{displayName(byId[l.user_id])}</b> — {deptName(l.department)}{'\n'}
      Nghỉ: {l.course}, lớp {l.class_name}, {fmtDay(l.leave_date)}{l.periods && `, ${fmtPeriods(l.periods).toLowerCase()}`}{l.room && `, phòng ${l.room}`}{'\n'}
      Lý do: {l.reason || '—'}{'\n'}
      Dạy bù dự kiến: {l.makeup_date ? `${fmtDay(l.makeup_date)}${l.makeup_periods ? `, ${fmtPeriods(l.makeup_periods).toLowerCase()}` : ''}${l.makeup_room ? `, phòng ${l.makeup_room}` : ''}` : 'chưa có'}{'\n'}
      Đăng ký lúc {fmtDateTime(l.created_at)}
    </div>
  )
}

function ReviewModal({ leave, onClose, act }) {
  const [note, setNote] = useState('')
  const go = async (ok) => { await act('leave_review', { p_id: leave.id, p_approve: ok, p_note: note }, ok ? 'Đã duyệt đơn' : 'Đã từ chối đơn'); onClose() }
  return (
    <Modal title="Duyệt đơn nghỉ dạy" onClose={onClose}>
      <LeaveSummary l={leave} />
      <label className="field">Ý kiến (tùy chọn)<textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="form-actions">
        <button className="btn btn-danger-ghost" onClick={() => go(false)}>Không duyệt</button>
        <button className="btn btn-primary" onClick={() => go(true)}>Duyệt</button>
      </div>
    </Modal>
  )
}

function AcademicModal({ leave, onClose, act }) {
  const [st, setSt] = useState(leave.makeup_status)
  const [note, setNote] = useState(leave.academic_note || '')
  const save = async () => { await act('leave_academic', { p_id: leave.id, p_makeup_status: st, p_note: note }, 'Đã cập nhật theo dõi dạy bù'); onClose() }
  return (
    <Modal title="Giáo vụ — theo dõi dạy bù" onClose={onClose}>
      <LeaveSummary l={leave} />
      <label className="field">Tình trạng dạy bù
        <select className="input" value={st} onChange={(e) => setSt(e.target.value)}>
          {Object.entries(MAKEUP_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
      <label className="field">Ghi chú Giáo vụ (phân bù giờ, phòng, xác nhận…)<textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="form-actions">
        <button className="btn btn-ghost" onClick={onClose}>Đóng</button>
        <button className="btn btn-primary" onClick={save}>{leave.academic_seen_at ? 'Lưu' : 'Đã nắm thông tin & lưu'}</button>
      </div>
    </Modal>
  )
}

// Chọn nhanh: mỗi buổi đánh số tiết lại từ 1 — sáng, chiều 4 tiết (1-4); tối 3 tiết (1-3)
function PeriodChips({ value, onPick }) {
  return (
    <span className="period-chips">
      {['Sáng 1-4', 'Chiều 1-4', 'Tối 1-3'].map((v) => (
        <button key={v} type="button" className={`qg ${value === v ? 'on' : ''}`} onClick={() => onPick(v)}>{v}</button>
      ))}
    </span>
  )
}

// "Sáng 1-4" → "Sáng, tiết 1-4"; "1-3" → "Tiết 1-3"
export function fmtPeriods(p) {
  if (!p) return ''
  const m = String(p).match(/^(Sáng|Chiều|Tối)\s*,?\s*(?:tiết\s*)?(.*)$/i)
  return m ? `${m[1]}${m[2] ? `, tiết ${m[2]}` : ''}` : `Tiết ${p}`
}
