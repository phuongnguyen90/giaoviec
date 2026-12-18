import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { QUICK_GROUPS } from '../lib/constants'
import ShotPicker from '../components/ShotPicker'
import { attachToTasks } from '../lib/taskfiles'
import { displayName, shortName, normalize, roleBadges, roleName, toLocalInput, userRoles, deptName } from '../lib/utils'

function defaultDeadline(days = 7) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  d.setHours(17, 0, 0, 0)
  return toLocalInput(d)
}

export default function TaskForm({ embedded }) {
  const { id } = useParams()
  const { me, tasks, activeProfiles, reload, notify } = useApp()
  const nav = useNavigate()
  const editing = id ? tasks.find((t) => t.id === id) : null
  const myRoles = userRoles(me)
  const roles = editing && !myRoles.includes(editing.assigned_as) ? [...myRoles, editing.assigned_as] : myRoles

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [deadline, setDeadline] = useState(defaultDeadline())
  const [requiresEvidence, setRequiresEvidence] = useState(false)
  const [requiresApproval, setRequiresApproval] = useState(false)
  const [touched, setTouched] = useState({})
  const [shots, setShots] = useState([])
  const [showAllSel, setShowAllSel] = useState(false)
  const [assignedAs, setAssignedAs] = useState(roles.find((r) => r !== 'admin') || roles[0])
  const [selected, setSelected] = useState([])
  const [leads, setLeads] = useState([])
  const [busy, setBusy] = useState(false)
  const [reportMode, setReportMode] = useState('all')
  const [doc, setDoc] = useState(null)
  const [params] = useSearchParams()

  // Giao việc từ văn bản: điền sẵn tiêu đề, mô tả, hạn
  useEffect(() => {
    const docId = params.get('doc') || editing?.document_id
    if (!docId) return
    supabase.from('documents').select('*').eq('id', docId).maybeSingle().then(({ data }) => {
      if (!data) return
      setDoc(data)
      if (!editing) {
        setTitle(`Triển khai ${data.doc_type ? data.doc_type.toLowerCase() + ' ' : ''}${data.number ? 'số ' + data.number + ': ' : ''}${data.summary}`.slice(0, 200))
        setDescription(`Theo ${data.doc_type || 'văn bản'} ${data.number || ''}${data.issuer ? ' của ' + data.issuer : ''}. Xem văn bản kèm theo.`)
        if (data.due_date) setDeadline(toLocalInput(data.due_date + 'T17:00:00'))
      }
    })
  }, [params, editing?.id]) // eslint-disable-line

  useEffect(() => {
    if (editing) {
      setReportMode(editing.report_mode || 'all')
      setTitle(editing.title)
      setDescription(editing.description || '')
      setDeadline(toLocalInput(editing.deadline))
      setRequiresEvidence(editing.requires_evidence)
      setRequiresApproval(!!editing.requires_approval)
      setTouched({ ev: true, ap: true })
      setAssignedAs(editing.assigned_as)
      setSelected(editing.task_assignees.map((a) => a.user_id))
      setLeads(editing.task_assignees.filter((a) => a.is_lead).map((a) => a.user_id))
    }
  }, [editing?.id]) // eslint-disable-line

  const sel = useMemo(() => new Set(selected), [selected])
  const toggleGroup = (g) => {
    const ids = activeProfiles.filter(g.match).map((p) => p.id)
    const allIn = ids.length && ids.every((i) => sel.has(i))
    setSelected(allIn ? selected.filter((i) => !ids.includes(i)) : [...new Set([...selected, ...ids])])
  }
  const add = (pid) => !sel.has(pid) && setSelected([...selected, pid])
  const remove = (pid) => { setSelected(selected.filter((i) => i !== pid)); setLeads((l) => l.filter((i) => i !== pid)) }
  const toggleLead = (pid) => setLeads((l) => (l.includes(pid) ? l.filter((i) => i !== pid) : [...l, pid]))

  const shiftDeadline = (days) => setDeadline(defaultDeadline(days))

  const submit = async (e) => {
    e.preventDefault()
    if (!selected.length) return notify('Cần chọn ít nhất một người thực hiện', 'err')
    const dl = new Date(deadline)
    if (!editing && dl < new Date()) {
      if (!confirm('Hạn chót đã ở quá khứ. Vẫn giao việc?')) return
    }
    setBusy(true)
    const args = {
      p_title: title, p_description: description, p_deadline: dl.toISOString(),
      p_requires_evidence: requiresEvidence, p_assigned_as: assignedAs, p_assignees: selected,
    }
    const res = editing
      ? await supabase.rpc('update_task', { p_id: editing.id, ...args })
      : await supabase.rpc('create_task', args)
    const error = res.error
    if (!error) {
      const tid = editing ? editing.id : res.data
      await supabase.rpc('task_set_extra', { p_id: tid, p_report_mode: reportMode, p_document: doc?.id || null })
      const lead = leads.filter((i) => selected.includes(i))
      if (lead.length || editing) await supabase.rpc('task_set_leads', { p_task: tid, p_users: lead })
      if (requiresApproval !== !!editing?.requires_approval) await supabase.rpc('task_set_approval', { p_id: tid, p_on: requiresApproval })
      if (shots.length) { try { await attachToTasks([tid], shots) } catch (err) { notify('Đã giao việc nhưng chưa tải được ảnh đính kèm: ' + err.message, 'err') } }
    }
    setBusy(false)
    if (error) return notify(error.message, 'err')
    notify(editing ? 'Đã cập nhật việc' : `Đã giao việc cho ${selected.length} người`)
    await reload()
    nav(editing ? '/bang-viec' : '/bang-viec')
  }

  if (id && (!editing || (editing.created_by !== me.id && !me.is_admin)))
    return <div className="empty">Không tìm thấy việc hoặc bạn không có quyền sửa.</div>

  const byIdLocal = Object.fromEntries(activeProfiles.map((p) => [p.id, p]))
  const suggestLeads = selected.length > 1 && !leads.length ? selected.map((i) => byIdLocal[i]).filter((p) => p && p.id !== me.id && (p.is_head || p.is_dean)).slice(0, 3) : []
  const ordered = [...leads.filter((i) => selected.includes(i)), ...selected.filter((i) => !leads.includes(i))]

  const setEv = (v) => { setRequiresEvidence(v); if (!v) setRequiresApproval(false); setTouched((x) => ({ ...x, ev: true })) }
  const setAp = (v) => { setRequiresApproval(v); if (v) setRequiresEvidence(true); setTouched((x) => ({ ...x, ap: true, ev: x.ev || v })) }
  const reportLabel = { all: 'khi tất cả hoàn thành', each: 'mỗi khi một người hoàn thành', none: 'không gửi' }[reportMode]

  return (
    <form className="form-page" onSubmit={submit}>
      {!embedded && <h2 className="page-title">{editing ? 'Sửa việc' : 'Giao việc mới'}</h2>}

      <section className="key-box">
        <div className="key-box-head"><span className="key-dot" /> Thông tin cần chọn</div>
        <label className="field key-field">Tên công việc
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200}
            placeholder="Ví dụ: Nộp đề cương chi tiết học phần học kỳ II" />
        </label>

        <div className="field key-field">
          <span>Người thực hiện <span className={selected.length ? 'muted' : 'key-need'}>({selected.length ? `${selected.length} người` : 'chưa chọn'})</span></span>
          <div className="quick-groups">
            {QUICK_GROUPS.map((g) => {
              const ids = activeProfiles.filter(g.match).map((p) => p.id)
              const allIn = ids.length > 0 && ids.every((i) => sel.has(i))
              return (
                <button type="button" key={g.key} className={`qg ${allIn ? 'on' : ''}`} disabled={!ids.length} onClick={() => toggleGroup(g)}>
                  {allIn ? '✓ ' : ''}<span className="qg-ic">{g.icon}</span>{g.label} <span className="muted">{ids.length}</span>
                </button>
              )
            })}
          </div>
          <MentionPicker profiles={activeProfiles} selected={sel} onAdd={add} />
          <div className="selected-list sel-compact">
            {selected.length === 0 && <span className="muted small">Chưa chọn ai — gõ tên hoặc bấm nhóm nhanh ở trên.</span>}
            {(showAllSel ? ordered : ordered.slice(0, 14)).map((pid) => {
              const p = byIdLocal[pid]
              const done = editing?.task_assignees.find((a) => a.user_id === pid)?.done_at
              const lead = leads.includes(pid)
              return (
                <span key={pid} className={`chip chip-sel chip-xs ${done ? 'chip-done' : ''} ${lead ? 'chip-lead' : ''}`} title={`${displayName(p)}${p?.department ? ' · BM ' + p.department : ''}${done ? ' — đã hoàn thành' : ''}${lead ? ' — phụ trách chính' : ''}`}>
                  <button type="button" className="star" onClick={() => toggleLead(pid)} aria-label="Phụ trách chính" title={lead ? 'Bỏ phụ trách chính' : 'Chọn làm phụ trách chính (đôn đốc, báo cáo)'}>{lead ? '★' : '☆'}</button>
                  {shortName(p)}
                  <button type="button" onClick={() => remove(pid)} aria-label="Bỏ">✕</button>
                </span>
              )
            })}
            {selected.length > 14 && <button type="button" className="link small" onClick={() => setShowAllSel(!showAllSel)}>{showAllSel ? 'thu gọn' : `+${selected.length - 14} người`}</button>}
            {selected.length > 0 && <button type="button" className="link small muted" onClick={() => setSelected([])}>bỏ chọn tất cả</button>}
          </div>
          {selected.length > 1 && (
            <div className="lead-hint">
              {leads.length ? <>★ Phụ trách chính: <b>{leads.filter((i) => selected.includes(i)).map((i) => shortName(byIdLocal[i])).join(', ')}</b> — đôn đốc các thành viên, báo cáo kết quả; người còn lại thực hiện.</>
                : <>Giao phân cấp? Bấm <b>☆</b> trên tên để chọn người phụ trách chính (đôn đốc, báo cáo kết quả).</>}
              {suggestLeads.map((p) => <button type="button" key={p.id} className="link small" style={{ marginLeft: 8 }} onClick={() => toggleLead(p.id)}>☆ {shortName(p)} ({p.is_dean ? 'Lãnh đạo khoa' : 'Trưởng BM'})</button>)}
            </div>
          )}
        </div>

        <div className="key-row">
          <label className="field key-field">Hạn chót
            <input className="input" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} required />
            <span className="quick-dl">
              {[1, 3, 7, 14, 30].map((d) => <button type="button" key={d} className="link small" onClick={() => shiftDeadline(d)}>+{d} ngày</button>)}
            </span>
          </label>
          <ToggleCard on={requiresEvidence} attn={!touched.ev} onChange={setEv} icon="📎" title="Bắt buộc minh chứng"
            desc="Tick nếu người thực hiện phải nộp tệp kết quả"
            state={requiresEvidence ? 'Có — tải tệp lên mới tính xong' : 'Không — tự bấm Xong là được'} />
          <ToggleCard on={requiresApproval} attn={!touched.ap} onChange={setAp} icon="🔍" title="Cần duyệt kết quả" tone="gold"
            desc="Tick nếu bạn cần xem kết quả trước khi tính là hoàn thành"
            state={requiresApproval ? 'Có — bạn duyệt Đạt / làm lại' : 'Không — nộp là hoàn thành'} />
        </div>
      </section>

      <div className="tf-pair">
      <label className="field"><span>Mô tả / yêu cầu <span className="muted small" style={{ fontWeight: 400 }}>(tuỳ chọn)</span></span>
        <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Nội dung, biểu mẫu, nơi nộp…" />
      </label>

      <div className="field"><span>Tệp / ảnh đính kèm <span className="muted small" style={{ fontWeight: 400 }}>(tuỳ chọn)</span></span>
        <ShotPicker files={shots} busy={busy} onAdd={(l) => setShots((x) => [...x, ...l])} onRemove={(i) => setShots((x) => x.filter((_, j) => j !== i))} />
        {editing?.task_files?.length > 0 && <span className="muted small" style={{ fontWeight: 400 }}>Việc đang có {editing.task_files.length} tệp đính kèm — ảnh mới sẽ được thêm vào.</span>}
      </div>
      </div>

      <details className="auto-box">
        <summary>
          <span className="muted">Đã điền sẵn:</span> Giao với tư cách <b>{roleName(assignedAs)}</b> · Email báo cáo <b>{reportLabel}</b>
          {doc && <> · Văn bản <b>{doc.doc_type} {doc.number}</b></>}
          <span className="link small" style={{ marginLeft: 8 }}>thay đổi</span>
        </summary>
        <div className="grid-3" style={{ marginTop: 10 }}>
          <label className="field">Giao với tư cách
            <select className="input" value={assignedAs} onChange={(e) => setAssignedAs(e.target.value)}>
              {roles.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
            </select>
          </label>
          <label className="field">Email báo cáo cho tôi (kèm .zip minh chứng)
            <select className="input" value={reportMode} onChange={(e) => setReportMode(e.target.value)}>
              <option value="all">Khi tất cả đã hoàn thành</option>
              <option value="each">Mỗi khi một người hoàn thành</option>
              <option value="none">Không gửi email</option>
            </select>
          </label>
          <div className="field">Văn bản kèm theo
            {doc ? <div className="row-gap"><span className="tag tag-role">{doc.doc_type} {doc.number}</span><span className="small">{doc.summary.slice(0, 80)}</span>
              <button type="button" className="link danger" onClick={() => setDoc(null)}>bỏ</button></div>
              : <span className="muted small" style={{ fontWeight: 400 }}>Không có — có thể giao việc trực tiếp từ một văn bản ở tab Văn bản</span>}
          </div>
        </div>
      </details>

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => nav(-1)}>Hủy</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Giao việc'}</button>
      </div>
    </form>
  )
}

