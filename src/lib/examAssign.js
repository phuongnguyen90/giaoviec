// Phân coi thi: tự gợi ý chia đều, tránh trùng buổi, tránh người có lịch nghỉ / dạy bù trùng buổi
import { normalize } from './utils'

export const SESSIONS = ['sáng', 'chiều', 'tối']
export const sessionOrder = (s) => SESSIONS.indexOf(s)
export const fmtD = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}` }
export const weekday = (iso) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(iso + 'T00:00:00').getDay()]

// Tên gọi dùng trong phiếu điều động (khoa không trùng tên gọi → chỉ tên; nếu trùng thì 2 chữ cuối)
export function callNames(profiles) {
  const last = (p) => (p.full_name || '').trim().split(/\s+/).pop()
  const cnt = {}
  profiles.forEach((p) => { const k = normalize(last(p)); cnt[k] = (cnt[k] || 0) + 1 })
  const out = {}
  profiles.forEach((p) => {
    const w = (p.full_name || '').trim().split(/\s+/)
    out[p.id] = cnt[normalize(last(p))] > 1 ? w.slice(-2).join(' ') : last(p)
  })
  return out
}

// Buổi của một chuỗi tiết ("Sáng 1-4", "Chiều 1-4", "Tối 1-3", hoặc kiểu cũ "6-9")
function periodSession(txt) {
  const t = normalize(txt || '')
  if (/chieu/.test(t)) return 'chiều'
  if (/toi/.test(t)) return 'tối'
  if (/sang/.test(t)) return 'sáng'
  const n = parseInt((t.match(/\d+/) || [])[0], 10)
  return n >= 11 ? 'tối' : n >= 6 ? 'chiều' : 'sáng'
}

// Lý do bận của một người tại (ngày, buổi): nghỉ dạy cả ngày / dạy bù trùng buổi
export function busyMap(leaves) {
  const m = {}
  for (const l of leaves || []) {
    if (['rejected', 'cancelled'].includes(l.status)) continue
    if (l.leave_date) (m[`${l.user_id}|${l.leave_date}|*`] ||= []).push(`nghỉ dạy (${l.course})`)
    if (l.makeup_date) (m[`${l.user_id}|${l.makeup_date}|${periodSession(l.makeup_periods)}`] ||= []).push(`dạy bù ${l.makeup_periods || ''}`.trim())
  }
  return (uid, date, ses) => [...(m[`${uid}|${date}|*`] || []), ...(m[`${uid}|${date}|${ses}`] || [])]
}

// Gợi ý: lấp các chỗ còn trống, ưu tiên người ít lượt nhất, ít buổi trong cùng ngày nhất
export function autoAssign(sessions, assigned, pool, busy) {
  const res = Object.fromEntries(sessions.map((s) => [s.id, [...(assigned[s.id] || [])]]))
  const count = Object.fromEntries(pool.map((id) => [id, 0]))
  const day = {}
  for (const s of sessions) for (const u of res[s.id]) { if (u in count) count[u]++; day[`${u}|${s.exam_date}`] = (day[`${u}|${s.exam_date}`] || 0) + 1 }
  const sorted = [...sessions].sort((a, b) => a.exam_date.localeCompare(b.exam_date) || sessionOrder(a.session) - sessionOrder(b.session))
  const rnd = Object.fromEntries(pool.map((id) => [id, Math.random()]))
  for (const s of sorted) {
    const sameSlot = new Set(sessions.filter((x) => x.exam_date === s.exam_date && x.session === s.session).flatMap((x) => res[x.id]))
    while (s.need > 0 && res[s.id].length < s.need) {
      const cand = pool.filter((u) => !sameSlot.has(u) && !busy(u, s.exam_date, s.session).length)
        .sort((a, b) => count[a] - count[b] || (day[`${a}|${s.exam_date}`] || 0) - (day[`${b}|${s.exam_date}`] || 0) || rnd[a] - rnd[b])
      const u = cand[0]
      if (!u) break
      res[s.id].push(u); sameSlot.add(u); count[u]++
      day[`${u}|${s.exam_date}`] = (day[`${u}|${s.exam_date}`] || 0) + 1
    }
  }
  return res
}
