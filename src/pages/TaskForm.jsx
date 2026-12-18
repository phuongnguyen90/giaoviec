import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { QUICK_GROUPS } from '../lib/constants'
import { displayName, normalize, roleBadges, roleName, toLocalInput, userRoles, deptName } from '../lib/utils'

function defaultDeadline(days = 7) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  d.setHours(17, 0, 0, 0)
  return toLocalInput(d)
}

export default function TaskForm() {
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
  const [assignedAs, setAssignedAs] = useState(roles.find((r) => r !== 'admin') || roles[0])
  const [selected, setSelected] = useState([])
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
      setAssignedAs(editing.assigned_as)
      setSelected(editing.task_assignees.map((a) => a.user_id))
    }
  }, [editing?.id]) // eslint-disable-line

  const sel = useMemo(() => new Set(selected), [selected])
  const toggleGroup = (g) => {
    const ids = activeProfiles.filter(g.match).map((p) => p.id)
    const allIn = ids.length && ids.every((i) => sel.has(i))
    setSelected(allIn ? selected.filter((i) => !ids.includes(i)) : [...new Set([...selected, ...ids])])
  }
  const add = (pid) => !sel.has(pid) && setSelected([...selected, pid])
  const remove = (pid) => setSelected(selected.filter((i) => i !== pid))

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

  return (
    <form className="form-page" onSubmit={submit}>
      <h2 className="page-title">{editing ? 'Sửa việc' : 'Giao việc mới'}</h2>

      <label className="field">Tên công việc
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200}
          placeholder="Ví dụ: Nộp đề cương chi tiết học phần học kỳ II" />
      </label>
      <label className="field">Mô tả / yêu cầu
        <textarea className="input" rows={4} value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Nội dung, biểu mẫu, nơi nộp…" />
      </label>

      <div className="grid-3">
        <label className="field">Hạn chót
          <input className="input" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} required />
          <span className="quick-dl">
            {[1, 3, 7, 14, 30].map((d) => <button type="button" key={d} className="link small" onClick={() => shiftDeadline(d)}>+{d} ngày</button>)}
          </span>
        </label>
        <label className="field">Giao với tư cách
          <select className="input" value={assignedAs} onChange={(e) => setAssignedAs(e.target.value)}>
            {roles.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
          </select>
        </label>
        <label className="field check-field">
          <span>Minh chứng</span>
          <label className="check"><input type="checkbox" checked={requiresEvidence} onChange={(e) => setRequiresEvidence(e.target.checked)} />
            Bắt buộc tải minh chứng</label>
          <span className="muted small">{requiresEvidence ? 'Tải tệp lên sẽ tự động đánh dấu xong' : 'Người thực hiện tự đánh dấu xong'}</span>
        </label>
      </div>
      <div className="grid-2">
        <label className="field">Email báo cáo cho tôi khi hoàn thành (kèm .zip minh chứng)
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

      <div className="field">
        <span>Người thực hiện <span className="muted">({selected.length} người)</span></span>
        <div className="quick-groups">
          {QUICK_GROUPS.map((g) => {
            const ids = activeProfiles.filter(g.match).map((p) => p.id)
            const allIn = ids.length > 0 && ids.every((i) => sel.has(i))
            return (
              <button type="button" key={g.key} className={`qg ${allIn ? 'on' : ''}`} disabled={!ids.length} onClick={() => toggleGroup(g)}>
                {allIn ? '✓ ' : '@'}{g.label} <span className="muted">{ids.length}</span>
              </button>
            )
          })}
        </div>
        <MentionPicker profiles={activeProfiles} selected={sel} onAdd={add} />
        <div className="selected-list">
          {selected.length === 0 && <span className="muted">Chưa chọn ai. Gõ tên để gắn thẻ từng người hoặc bấm nhóm nhanh ở trên.</span>}
          {selected.map((pid) => {
            const p = byIdLocal[pid]
            const done = editing?.task_assignees.find((a) => a.user_id === pid)?.done_at
            return (
              <span key={pid} className={`chip chip-sel ${done ? 'chip-done' : ''}`} title={done ? 'Đã hoàn thành' : ''}>
                {displayName(p)}{p?.department ? ` · ${p.department}` : ''}
                <button type="button" onClick={() => remove(pid)} aria-label="Bỏ">✕</button>
              </span>
            )
          })}
          {selected.length > 0 && <button type="button" className="link small" onClick={() => setSelected([])}>Bỏ chọn tất cả</button>}
        </div>
      </div>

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
