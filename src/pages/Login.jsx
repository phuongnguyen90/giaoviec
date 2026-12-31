import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const qs = new URLSearchParams(window.location.search)
  const [mode, setMode] = useState(qs.has('tac-gia') ? 'author' : 'login')
  const [f, setF] = useState({ email: '', password: '', password2: '', phone: '', full_name: '', title: 'ThS.', affiliation: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const email = f.email.trim().toLowerCase()
    let res
    if (mode === 'login') {
      res = await supabase.auth.signInWithPassword({ email, password: f.password })
    } else if (mode === 'activate') {
      if (f.password !== f.password2) { setBusy(false); return setMsg({ t: 'err', m: 'Hai lần nhập mật khẩu không khớp' }) }
      const act = await supabase.rpc('activate_account', { p_email: email, p_phone: f.phone, p_password: f.password })
      res = act.error ? act : await supabase.auth.signInWithPassword({ email, password: f.password })
    } else if (mode === 'signup') {
      if (!f.full_name.trim()) { setBusy(false); return setMsg({ t: 'err', m: 'Vui lòng nhập họ tên' }) }
      res = await supabase.auth.signUp({
        email, password: f.password,
        options: { data: { full_name: f.full_name.trim(), title: f.title.trim() } },
      })
      if (!res.error && !res.data.session) {
        setMsg({ t: 'ok', m: 'Đã đăng ký. Vui lòng kiểm tra email để xác nhận, sau đó đăng nhập.' })
      }
    } else if (mode === 'author') {
      if (!f.full_name.trim() || !f.affiliation.trim()) { setBusy(false); return setMsg({ t: 'err', m: 'Vui lòng nhập họ tên và đơn vị công tác' }) }
      if (f.password.length < 8) { setBusy(false); return setMsg({ t: 'err', m: 'Mật khẩu tối thiểu 8 ký tự' }) }
      if (f.password !== f.password2) { setBusy(false); return setMsg({ t: 'err', m: 'Hai lần nhập mật khẩu không khớp' }) }
      res = await supabase.auth.signUp({
        email, password: f.password,
        options: { data: { full_name: f.full_name.trim(), title: f.title.trim(), affiliation: f.affiliation.trim(), external: true } },
      })
      if (!res.error && !res.data.session) setMsg({ t: 'ok', m: 'Đã đăng ký. Vui lòng kiểm tra email để xác nhận, sau đó đăng nhập.' })
    } else {
      res = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/ho-so' })
      if (!res.error) setMsg({ t: 'ok', m: 'Đã gửi email đặt lại mật khẩu (nếu email tồn tại).' })
    }
    if (res.error) setMsg({ t: 'err', m: translate(res.error.message) })
    setBusy(false)
  }

  return (
    <div className="auth-page">
      <aside className="auth-art" aria-hidden="true">
        <div className="auth-art-in">
          <img src="/favicon.svg" alt="" width="44" height="44" />
          <h2>Quản lý công việc nội bộ<br />Khoa Công nghệ thông tin</h2>
          <p>Trường Đại học Phạm Văn Đồng</p>
          {document.documentElement.dataset.gd === 'tet' && <p className="auth-chuc">Xuân {document.documentElement.dataset.nam}</p>}
        </div>
        <img className="auth-den" src="/tet/tet-den.svg" alt="" />
        <img className="auth-mai" src="/tet/tet-mai.svg" alt="" />
      </aside>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <img src="/favicon.svg" alt="" width="40" height="40" />
          <div>
            <h1>Quản lý công việc nội bộ <span className="nobr">Khoa CNTT</span></h1>
            <p className="muted">Trường Đại học Phạm Văn Đồng</p>
          </div>
        </div>
        <div className="seg">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Đăng nhập</button>
          <button type="button" className={mode === 'activate' ? 'on' : ''} onClick={() => setMode('activate')}>Kích hoạt lần đầu</button>
        </div>
        {mode === 'author' && <div className="alert alert-info">Tài khoản dành cho <b>tác giả, phản biện ngoài Khoa CNTT</b>: chỉ dùng để nộp bài, phản biện và theo dõi hội thảo.</div>}
        {(mode === 'signup' || mode === 'author') && (
          <div className="grid-2">
            <label className="field" style={{ maxWidth: 110 }}>Học vị
              <input className="input" value={f.title} onChange={set('title')} placeholder="ThS." />
            </label>
            <label className="field">Họ và tên
              <input className="input" value={f.full_name} onChange={set('full_name')} required />
            </label>
          </div>
        )}
        {mode === 'author' && (
          <label className="field">Đơn vị công tác
            <input className="input" value={f.affiliation} onChange={set('affiliation')} placeholder="VD: Trường Đại học Bách khoa – ĐH Đà Nẵng" required />
          </label>
        )}
        <label className="field">Email
          <input className="input" type="email" value={f.email} onChange={set('email')} required autoComplete="email" />
        </label>
        {mode === 'activate' && (
          <label className="field">Số di động (theo danh bạ của Trường)
            <input className="input" inputMode="tel" value={f.phone} onChange={set('phone')} required />
          </label>
        )}
        {mode !== 'reset' && (
          <label className="field">{mode === 'activate' ? 'Đặt mật khẩu mới' : 'Mật khẩu'}
            <input className="input" type="password" minLength={6} value={f.password} onChange={set('password')} required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
        )}
        {(mode === 'activate' || mode === 'author') && (
          <label className="field">Nhập lại mật khẩu{mode === 'activate' ? ' mới' : ''}
            <input className="input" type="password" minLength={8} value={f.password2} onChange={set('password2')} required autoComplete="new-password" />
          </label>
        )}
        {msg && <div className={`alert alert-${msg.t}`}>{msg.m}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : mode === 'activate' ? 'Kích hoạt và đăng nhập' : mode === 'signup' ? 'Tạo tài khoản' : mode === 'author' ? 'Đăng ký tài khoản tác giả' : 'Gửi email đặt lại'}
        </button>
        <div className="auth-foot">
          {mode === 'reset'
            ? <button type="button" className="link" onClick={() => setMode('login')}>← Quay lại đăng nhập</button>
            : <button type="button" className="link" onClick={() => setMode('reset')}>Quên mật khẩu?</button>}
        </div>
        {mode === 'activate' && <p className="muted small">Dành cho giảng viên Khoa CNTT đăng nhập lần đầu: nhập email trường và số di động để xác minh, sau đó tự đặt mật khẩu (tối thiểu 8 ký tự, không chỉ gồm chữ số).</p>}
        {mode === 'login' && <p className="muted small">Lần đầu sử dụng? Chọn <button type="button" className="link" onClick={() => setMode('activate')}>Kích hoạt lần đầu</button>. Người ngoài danh sách: <button type="button" className="link" onClick={() => setMode('signup')}>đăng ký</button> và chờ Quản trị viên duyệt.</p>}
        {mode === 'signup' && <p className="muted small">Tài khoản mới cần Quản trị viên duyệt và xếp bộ môn trước khi sử dụng.</p>}
        {mode !== 'author' && <p className="muted small">Tác giả, phản biện ngoài khoa tham gia hội thảo: <button type="button" className="link" onClick={() => setMode('author')}>đăng ký tài khoản tác giả</button>.</p>}
        {mode === 'author' && <p className="muted small">Đã có tài khoản? <button type="button" className="link" onClick={() => setMode('login')}>Đăng nhập</button>.</p>}
      </form>
    </div>
  )
}

function translate(m) {
  if (/Invalid login credentials/i.test(m)) return 'Email hoặc mật khẩu không đúng'
  if (/already registered/i.test(m)) return 'Email đã được đăng ký'
  if (/Email not confirmed/i.test(m)) return 'Email chưa được xác nhận'
  if (/Password should be/i.test(m)) return 'Mật khẩu tối thiểu 6 ký tự'
  if (/already registered/i.test(m)) return 'Email đã có tài khoản — hãy dùng Kích hoạt lần đầu hoặc Đăng nhập'
  if (/rate limit/i.test(m)) return 'Gửi quá nhiều yêu cầu, vui lòng thử lại sau'
  return m
}
