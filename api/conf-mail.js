// Email thông báo của phân hệ Hội thảo: bài mới, mời phản biện, có kết quả phản biện, kết quả xét duyệt.
// Dùng phiên của người thao tác; hàm conf_mail_payload trên CSDL tự kiểm tra quyền và soạn nội dung,
// nên máy chủ này không thể bị dùng để gửi thư tuỳ ý.
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const KINDS = new Set(['submitted', 'assigned', 'reviewed', 'decision'])

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const { kind, id } = req.body || {}
  if (!token || !KINDS.has(kind) || !id) return res.status(400).json({ error: 'missing' })
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return res.status(200).json({ skipped: 'email-not-configured' })

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const sb = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: who } = await sb.auth.getUser(token)
  if (!who?.user) return res.status(401).json({ error: 'auth' })

  const { data: p, error } = await sb.rpc('conf_mail_payload', { p_kind: kind, p_id: id })
  if (error) return res.status(500).json({ error: error.message })
  const to = (p?.to || []).filter(Boolean)
  if (!p || !to.length) return res.status(200).json({ skipped: 'no-recipient' })

  const appUrl = process.env.APP_URL || `https://${req.headers.host}`
  const lines = (p.lines || []).filter(Boolean).map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join('')
  const html = `<div style="font-family:Arial,sans-serif;color:#15302a;max-width:680px">
    <div style="background:#1b5e4f;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0">
      <div style="font-size:12px;opacity:.8">HỘI THẢO KHOA HỌC – KHOA CÔNG NGHỆ THÔNG TIN, TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG</div>
      <div style="font-size:16px;font-weight:700;margin-top:4px">${esc(p.subject)}</div></div>
    <div style="border:1px solid #dcebe5;border-top:0;padding:16px 18px;border-radius:0 0 10px 10px">
      ${lines}
      <p style="margin-top:14px"><a href="${appUrl}${p.path || '/hoi-thao'}" style="background:#1b5e4f;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none">Mở hệ thống</a></p>
      <p style="font-size:12px;color:#6b857e">Email gửi tự động từ hệ thống Quản lý công việc nội bộ Khoa CNTT – Trường Đại học Phạm Văn Đồng.</p>
    </div></div>`
  try {
    const t = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } })
    await t.sendMail({ from: `"Hội thảo Khoa CNTT – ĐH Phạm Văn Đồng" <${process.env.GMAIL_USER}>`, to: to.join(', '), subject: p.subject, html })
    return res.status(200).json({ sent: to.length })
  } catch (e) {
    return res.status(500).json({ error: e.message })
  }
}
