import { useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { MINUTE_SCOPES, MINUTE_STATUS } from '../lib/constants'
import { displayName, safeFileName } from '../lib/utils'

const UNIT = {
  khoa: 'KHOA CÔNG NGHỆ THÔNG TIN', PPT: 'BỘ MÔN PHƯƠNG PHÁP TIN', HTTT: 'BỘ MÔN HỆ THỐNG THÔNG TIN', KHMT: 'BỘ MÔN KHOA HỌC MÁY TÍNH',
  union: 'CÔNG ĐOÀN KHOA CÔNG NGHỆ THÔNG TIN', youth: 'LIÊN CHI ĐOÀN KHOA CÔNG NGHỆ THÔNG TIN', other: 'KHOA CÔNG NGHỆ THÔNG TIN',
}
const hm = (v) => new Date(v).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
const dmy = (v) => { const d = new Date(v); return `ngày ${String(d.getDate()).padStart(2, '0')} tháng ${String(d.getMonth() + 1).padStart(2, '0')} năm ${d.getFullYear()}` }

export default function MinuteView() {
  const { id } = useParams()
  const { me, minutes, byId, reload, notify } = useApp()
  const nav = useNavigate()
  const paper = useRef()
  const m = minutes.find((x) => x.id === id)
  if (!m) return <div className="empty">Không tìm thấy biên bản.</div>
  const isChair = m.chair_id === me.id || me.is_admin
  const isSec = m.secretary_id === me.id
  const canEdit = isChair || (isSec && m.status !== 'final')
  const people = m.attendees.map((pid) => displayName(byId[pid])).filter(Boolean)

  const exportWord = () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8">
<style>@page{size:A4;margin:2cm 2cm 2cm 3cm}body{font-family:"Times New Roman";font-size:13pt;line-height:1.4}
td{vertical-align:top;font-size:12.5pt}p{margin:3pt 0}h5{font-size:13pt;margin:9pt 0 3pt}</style></head><body>${paper.current.innerHTML
      .replace(/class="doc-head"/, 'style="display:none"')}</body></html>`
      .replace('<div style="display:none">', '')
    const head = `<table width="100%"><tr><td align="center" width="42%"><b>${UNIT[m.scope]}</b></td><td align="center"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br><b><u>Độc lập - Tự do - Hạnh phúc</u></b></td></tr></table>`
    const doc = html.replace('<body>', '<body>' + head)
    const blob = new Blob(['\ufeff', doc], { type: 'application/msword' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `Bien-ban_${safeFileName(m.title).replace(/\.[^.]*$/, '')}.doc`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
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
        <span className="spacer" />
        <button className="btn btn-sm" onClick={exportWord}>Xuất Word</button>
        <button className="btn btn-sm" onClick={() => window.print()}>In / Lưu PDF</button>
        {canEdit && <button className={`btn btn-sm ${isSec && m.status !== 'final' ? 'btn-primary' : ''}`} onClick={() => nav(`/bien-ban/${m.id}/sua`)}>{isSec && !isChair ? 'Soạn biên bản' : 'Sửa / Chốt'}</button>}
        {isChair && <button className="btn btn-sm btn-danger-ghost" onClick={del}>Xóa</button>}
      </div>
      <div className="doc-paper" ref={paper}>
        <div className="doc-head">
          <div><b>{UNIT[m.scope]}</b></div>
          <div><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><b><u>Độc lập - Tự do - Hạnh phúc</u></b></div>
        </div>
        {m.status === 'scheduled' && <div className="alert alert-info no-print" style={{ fontFamily: 'inherit', fontSize: 13 }}>Cuộc họp đã lên lịch — thư ký {m.secretary || '(chưa chỉ định)'} sẽ soạn biên bản.</div>}
        <div className="doc-title">Biên bản {m.meeting_type ? m.meeting_type.toLowerCase() : 'họp'}</div>
        <div className="doc-subtitle">V/v: {m.title}</div>
        <p>Thời gian: {hm(m.meeting_at)}, {dmy(m.meeting_at)}.</p>
        {m.location && <p>Địa điểm: {m.location}.</p>}
        <p>Chủ trì: {m.chair || '…'}. Thư ký: {m.secretary || '…'}.</p>
        <h5>I. THÀNH PHẦN THAM DỰ</h5>
        <p>Có mặt: {people.length} người — {people.join(', ') || '…'}.</p>
        {m.guests && <p>Khách mời: {m.guests}.</p>}
        {m.absent && <p>Vắng: {m.absent}.</p>}
        {m.agenda && <><h5>II. NỘI DUNG CHƯƠNG TRÌNH</h5><p>{m.agenda}</p></>}
        <h5>{m.agenda ? 'III' : 'II'}. DIỄN BIẾN CUỘC HỌP</h5>
        <p>{m.content || '…'}</p>
        {m.conclusions && <><h5>{m.agenda ? 'IV' : 'III'}. KẾT LUẬN</h5><p>{m.conclusions}</p></>}
        <p style={{ marginTop: 12 }}>Cuộc họp kết thúc lúc {m.ended_at ? hm(m.ended_at) : '…'} cùng ngày. Biên bản được thông qua trước các thành viên dự họp.</p>
        <div className="doc-sign">
          <div><b>THƯ KÝ</b>{m.secretary}</div>
          <div><b>CHỦ TRÌ</b>{m.chair}</div>
        </div>
      </div>
    </div>
  )
}
