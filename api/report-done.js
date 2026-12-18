// Gửi email báo cáo hoàn thành cho người giao việc, kèm .zip minh chứng.
// Chạy trên Vercel (serverless). Dùng phiên đăng nhập của người vừa hoàn thành
// nên chỉ đọc được đúng dữ liệu mà người đó được phép xem (theo phân quyền RLS).
//
// Biến môi trường cần khai báo trên Vercel:
//   GMAIL_USER          địa chỉ Gmail dùng để gửi (ví dụ khoacntt.pdu@gmail.com)
//   GMAIL_APP_PASSWORD  mật khẩu ứng dụng 16 ký tự của Gmail đó
//   APP_URL             (tùy chọn) địa chỉ website, ví dụ https://giaoviec-lyart.vercel.app
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'
import JSZip from 'jszip'

const MAX_ATTACH = 18 * 1048576   // giới hạn đính kèm an toàn của Gmail (25 MB sau mã hóa)

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const vn = (v) => (v ? new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '')
const name = (p) => (p ? `${p.title ? p.title + ' ' : ''}${p.full_name || p.email}` : '')
const safe = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[^a-zA-Z0-9._ -]+/g, '_').slice(0, 80)

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const taskId = req.body?.task_id
  if (!token || !taskId) return res.status(400).json({ error: 'missing' })
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return res.status(200).json({ skipped: 'email-not-configured' })

  const sb = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: who, error: authErr } = await sb.auth.getUser(token)
  if (authErr || !who?.user) return res.status(401).json({ error: 'auth' })
  const me = who.user.id

  // Giành quyền gửi (mỗi báo cáo chỉ gửi một lần)
  const { data: mode, error: claimErr } = await sb.rpc('claim_report', { p_task: taskId })
  if (claimErr) return res.status(500).json({ error: claimErr.message })
  if (!mode) return res.status(200).json({ skipped: 'not-ready' })

  try {
    const { data: task } = await sb.from('tasks').select('*, task_assignees(*), evidences(*)').eq('id', taskId).single()
    const ids = [...new Set([task.created_by, ...task.task_assignees.map((a) => a.user_id)])]
    const { data: people } = await sb.from('profiles').select('id, email, full_name, title, department').in('id', ids)
    const P = Object.fromEntries((people || []).map((p) => [p.id, p]))
    const creator = P[task.created_by]
    if (!creator?.email) throw new Error('Không tìm thấy email người giao việc')

    const scope = mode === 'each' ? task.task_assignees.filter((a) => a.user_id === me) : task.task_assignees
    const files = (task.evidences || []).filter((e) => !e.archived_at && scope.some((a) => a.user_id === e.user_id))
    const deadlineOf = (a) => a.extended_deadline || task.deadline

    // Nén minh chứng: mỗi người một thư mục
    let attachments = []
    const links = []
    const totalSize = files.reduce((s, f) => s + Number(f.size || 0), 0)
    if (files.length && totalSize <= MAX_ATTACH) {
      const zip = new JSZip()
      for (const f of files) {
        const { data } = await sb.storage.from('evidence').download(f.path)
        if (data) zip.file(`${safe(name(P[f.user_id]))}/${safe(f.name)}`, Buffer.from(await data.arrayBuffer()))
      }
      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } })
      attachments = [{ filename: `MinhChung_${safe(task.title).slice(0, 50)}.zip`, content: buf }]
    } else if (files.length) {
      for (const f of files) {
        const { data } = await sb.storage.from('evidence').createSignedUrl(f.path, 7 * 24 * 3600)
        if (data) links.push(`<li>${esc(name(P[f.user_id]))}: <a href="${data.signedUrl}">${esc(f.name)}</a></li>`)
      }
    }

    const rows = scope.map((a) => {
      const late = a.done_at && new Date(a.done_at) > new Date(deadlineOf(a))
      const st = !a.done_at ? 'Chưa hoàn thành' : late ? 'Hoàn thành trễ hạn' : 'Hoàn thành'
      const color = !a.done_at ? '#d9412e' : late ? '#c2410c' : '#1f8a5b'
      const n = files.filter((f) => f.user_id === a.user_id).length
      return `<tr><td style="padding:6px 10px;border-bottom:1px solid #e9f3ef">${esc(name(P[a.user_id]))}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e9f3ef;color:${color};font-weight:600">${st}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e9f3ef">${vn(a.done_at)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e9f3ef">${n}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e9f3ef">${esc(a.note || '')}</td></tr>`
    }).join('')
    const done = task.task_assignees.filter((a) => a.done_at).length
    const subject = mode === 'each'
      ? `[Giao việc] ${name(P[me])} đã hoàn thành: ${task.title}`
      : `[Giao việc] Hoàn thành ${done}/${task.task_assignees.length}: ${task.title}`
    const appUrl = process.env.APP_URL || `https://${req.headers.host}`

    const html = `<div style="font-family:Arial,sans-serif;color:#15302a;max-width:720px">
      <div style="background:#1b5e4f;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0">
        <div style="font-size:12px;opacity:.8">QUẢN LÝ CÔNG VIỆC NỘI BỘ KHOA CÔNG NGHỆ THÔNG TIN</div>
        <div style="font-size:17px;font-weight:700;margin-top:4px">${esc(task.title)}</div></div>
      <div style="border:1px solid #dcebe5;border-top:0;padding:16px 18px;border-radius:0 0 10px 10px">
        <p>Kính gửi ${esc(name(creator))},</p>
        <p>${mode === 'each' ? `<b>${esc(name(P[me]))}</b> đã hoàn thành công việc.` : `Tất cả ${task.task_assignees.length} người được giao đã hoàn thành công việc.`}
           Hạn chót: <b>${vn(task.deadline)}</b>.</p>
        <table style="border-collapse:collapse;width:100%;font-size:13px">
          <tr style="background:#f7fcfa;text-align:left"><th style="padding:6px 10px">Người thực hiện</th><th style="padding:6px 10px">Trạng thái</th>
          <th style="padding:6px 10px">Hoàn thành lúc</th><th style="padding:6px 10px">Số tệp</th><th style="padding:6px 10px">Ghi chú</th></tr>${rows}</table>
        ${attachments.length ? `<p>Minh chứng (${files.length} tệp) được nén trong tệp đính kèm.</p>` : ''}
        ${links.length ? `<p>Minh chứng quá lớn để đính kèm, tải tại các liên kết sau (hiệu lực 7 ngày):</p><ul>${links.join('')}</ul>` : ''}
        ${!files.length ? '<p>Không có tệp minh chứng.</p>' : ''}
        <p><a href="${appUrl}" style="background:#1b5e4f;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none">Mở hệ thống giao việc</a></p>
        <p style="font-size:12px;color:#6b857e">Email gửi tự động từ hệ thống Quản lý công việc nội bộ Khoa CNTT – Trường Đại học Phạm Văn Đồng.</p>
      </div></div>`

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    })
    await transporter.sendMail({
      from: `"Quản lý công việc nội bộ Khoa CNTT" <${process.env.GMAIL_USER}>`,
      to: creator.email,
      replyTo: P[me]?.email,
      subject,
      html,
      attachments,
    })
    return res.status(200).json({ sent: true, mode })
  } catch (e) {
    await sb.rpc('release_report', { p_task: taskId, p_mode: mode })
    return res.status(500).json({ error: e.message })
  }
}
