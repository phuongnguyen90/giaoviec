import { useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { MINUTE_SCOPES, MINUTE_STATUS } from '../lib/constants'
import { displayName, safeFileName, markMeetingsSeen } from '../lib/utils'
import { minuteDocument, minuteDocx, cleanTitle } from '../lib/minuteDoc'

export default function MinuteView() {
  const { id } = useParams()
  const { me, minutes, byId, reload, notify } = useApp()
  const nav = useNavigate()
  const frame = useRef()
  const m = minutes.find((x) => x.id === id)
  useEffect(() => { if (m) markMeetingsSeen(me.id, [m.id]) }, [m?.id]) // eslint-disable-line
  if (!m) return <div className="empty">Không tìm thấy biên bản.</div>
  const isChair = m.chair_id === me.id || me.is_admin
  const isSec = m.secretary_id === me.id
  const canEdit = isChair || (isSec && m.status !== 'final')
  const people = m.attendees.map((pid) => displayName(byId[pid])).filter(Boolean)
  const html = minuteDocument(m, people)

  const exportWord = async () => {
    try {
      const blob = await minuteDocx(m, people)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `Bien-ban_${safeFileName(cleanTitle(m.title)).replace(/\.[^.]*$/, '')}.docx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    } catch (e) { notify('Không xuất được Word: ' + e.message, 'err') }
  }
  const printDoc = () => { const w = frame.current?.contentWindow; if (w) { w.focus(); w.print() } }
  const fit = () => { const f = frame.current; if (f?.contentDocument) f.style.height = f.contentDocument.documentElement.scrollHeight + 'px' }
  const del = async () => {
    if (!confirm('Xóa biên bản này? Thao tác không thể hoàn tác.')) return
    const { error } = await supabase.from('minutes').delete().eq('id', m.id)
    if (error) return notify(error.message, 'err')
    notify('Đã xóa biên bản'); await reload(); nav('/bien-ban')
  }

  return (
    <div>
      <div className="page-head no-print">
        <button className="btn btn-ghost btn-sm" onClick={() => nav('/bien-ban')}>← Danh sách</button>
        <span className={`badge ${MINUTE_STATUS[m.status]?.cls}`}>{MINUTE_STATUS[m.status]?.label}</span>
        {m.number ? <span className="tag">Số {m.number}</span> : <span className="muted small">Số biên bản được cấp tự động khi chủ trì chốt</span>}
        <span className="spacer" />
        <button className="btn btn-sm" onClick={exportWord}>Xuất Word</button>
        <button className="btn btn-sm" onClick={printDoc}>In / Lưu PDF</button>
        {canEdit && <button className={`btn btn-sm ${isSec && m.status !== 'final' ? 'btn-primary' : ''}`} onClick={() => nav(`/bien-ban/${m.id}/sua`)}>{isSec && !isChair ? 'Soạn biên bản' : 'Sửa / Chốt'}</button>}
        {isChair && <button className="btn btn-sm btn-danger-ghost" onClick={del}>Xóa</button>}
      </div>
      {m.status === 'scheduled' && <div className="alert alert-info">Cuộc họp đã lên lịch — thư ký {m.secretary || '(chưa chỉ định)'} sẽ soạn biên bản.</div>}
      <div className="doc-frame-wrap">
        <iframe ref={frame} className="doc-frame" title="Biên bản" srcDoc={html} onLoad={fit} />
      </div>
    </div>
  )
}