function MentionPicker({ profiles, selected, onAdd }) {
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [open, setOpen] = useState(false)
  const ref = useRef()
  const nq = normalize(q.replace(/^@/, ''))
  const results = profiles
    .filter((p) => !selected.has(p.id))
    .filter((p) => !nq || normalize(`${p.full_name} ${p.email} ${p.department || ''} ${deptName(p.department)}`).includes(nq))
    .slice(0, 8)

  const choose = (p) => { onAdd(p.id); setQ(''); setHi(0); ref.current?.focus() }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (results[hi]) choose(results[hi]) }
    else if (e.key === 'Escape') setOpen(false)
  }
  return (
    <div className="mention">
      <input ref={ref} className="input" placeholder="@ Gõ tên giảng viên để gắn thẻ…" value={q}
        onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true) }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
      {open && results.length > 0 && (
        <ul className="mention-list">
          {results.map((p, i) => (
            <li key={p.id} className={i === hi ? 'hi' : ''} onMouseDown={(e) => { e.preventDefault(); choose(p) }} onMouseEnter={() => setHi(i)}>
              <span>{displayName(p)}</span>
              <span className="muted small">{p.department ? deptName(p.department) : ''}{roleBadges(p).length ? ' · ' + roleBadges(p).join(', ') : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Ô chọn quan trọng: nổi bật, nhấp nháy nhẹ cho đến khi người giao chọn
function ToggleCard({ on, onChange, icon, title, desc, state, attn, tone }) {
  return (
    <button type="button" title={desc} className={`toggle-card ${on ? 'on' : ''} ${attn ? 'attn' : ''} ${tone === 'gold' ? 'tc-gold' : ''}`} onClick={() => onChange(!on)} aria-pressed={on}>
      <span className="tc-box">{on ? '✓' : ''}</span>
      <span className="tc-body"><span className="tc-title">{icon} {title}</span>{state && <span className={`tc-state ${on ? 'yes' : ''}`}>{state}</span>}</span>
    </button>
  )
}
