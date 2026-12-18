// Đọc chữ trong tệp Word đời cũ (.doc) — trình duyệt không tự đọc được định dạng này.
// Chỉ người đã đăng nhập mới gọi được; tệp không được lưu lại.
import { createClient } from '@supabase/supabase-js'
import WordExtractor from 'word-extractor'

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const { data } = req.body || {}
  if (!token || !data) return res.status(400).json({ error: 'missing' })
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: who } = await sb.auth.getUser(token)
  if (!who?.user) return res.status(401).json({ error: 'auth' })
  try {
    const doc = await new WordExtractor().extract(Buffer.from(data, 'base64'))
    return res.status(200).json({ text: doc.getBody() || '' })
  } catch (e) {
    return res.status(422).json({ error: 'Không đọc được tệp .doc: ' + e.message })
  }
}
