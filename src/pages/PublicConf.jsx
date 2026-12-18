import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../lib/store'
import { fmtDateTime, fmtDay } from '../lib/utils'
import { CONF_BUCKET, CONF_LEVELS, CONF_STATUS } from '../lib/conf'

// Trang công bố thông báo viết bài — xem được khi chưa đăng nhập, để gửi cho tác giả ngoài khoa
export default function PublicConf() {
  const { id: idParam, slug } = useParams()
  const { session } = useApp()
  const nav = useNavigate()
  const [c, setC] = useState(null)
  useEffect(() => {
    supabase.from('conferences').select('*').eq(slug ? 'slug' : 'id', slug || idParam).maybeSingle().then(({ data }) => setC(data || false))
  }, [slug, idParam])
  const id = c?.id
  const go = (mode) => {
    try { sessionStorage.setItem('after_login', `/hoi-thao/${id}`) } catch { /* bỏ qua */ }
    nav(session ? `/hoi-thao/${id}` : `/?${mode}=1`)
  }
  const download = async () => {
    if (c.template_path?.startsWith('demo/')) return window.open('/' + c.template_path, '_blank', 'noopener')
    const { data } = await supabase.storage.from(CONF_BUCKET).createSignedUrl(c.template_path, 600, { download: c.template_name })
    if (data) window.open(data.signedUrl, '_blank', 'noopener')
  }
  if (c === null) return <div className="splash"><span className="spinner" /></div>
  return (
    <div className="public-page">
      <header className="public-head">
        <img src="/favicon.svg" alt="" width="40" height="40" />
        <div><div className="strong">KHOA CÔNG NGHỆ THÔNG TIN</div><div className="small">Trường Đại học Phạm Văn Đồng</div></div>
      </header>
      {c === false ? <div className="empty">Hội thảo không tồn tại hoặc chưa công bố.</div> : (
        <main className="public-main">
          <div className="row-gap"><span className={`badge ${CONF_STATUS[c.status]?.cls}`}>{CONF_STATUS[c.status]?.label}</span><span className="tag">{CONF_LEVELS[c.level]}</span></div>
          <h1>{c.title}</h1>
          <div className="public-grid">
            <div>
              <h3>Thông báo viết bài</h3>
              <div className="call-text">{c.call_text || 'Ban tổ chức sẽ cập nhật nội dung thông báo.'}</div>
              {c.topics && <><h3>Chủ đề nhận bài</h3><ul className="topics">{c.topics.split('\n').filter(Boolean).map((t, i) => <li key={i}>{t}</li>)}</ul></>}
            </div>
            <aside className="side-box">
              <h4>Mốc thời gian</h4>
              <dl className="kv">
                <dt>Hạn nộp bài</dt><dd className="strong">{c.submission_deadline ? fmtDateTime(c.submission_deadline) : '—'}</dd>
                <dt>Thông báo kết quả</dt><dd>{c.notify_date ? fmtDay(c.notify_date) : '—'}</dd>
                <dt>Nộp bản hoàn chỉnh</dt><dd>{c.final_deadline ? fmtDay(c.final_deadline) : '—'}</dd>
                <dt>Tổ chức</dt><dd className="strong">{c.held_at ? fmtDateTime(c.held_at) : 'Sẽ thông báo'}</dd>
                <dt>Địa điểm</dt><dd>{c.venue || '—'}</dd>
              </dl>
              {c.template_path && <button className="btn btn-sm btn-block" onClick={download}>⬇ Mẫu trình bày bài viết</button>}
              {c.status === 'open' && <>
                <button className="btn btn-primary btn-block" style={{ marginTop: 10 }} onClick={() => go('tac-gia')}>Đăng ký tài khoản & nộp bài</button>
                <button className="btn btn-block" style={{ marginTop: 6 }} onClick={() => go('dang-nhap')}>Đã có tài khoản — đăng nhập</button>
                <p className="muted small">Giảng viên Khoa CNTT dùng tài khoản hiện có. Tác giả ngoài khoa đăng ký tài khoản tác giả: chỉ dùng để nộp và theo dõi bài.</p>
              </>}
            </aside>
          </div>
        </main>
      )}
    </div>
  )
}
