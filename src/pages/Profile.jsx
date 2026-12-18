import { useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { deptName, roleBadges } from '../lib/utils'

export default function Profile() {
  const { me, reload, notify } = useApp()
  const [name, setName] = useState(me.full_name)
  const [title, setTitle] = useState(me.title)
  const [pw, setPw] = useState('')

  const save = async (e) => {
    e.preventDefault()
    const { error } = await supabase.from('profiles').update({ full_name: name.trim(), title: title.trim() }).eq('id', me.id)
    if (error) return notify(error.message, 'err')
    notify('Đã cập nhật hồ sơ'); reload()
  }
  const changePw = async (e) => {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) return notify(error.message, 'err')
    setPw(''); notify('Đã đổi mật khẩu')
  }

  return (
    <div className="form-page">
      <h2 className="page-title">Hồ sơ cá nhân</h2>
      <form onSubmit={save} className="panel">
        <div className="grid-2">
          <label className="field" style={{ maxWidth: 120 }}>Học vị<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field">Họ và tên<input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></label>
        </div>
        <p><span className="muted">Email:</span> {me.email}</p>
        <p><span className="muted">Bộ môn:</span> {deptName(me.department)}</p>
        <p><span className="muted">Chức danh:</span> Giảng viên{roleBadges(me).length ? ', ' + roleBadges(me).join(', ') : ''}
          {me.in_youth_union && ' · Thành viên Liên chi đoàn'}{me.in_trade_union && ' · Công đoàn viên'}</p>
        <p className="muted small">Bộ môn và chức danh do Quản trị viên cập nhật.</p>
        <button className="btn btn-primary">Lưu</button>
      </form>
      <form onSubmit={changePw} className="panel">
        <label className="field">Mật khẩu mới<input className="input" type="password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" /></label>
        <button className="btn">Đổi mật khẩu</button>
      </form>
    </div>
  )
}
