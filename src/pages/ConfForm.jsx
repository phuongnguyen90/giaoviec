import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { displayName, toLocalInput } from '../lib/utils'
import { CONF_LEVELS, CONF_STATUS, isConfStaff, orgLevels, uploadConfFile, slugify } from '../lib/conf'

const iso = (v) => (v ? new Date(v).toISOString() : '')

export default function ConfForm() {
  const { id } = useParams()
  const { me, activeProfiles, notify } = useApp()
  const nav = useNavigate()
  const levels = orgLevels(me)
  const [f, setF] = useState(null)
  const [tpl, setTpl] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) {
      setF({ title: '', short_name: '', level: levels[0] || 'khoa', chair_id: me.id, secretary_id: '', status: 'draft', call_text: '', topics: '',
        venue: '', held_at: '', submission_deadline: '', review_deadline: '', notify_date: '', final_deadline: '', reviewers_per_paper: 2, blind: true })
      return
    }
    supabase.from('conferences').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (!data) return setF(false)
      setF({ ...data, secretary_id: data.secretary_id || '', held_at: toLocalInput(data.held_at), submission_deadline: toLocalInput(data.submission_deadline),
        review_deadline: toLocalInput(data.review_deadline), notify_date: toLocalInput(data.notify_date), final_deadline: toLocalInput(data.final_deadline) })
    })
  }, [id]) // eslint-disable-line

  if (f === null) return <div className="empty"><span className="spinner" /></div>
  if (f === false || (id && !isConfStaff(f, me))) return <div className="empty">Không tìm thấy hội thảo hoặc bạn không phụ trách hội thảo này.</div>
  const isChairSide = !id || f.chair_id === me.id || f.created_by === me.id || me.is_admin
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const chairs = activeProfiles.filter((p) => p.is_dean || p.is_admin || (p.is_head && (f.level === 'khoa' || p.department === f.level)))

  const save = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return notify('Chưa nhập tên hội thảo', 'err')
    if (f.status === 'open' && !f.submission_deadline) return notify('Cần đặt hạn nộp bài trước khi mở nhận bài', 'err')
    setBusy(true)
    const p = { ...f, id: id || '', held_at: iso(f.held_at), submission_deadline: iso(f.submission_deadline), review_deadline: iso(f.review_deadline),
      notify_date: iso(f.notify_date), final_deadline: iso(f.final_deadline) }
    const { data: cid, error } = await supabase.rpc('conf_save', { p })
    if (error) { setBusy(false); return notify(error.message, 'err') }
    if (f.slug_edit !== undefined && slugify(f.slug_edit) !== (f.slug || '')) {
      const r = await supabase.rpc('conf_set_slug', { p_conf: cid, p_slug: slugify(f.slug_edit) })
      if (r.error) notify(r.error.message, 'err')
    }
    try {
      for (const [file, kind] of [[tpl, 'template'], [form, 'review_form']]) {
        if (!file) continue
        const up = await uploadConfFile(cid, file, { template: true })
        const r = await supabase.rpc('conf_set_file', { p_conf: cid, p_kind: kind, p_path: up.path, p_name: up.name })
        if (r.error) throw r.error
      }
    } catch (err) { notify('Đã lưu hội thảo nhưng chưa tải được tệp mẫu: ' + err.message, 'err') }
    setBusy(false)
    notify(id ? 'Đã cập nhật hội thảo' : 'Đã tạo hội thảo')
    nav(`/hoi-thao/${cid}`)
  }

  return (
    <form className="form-page stack-form" onSubmit={save}>
      <div className="page-head"><h2>{id ? 'Sửa thông tin hội thảo' : 'Tổ chức hội thảo mới'}</h2></div>

      <h4 className="section-title">Thông tin chung</h4>
      <label className="field">Tên hội thảo<input className="input" value={f.title} onChange={set('title')} placeholder="VD: Hội thảo khoa học Công nghệ thông tin và ứng dụng 2027" /></label>
      <div className="grid-3">
        <label className="field">Tên viết tắt<input className="input no-cap" value={f.short_name} onChange={set('short_name')} placeholder="VD: CNTT-PDU 2027" /></label>
        <label className="field">Cấp tổ chức
          <select className="input" value={f.level} onChange={set('level')} disabled={!isChairSide}>
            {(isChairSide ? levels : [f.level]).map((k) => <option key={k} value={k}>{CONF_LEVELS[k]}</option>)}
          </select></label>
        <label className="field">Trạng thái
          <select className="input" value={f.status} onChange={set('status')}>
            {Object.entries(CONF_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select></label>
      </div>
      <label className="field">Đường dẫn công bố ngắn
        <div className="slug-input"><span>{location.host}/ht/</span>
          <input className="input no-cap" value={f.slug_edit ?? f.slug ?? ''} onChange={(e) => setF({ ...f, slug_edit: e.target.value })}
            placeholder={slugify(f.short_name) || 'tự tạo từ tên viết tắt'} /></div>
        <span className="muted small" style={{ fontWeight: 400 }}>Để trống: hệ thống tự tạo từ tên viết tắt (hoặc vài từ đầu tên hội thảo). Chỉ chữ không dấu, số, dấu gạch.</span>
      </label>
      <div className="grid-2">
        <label className="field">Chủ trì (Lãnh đạo khoa / Trưởng bộ môn)
          <select className="input" value={f.chair_id} onChange={set('chair_id')} disabled={!isChairSide}>
            {chairs.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
          </select></label>
        <label className="field">Thư ký nhận bài
          <select className="input" value={f.secretary_id} onChange={set('secretary_id')} disabled={!isChairSide}>
            <option value="">— Chọn thư ký —</option>
            {activeProfiles.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
          </select></label>
      </div>

      <h4 className="section-title">Thời gian, địa điểm dự kiến</h4>
      <div className="grid-2">
        <label className="field">Thời gian tổ chức<input className="input" type="datetime-local" value={f.held_at} onChange={set('held_at')} /></label>
        <label className="field">Địa điểm<input className="input" value={f.venue} onChange={set('venue')} placeholder="VD: Hội trường A, Trường ĐH Phạm Văn Đồng" /></label>
      </div>
      <div className="grid-4">
        <label className="field">Hạn nộp bài<input className="input" type="datetime-local" value={f.submission_deadline} onChange={set('submission_deadline')} /></label>
        <label className="field">Hạn phản biện<input className="input" type="datetime-local" value={f.review_deadline} onChange={set('review_deadline')} /></label>
        <label className="field">Thông báo kết quả<input className="input" type="datetime-local" value={f.notify_date} onChange={set('notify_date')} /></label>
        <label className="field">Hạn nộp bản hoàn chỉnh<input className="input" type="datetime-local" value={f.final_deadline} onChange={set('final_deadline')} /></label>
      </div>

      <h4 className="section-title">Thông báo viết bài</h4>
      <label className="field">Nội dung thông báo (mục đích, đối tượng, yêu cầu bài viết, kinh phí…)
        <textarea className="input" rows={8} value={f.call_text} onChange={set('call_text')} /></label>
      <label className="field">Chủ đề / lĩnh vực nhận bài (mỗi dòng một chủ đề)
        <textarea className="input" rows={4} value={f.topics} onChange={set('topics')} placeholder={'Trí tuệ nhân tạo và ứng dụng\nHệ thống thông tin\nCông nghệ giáo dục, dạy học Tin học'} /></label>

      <h4 className="section-title">Phản biện</h4>
      <div className="grid-2">
        <label className="field">Số phản biện mỗi bài
          <select className="input" value={f.reviewers_per_paper} onChange={set('reviewers_per_paper')}>{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="check" style={{ alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={f.blind} onChange={set('blind')} /> Phản biện kín (người phản biện không thấy tên tác giả)</label>
      </div>
      <div className="grid-2">
        <label className="field">Mẫu trình bày bài viết {f.template_name && <span className="muted small">— hiện có: {f.template_name}</span>}
          <input className="input" type="file" accept=".doc,.docx,.dotx,.tex,.zip,.pdf" onChange={(e) => setTpl(e.target.files[0] || null)} /></label>
        <label className="field">Mẫu phiếu phản biện {f.review_form_name && <span className="muted small">— hiện có: {f.review_form_name}</span>}
          <input className="input" type="file" accept=".doc,.docx,.pdf" onChange={(e) => setForm(e.target.files[0] || null)} /></label>
      </div>

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => nav(-1)}>Huỷ</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : id ? 'Lưu thay đổi' : 'Tạo hội thảo'}</button>
      </div>
      <p className="muted small">Trạng thái "Nháp" chỉ Ban tổ chức thấy. Chuyển sang "Đang nhận bài" để công bố thông báo viết bài và mở cổng nộp bài cho tác giả trong và ngoài khoa.</p>
    </form>
  )
}
