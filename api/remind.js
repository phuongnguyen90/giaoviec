// Nhắc lịch coi thi / hạn nộp đề qua email — Vercel Cron gọi:
//   /api/remind?kind=day   mỗi chiều 17:00 (giờ VN): việc của ngày mai
//   /api/remind?kind=week  tối Chủ nhật 19:00: lịch cả tuần tới
// Vercel tự gửi kèm "Authorization: Bearer <CRON_SECRET>"; CSDL kiểm tra khoá này trước khi trả dữ liệu.
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmt = (d) => new Date(d).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export default async function handler(req, res) {
  const key = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const kind = req.query.kind === 'week' ? 'week' : 'day'
  if (!key) return res.status(401).json({ error: 'auth' })
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return res.status(200).json({ skipped: 'email-not-configured' })
  const sb = createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.rpc('remind_digest', { p_key: key, p_kind: kind })
  if (error) return res.status(403).json({ error: error.message })
  const appUrl = process.env.APP_URL || `https://${req.headers.host}`
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } })
  let sent = 0
  for (const u of data || []) {
    const rows = u.items.map((i) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;white-space:nowrap;color:#6a45c9"><b>${esc(fmt(i.deadline))}</b></td><td style="padding:6px 10px;border-bottom:1px solid #eee">${esc(i.title)}</td></tr>`).join('')
    const subject = kind === 'week' ? `Lịch coi thi / hạn nộp đề tuần tới (${u.items.length})` : `Nhắc lịch ngày mai: ${u.items[0].title}${u.items.length > 1 ? ` và ${u.items.length - 1} việc khác` : ''}`
    const html = `<div style="font-family:Arial,sans-serif;color:#15302a;max-width:680px">
      <div style="background:#7b55d6;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0">
        <div style="font-size:12px;opacity:.85">KHOA CÔNG NGHỆ THÔNG TIN – TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG</div>
        <div style="font-size:16px;font-weight:700;margin-top:4px">${kind === 'week' ? 'Lịch của thầy/cô trong tuần tới' : 'Nhắc lịch ngày mai'}</div></div>
      <div style="border:1px solid #e3dbf7;border-top:0;padding:14px 18px;border-radius:0 0 10px 10px">
        <p style="margin:0 0 10px">Kính gửi ${esc(u.name)},</p>
        <table style="border-collapse:collapse;width:100%;font-size:14px">${rows}</table>
        <p style="margin-top:14px"><a href="${appUrl}/" style="background:#7b55d6;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none">Mở hệ thống</a></p>
        <p style="font-size:12px;color:#6b857e">Email nhắc tự động từ hệ thống Quản lý công việc nội bộ Khoa CNTT. Sau khi hoàn thành, thầy/cô đánh dấu Xong để không nhận nhắc nữa.</p>
      </div></div>`
    try { await t.sendMail({ from: `"Khoa CNTT – Nhắc lịch" <${process.env.GMAIL_USER}>`, to: u.email, subject, html }); sent++ } catch { /* bỏ qua người lỗi */ }
  }
  return res.status(200).json({ kind, users: (data || []).length, sent })
}
