import { useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'

// Bắt buộc đổi mật khẩu ở lần đăng nhập đầu
export default function ForcePassword() {
  const { me, reload, signOut } = useApp()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setMsg('Mật khẩu mới tối thiểu 8 ký tự')
    if (/^\d+$/.test(pw)) return setMsg('Mật khẩu mới không được chỉ gồm chữ số (tránh dùng lại số điện thoại)')
    if (pw !== pw2) return setMsg('Hai lần nhập không khớp')
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) { setBusy(false); return setMsg(error.message) }
    const r = await supabase.rpc('clear_must_change_password')
    setBusy(false)
    if (r.error) return setMsg(r.error.message)
    reload()
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h2>Đổi mật khẩu lần đầu</h2>
        <p>Xin chào <b>{me.full_name}</b>. Mật khẩu hiện tại là mật khẩu tạm thời, vui lòng đặt mật khẩu mới để tiếp tục.</p>
        <label className="field">Mật khẩu mới
          <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" />
        </label>
        <label className="field">Nhập lại mật khẩu mới
          <input className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required autoComplete="new-password" />
        </label>
        {msg && <div className="alert alert-err">{msg}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu mật khẩu mới'}</button>
        <div className="auth-foot"><button type="button" className="link" onClick={signOut}>Đăng xuất</button></div>
      </form>
    </div>
  )
}
