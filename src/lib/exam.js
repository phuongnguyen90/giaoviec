// Đọc lịch coi thi (Excel / CSV / PDF có lớp chữ) và nhận diện cán bộ coi thi theo tên giảng viên
import { normalize } from './utils'

const TITLES = / (pgs|gs|ts|ths|cn|ks|gv) /g
const norm = (s) => ` ${normalize(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()} `
const CA = { 1: '07:00', 2: '09:00', 3: '13:00', 4: '15:00', 5: '17:30' }

// Tạo bộ khớp tên: họ tên đầy đủ; nếu không có thì 2 chữ cuối (khi duy nhất)
export function buildMatcher(profiles) {
  const full = profiles.map((p) => ({ id: p.id, key: norm(p.full_name).replace(TITLES, ' ') })).filter((x) => x.key.trim())
  const tailCount = {}
  const tails = full.map((x) => {
    const w = x.key.trim().split(' ')
    const t = ` ${w.slice(-2).join(' ')} `
    tailCount[t] = (tailCount[t] || 0) + 1
    return { id: x.id, key: t }
  })
  return (text) => {
    const n = norm(text)
    const ids = new Set()
    full.forEach((x) => { if (n.includes(x.key)) ids.add(x.id) })
    tails.forEach((x) => { if (!ids.has(x.id) && tailCount[x.key] === 1 && x.key.trim().includes(' ') && n.includes(x.key)) ids.add(x.id) })
    return [...ids]
  }
}

function parseDate(s) {
  if (!s) return ''
  const m = String(s).match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3]
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  const iso = String(s).match(/(\d{4})-(\d{2})-(\d{2})/)
  return iso ? iso[0] : ''
}

function parseTime(s) {
  if (!s) return ''
  const t = String(s).match(/(\d{1,2})\s*[h:gG]\s*(\d{0,2})/)
  if (t && +t[1] < 24) return `${t[1].padStart(2, '0')}:${(t[2] || '00').padStart(2, '0')}`
  const ca = String(s).match(/ca\s*(\d)/i)
  if (ca) return CA[ca[1]] || ''
  if (/sáng/i.test(s)) return '07:00'
  if (/chiều/i.test(s)) return '13:00'
  return ''
}

const ROOM = /(?:phòng|P\.)\s*([A-Za-z0-9.\-/]+)|\b([A-H]\d?[.-]?\d{2,3})\b/i

// Từ khóa nhận diện cột
const COLS = {
  date: /ng[aà]y/i, time: /gi[oờ]|ca thi|^ca\b|th[oờ]i gian|bu[oổ]i/i, subject: /h[oọ]c\s*ph[aầ]n|m[oô]n|t[eê]n hp/i,
  room: /ph[oò]ng/i, proctor: /c[aá]n b[oộ]|cbct|coi thi|gi[aá]m th[iị]|gi[aá]m s[aá]t/i, cls: /l[oớ]p/i,
}

function fromRows(rows, match) {
  // Tìm dòng tiêu đề trong 15 dòng đầu
  let hi = -1, map = {}
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const r = rows[i].map((c) => String(c ?? ''))
    const m = {}
    r.forEach((c, j) => {
      for (const [k, re] of Object.entries(COLS)) {
        if (!c.trim() || c.length > 40 || !re.test(c)) continue
        if (k === 'proctor') (m.proctor ||= []).push(j)
        else if (m[k] === undefined) m[k] = j
      }
    })
    if (Object.keys(m).length >= 3) { hi = i; map = m; break }
  }
  const slots = []
  let lastDate = '', lastTime = ''
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i].map((c) => String(c ?? '').replace(/[\s|_]+$/, '').trim())
    if (!r.some(Boolean)) continue
    const rowText = r.join(' | ')
    const proctorText = map.proctor ? map.proctor.map((j) => r[j]).join(' | ') : rowText
    const people = match(proctorText.length > 2 ? proctorText : rowText)
    const unmatched = map.proctor
      ? map.proctor.flatMap((j) => r[j].split(/[,;\n/]+|\s-\s/)).map((s) => s.trim()).filter((s) => s.length > 3 && !match(s).length)
      : []
    if (!people.length && !unmatched.length) continue
    const date = parseDate(map.date !== undefined ? r[map.date] : rowText) || lastDate
    const time = parseTime(map.time !== undefined ? r[map.time] : rowText) || lastTime
    lastDate = date; lastTime = time
    slots.push({
      key: Math.random(), date, time,
      subject: map.subject !== undefined ? r[map.subject] : '',
      cls: map.cls !== undefined ? r[map.cls] : '',
      room: map.room !== undefined ? r[map.room] : (rowText.match(ROOM)?.[1] || rowText.match(ROOM)?.[2] || ''),
      people, unmatched, raw: rowText.slice(0, 200),
    })
  }
  return { slots, header: hi >= 0 }
}

// ===== Lịch thi Excel của Khoa (mẫu KT-1-01 / SapXep) =====
// - Cột ngày tách 2 cột con "Sáng" | "Chiều" → buổi thi; giờ lấy từ dòng "Buổi sáng: 07g00; Buổi chiều: 13g30"
// - Cột cán bộ chỉ ghi tên gọi ("Trung, Nhân") → đổi ra họ tên đầy đủ (khoa không trùng tên)
// - Ô "Phòng Khảo thí…": phòng khảo thí tự phân → bỏ qua; nếu ghi phân cho Khoa CNTT → giao cho giáo vụ khoa
const nn = (x) => normalize(String(x ?? '')).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
export function buildShortMatcher(profiles) {
  const words = profiles.map((p) => ({ id: p.id, w: nn(p.full_name).split(' ').filter((x) => !/^(pgs|gs|ts|ths|cn|ks|gv)$/.test(x)) }))
  const full = buildMatcher(profiles)
  return (token) => {
    const t = nn(token).split(' ').filter((x) => !/^(thay|co|cn|ths|ts|pgs|gv)$/.test(x))
    if (!t.length) return null
    const ids = full(token); if (ids.length === 1) return ids[0]
    const hit = words.filter((p) => t.length <= p.w.length && t.every((x, i) => p.w[p.w.length - t.length + i] === x))
    return hit.length === 1 ? hit[0].id : null
  }
}
const ROLE_COLS = [
  { re: /coi thi.*ch[aấ]m thi|ch[aấ]m thi.*coi thi/i, role: 'Coi thi' },
  { re: /^(?!.*s[oố] ).*(coi thi|cbct|gi[aá]m th[iị])/i, role: 'Coi thi' },
  { re: /^(?!.*(th[oờ]i gian|b[aắ]t đ[aầ]u)).*ch[aấ]m thi/i, role: 'Chấm thi' },
  { re: /gi[oớ]i thi[eệ]u đ[eề]|ra đ[eề]/i, role: 'Ra đề' },
  { re: /ph[aả]n bi[eệ]n đ[eề]/i, role: 'Phản biện đề' },
]
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

function examSheet(rows, profiles, opts) {
  const match = buildShortMatcher(profiles)
  const text = rows.slice(0, 60).map((r) => r.join(' ')).join('\n')
  const am = text.match(/s[aá]ng\s*:?\s*(\d{1,2})\s*[gh:]\s*(\d{2})?/i), pm = text.match(/chi[eề]u\s*:?\s*(\d{1,2})\s*[gh:]\s*(\d{2})?/i)
  const T = { sang: am ? `${am[1].padStart(2, '0')}:${am[2] || '00'}` : '07:00', chieu: pm ? `${pm[1].padStart(2, '0')}:${pm[2] || '00'}` : '13:30' }
  const deWeeks = text.match(/tr[uư][oớ]c ng[aà]y thi\s*0?(\d+)\s*tu[aầ]n/i)
  const deDays = deWeeks ? +deWeeks[1] * 7 : 14
  let hi = -1
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const r = rows[i].map((c) => String(c ?? ''))
    if (r.filter((c) => /m[oô]n|h[oọ]c ph[aầ]n/i.test(c)).length && r.some((c) => /ng[aà]y/i.test(c)) && r.some((c) => ROLE_COLS.some((x) => x.re.test(c)))) { hi = i; break }
  }
  if (hi < 0) return null
  const H = rows[hi].map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
  const sub = (rows[hi + 1] || []).map((c) => String(c ?? '').trim())
  const subRow = sub.some((c) => /^s[aá]ng$|^chi[eề]u$/i.test(c))
  const col = (re) => H.findIndex((c) => re.test(c))
  const cSubj = col(/m[oô]n|h[oọ]c ph[aầ]n/i), cCls = col(/^l[oớ]p/i), cRoom = col(/ph[oò]ng thi|^ph[oò]ng$/i), cDur = col(/th[oờ]i gian( l[aà]m b[aà]i)?|ph[uú]t/i)
  const cGrade = col(/b[aắ]t đ[aầ]u ch[aấ]m/i)
  const dateCols = []
  H.forEach((c, j) => { if (/ng[aà]y thi|bu[oổ]i/i.test(c) || (subRow && /^s[aá]ng$|^chi[eề]u$/i.test(sub[j]) && !c && dateCols.length)) dateCols.push(j) })
  if (subRow) for (let j = 0; j < sub.length; j++) if (/^s[aá]ng$|^chi[eề]u$/i.test(sub[j]) && !dateCols.includes(j)) dateCols.push(j)
  const roleCols = []
  H.forEach((c, j) => { if (j === cGrade) return; const r = ROLE_COLS.find((x) => x.re.test(c)); if (r?.role) roleCols.push({ j, role: r.role }) })
  const today = opts?.today || new Date().toISOString().slice(0, 10)
  const out = []
  const info = { khaothi: 0, past: 0, giaovu: 0 }
  const tl = rows.slice(0, 15).map((r) => r.filter(Boolean).join(' ').trim()).find((l) => /^l[iị]ch (thi|coi|ch[aấ]m)/i.test(l))
  if (tl) info.title = tl
  const gv = profiles.filter((p) => p.is_academic_affairs).map((p) => p.id)
  for (let i = hi + (subRow ? 2 : 1); i < rows.length; i++) {
    const r = rows[i].map((c) => String(c ?? '').trim())
    const subject = cSubj >= 0 ? r[cSubj] : ''
    if (!subject) continue
    let date = '', time = '', session = ''
    for (const j of dateCols) {
      const d = parseDate(r[j]); if (!d) continue
      date = d
      const s = subRow ? sub[j] : r[j]
      session = /chi[eề]u/i.test(s) ? 'chiều' : /s[aá]ng/i.test(s) ? 'sáng' : ''
      time = session === 'chiều' ? T.chieu : session === 'sáng' ? T.sang : (parseTime(r[j]) || T.sang)
      if (!session) session = time >= '12:00' ? 'chiều' : 'sáng'
      break
    }
    if (!date) continue
    const base = { subject, cls: cCls >= 0 ? r[cCls] : '', room: cRoom >= 0 ? r[cRoom] : '', duration: cDur >= 0 ? parseInt(r[cDur], 10) || 0 : 0 }
    const byRole = {}
    for (const { j, role } of roleCols) {
      const cell = r[j]
      if (!cell || /^x+$/i.test(cell)) continue
      if (/kh[aả]o th[ií]/i.test(cell)) {
        if (/cntt|c[oô]ng ngh[eệ] th[oô]ng tin|khoa/i.test(cell.replace(/ph[oò]ng kh[aả]o th[ií]/i, ''))) { (byRole[role] ||= { people: [], unmatched: [] }).people.push(...gv); info.giaovu++ }
        else info.khaothi++
        continue
      }
      const e = (byRole[role] ||= { people: [], unmatched: [] })
      for (const tok of cell.split(/[,;/+\n]|\s-\s|\svà\s/i).map((x) => x.trim()).filter(Boolean)) {
        const id = match(tok); if (id) e.people.push(id); else e.unmatched.push(tok)
      }
    }
    for (const [role, e] of Object.entries(byRole)) {
      let d = date, t = time
      // chấm thi: theo ngày bắt đầu chấm, buổi lấy theo cột Sáng/Chiều của môn thi
      if (role === 'Chấm thi') { const g = parseDate(r[cGrade]); d = g && g >= date ? g : date }
      if (role === 'Ra đề' || role === 'Phản biện đề') { d = addDays(date, -deDays); t = '' }
      if (d < today) { info.past++; continue }
      out.push({ key: Math.random(), role, ...base, date: d, time: t, session: t ? session : '', examDate: date, people: [...new Set(e.people)], unmatched: e.unmatched, raw: r.filter(Boolean).join(' | ').slice(0, 200) })
    }
  }
  return { slots: out, info }
}

export async function parseExamFile(file, profiles, pdfRows, opts) {
  const match = buildMatcher(profiles)
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true })
    const all = [], info = { khaothi: 0, past: 0, giaovu: 0 }
    let fallback = []
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, dateNF: 'dd/mm/yyyy', defval: '' })
      const res = examSheet(rows, profiles, opts)
      if (res) { all.push(...res.slots); ['khaothi', 'past', 'giaovu'].forEach((k) => { info[k] += res.info[k] }); if (res.info.title && !info.title) info.title = res.info.title }
      else { const f = fromRows(rows, match).slots; if (f.length > fallback.length) fallback = f }
    }
    // gộp trùng giữa các sheet (cùng việc, cùng ngày, cùng lớp, cùng người)
    const seen = new Set()
    const slots = (all.length ? all : fallback).filter((s) => { const k = [s.role, s.date, s.subject, s.cls, s.people.join()].join('|'); if (seen.has(k)) return false; seen.add(k); return true })
    slots.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    slots.info = info
    return slots
  }
  // PDF: mỗi hàng của bảng là một dòng lịch (các cột tách theo khoảng trống)
  return fromRows(pdfRows || [], match).slots
}

// Lịch thi / tin nhắn dạng chữ (nhận diện từ ảnh chụp, hoặc dán): thử như bảng, không được thì đọc từng dòng
export function parseExamText(lines, profiles) {
  const match = buildMatcher(profiles)
  const rows = lines.map((l) => l.split(/\s*\|\s*|\t|\s{2,}/))
  const t = fromRows(rows, match)
  if (t.header && t.slots.length) return t.slots
  const slots = []
  let lastDate = '', lastTime = ''
  for (const l of lines) {
    const date = parseDate(l), time = parseTime(l)
    if (date) lastDate = date
    if (time) lastTime = time
    const people = match(l)
    if (!people.length || !(date || lastDate)) continue
    slots.push({ key: Math.random(), date: date || lastDate, time: time || lastTime, subject: '', cls: '',
      room: l.match(ROOM)?.[1] || l.match(ROOM)?.[2] || '', people, unmatched: [], raw: l.slice(0, 200) })
  }
  return slots
}

// ===== Phiếu điều động cán bộ coi thi (Phòng Khảo thí gửi các khoa) =====
// Bảng: Ngày | Buổi | Số lượt CBCT | Họ, tên cán bộ coi thi — mỗi mục trong ô cán bộ là tên gọi một người.
// Tệp gồm nhiều phiếu "Kính gửi: Khoa …" → chỉ lấy phiếu gửi Khoa CNTT.
export function parseDispatch(text, profiles, unit = /cntt|c[oô]ng ngh[eệ] th[oô]ng tin/i) {
  if (!/đi[eề]u đ[oộ]ng c[aá]n b[oộ] coi thi|danh s[aá]ch c[aá]n b[oộ] coi thi/i.test(text)) return null
  const parts = text.split(/(?=K[ií]nh g[uử]i\s*:)/i)
  let sec = parts.find((p) => /^K[ií]nh g[uử]i\s*:[^\n]*/i.test(p) && unit.test(p.split('\n')[0]))
  const info = { title: '', units: parts.length - 1 }
  if (!sec) { if (parts.length > 2) return { slots: [], info: { ...info, noUnit: true } }; sec = text }
  const tt = text.match(/PHI[EẾ]U ĐI[EỀ]U Đ[OỘ]NG C[AÁ]N B[OỘ] COI THI\s*\n\s*([^\n]+)/i)
  info.title = 'Điều động cán bộ coi thi' + (tt ? ' ' + tt[1].trim().toLocaleLowerCase('vi').replace(/kỳ i\b/, 'kỳ I').replace(/kỳ ii\b/, 'kỳ II') : '')
  const tm = (re, d) => { const m = sec.match(re); return m ? `${m[1].padStart(2, '0')}:${(m[2] || '00').padStart(2, '0')}` : d }
  const T = { sang: tm(/s[aá]ng\s*(?:l[uú]c)?\s*(\d{1,2})\s*(?:gi[oờ]|g|h|:)\s*(\d{2})?/i, '07:00'), chieu: tm(/chi[eề]u\s*(?:l[uú]c)?\s*(\d{1,2})\s*(?:gi[oờ]|g|h|:)\s*(\d{2})?/i, '13:30'), toi: '18:00' }
  const place = (sec.match(/đ[iị]a đi[eể]m[^:\n]*:\s*([^\n]+)/i)?.[1] || '').replace(/[.\s]+$/, '').trim()
  const match = buildShortMatcher(profiles)
  const today = new Date().toISOString().slice(0, 10)
  const slots = []
  let date = '', ses = '', on = false
  for (const line of sec.split('\n')) {
    if (/h[oọ],?\s*t[eê]n c[aá]n b[oộ]|s[oố] l[uư][oợ]t/i.test(line)) { on = true; continue }
    if (!on) continue
    if (/^\s*-?\s*ghi ch[uú]/i.test(line)) break
    const cells = line.split(/\t|\s\|\s/).map((c) => c.trim()).filter(Boolean)
    let names = null, count = 0, sesHere = false
    for (const c of cells) {
      const d = parseDate(c)
      if (d && /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(c)) { date = d; continue }
      if (/^(s[aá]ng|chi[eề]u|t[oố]i)$/i.test(c)) sesHere = true
      if (/^s[aá]ng$/i.test(c)) { ses = 'sang'; continue }
      if (/^chi[eề]u$/i.test(c)) { ses = 'chieu'; continue }
      if (/^t[oố]i$/i.test(c)) { ses = 'toi'; continue }
      if (/^[\d\s+]+$/.test(c)) { count = c.split('+').reduce((n, x) => n + (parseInt(x, 10) || 0), 0); continue }
      const toks = c.split(/[,;\n]|\s-\s|\svà\s/i).map((x) => x.trim()).filter(Boolean)
      const ids = toks.map((x) => match(x))
      if (ids.some(Boolean) || toks.length > 1) names = { people: ids.filter(Boolean), unmatched: toks.filter((_, i) => !ids[i]) }
    }
    // phiếu Phòng Khảo thí gửi: có số lượt CBCT mỗi buổi, khoa điền tên (có thể còn trống)
    if (!date || (!names && !(count && sesHere))) continue
    if (date < today) continue
    names ||= { people: [], unmatched: [] }
    const label = { sang: 'sáng', chieu: 'chiều', toi: 'tối' }[ses] || ''
    slots.push({ key: Math.random(), role: 'Coi thi', date, time: T[ses] || T.sang, session: label || 'sáng', subject: `Buổi ${label}`.trim(), cls: '', room: place, duration: 240,
      people: [...new Set(names.people)], unmatched: names.unmatched, need: count || 0, raw: line.slice(0, 200) })
  }
  return { slots, info }
}

// Thi trắc nghiệm (máy tự chấm): khoa không phân cán bộ
export const isMachineExam = (form) => /tr[aắ]c nghi[eệ]m/i.test(form || '')

// ===== Nhập lịch thi từng môn để phân coi thi trên hệ thống =====
// Mỗi dòng môn thi → { date, session, subject, cls, form, duration, students, room, need, people, unmatched }
// Bỏ dòng do Phòng Khảo thí tổ chức (nếu ghi phân cho Khoa thì giao giáo vụ). Các lớp thi chung phòng/buổi được gộp một phòng thi.
export async function readExamRows(file, profiles, opts = {}) {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true })
  const match = buildShortMatcher(profiles)
  const gv = profiles.filter((p) => p.is_academic_affairs).map((p) => p.id)
  const today = opts.today || new Date().toISOString().slice(0, 10)
  const info = { khaothi: 0, past: 0, title: '' }
  const rowsOut = []
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, dateNF: 'dd/mm/yyyy', defval: '' })
    let hi = -1
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = rows[i].map((c) => String(c ?? ''))
      if (r.some((c) => /m[oô]n thi|h[oọ]c ph[aầ]n/i.test(c)) && r.some((c) => /ng[aà]y/i.test(c)) && r.some((c) => /^l[oớ]p/i.test(c.trim()))) { hi = i; break }
    }
    if (hi < 0) continue
    const text = rows.slice(0, 15).map((r) => r.join(' ')).join('\n')
    if (!info.title) { const tl = rows.slice(0, 12).map((r) => r.filter(Boolean).join(' ').trim()).find((l) => /^l[iị]ch thi/i.test(l)); if (tl) info.title = tl }
    const am = text.match(/s[aá]ng\s*:?\s*(\d{1,2})\s*[gh:]\s*(\d{2})?/i), pm = text.match(/chi[eề]u\s*:?\s*(\d{1,2})\s*[gh:]\s*(\d{2})?/i)
    if (am && !info.t_sang) info.t_sang = `${am[1].padStart(2, '0')}:${am[2] || '00'}`
    if (pm && !info.t_chieu) info.t_chieu = `${pm[1].padStart(2, '0')}:${pm[2] || '00'}`
    const H = rows[hi].map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
    const sub = (rows[hi + 1] || []).map((c) => String(c ?? '').trim())
    const subRow = sub.some((c) => /^s[aá]ng$|^chi[eề]u$/i.test(c))
    const col = (re) => H.findIndex((c) => re.test(c))
    const cSubj = col(/m[oô]n thi|h[oọ]c ph[aầ]n/i), cCls = col(/^l[oớ]p/i), cForm = col(/h[iì]nh th[uứ]c/i)
    const cDur = col(/th[oờ]i gian( l[aà]m b[aà]i)?$|th[oờ]i gian l[aà]m|ph[uú]t/i), cSV = col(/s[oố] sv/i), cRoom = col(/ph[oò]ng thi|^ph[oò]ng$/i)
    const cNeed = col(/s[oố] (cb|c[aá]n b[oộ]) coi/i)
    const cCoi = col(/^(?!.*s[oố] ).*(coi thi|cbct)/i), cCham = col(/^(?!.*(th[oờ]i gian|b[aắ]t đ[aầ]u)).*ch[aấ]m thi/i)
    const cDe = col(/gi[oớ]i thi[eệ]u đ[eề]|ra đ[eề]/i), cPb = col(/ph[aả]n bi[eệ]n đ[eề]/i)
    const dateCols = []
    H.forEach((c, j) => { if (/ng[aà]y thi|bu[oổ]i/i.test(c)) dateCols.push(j) })
    if (subRow) sub.forEach((c, j) => { if (/^s[aá]ng$|^chi[eề]u$/i.test(c) && !dateCols.includes(j)) dateCols.push(j) })
    for (let i = hi + (subRow ? 2 : 1); i < rows.length; i++) {
      const r = rows[i].map((c) => String(c ?? '').trim())
      const subject = cSubj >= 0 ? r[cSubj] : ''
      if (!subject) continue
      let date = '', session = ''
      for (const j of dateCols) {
        const d = parseDate(r[j]); if (!d) continue
        date = d
        const s = subRow ? sub[j] : r[j]
        session = /chi[eề]u/i.test(s) ? 'chiều' : /t[oố]i/i.test(s) ? 'tối' : 'sáng'
        break
      }
      if (!date) continue
      const form = cForm >= 0 ? r[cForm] : ''
      const oral = /v[aấ]n đ[aá]p|th[uự]c h[aà]nh/i.test(form)
      const machine = isMachineExam(form)
      // Cán bộ coi thi: cột Coi thi; nếu trống → thi thực hành/vấn đáp lấy cán bộ chấm (coi kiêm chấm, tính 1 lượt);
      // thêm cán bộ giới thiệu đề, phản biện đề (thường cũng là cán bộ coi thi môn đó)
      const val = (j) => (j >= 0 && r[j] && !/^x+$/i.test(r[j]) ? r[j] : '')
      const coiCell = val(cCoi)
      const ktCell = [coiCell, val(cCham)].find((c) => /kh[aả]o th[ií]/i.test(c)) || ''
      const people = [], unmatched = []
      if (ktCell) {
        if (/cntt|c[oô]ng ngh[eệ] th[oô]ng tin|khoa/i.test(ktCell.replace(/ph[oò]ng kh[aả]o th[ií]/i, ''))) people.push(...gv)
        else { info.khaothi++; continue }
      } else {
        const cells = coiCell ? [coiCell] : [oral ? val(cCham) : '', val(cDe), val(cPb)].filter(Boolean)
        for (const cell of cells) {
          for (const tok of cell.split(/[,;/+\n]|\s-\s|\svà\s/i).map((x) => x.trim()).filter(Boolean)) {
            const id = match(tok)
            if (id) { if (!people.includes(id)) people.push(id) } else if (!unmatched.includes(tok)) unmatched.push(tok)
          }
        }
      }
      if (date < today) { info.past++; continue }
      if (machine) { people.length = 0; unmatched.length = 0; info.machine = (info.machine || 0) + 1 }
      rowsOut.push({ date, session, subject, cls: cCls >= 0 ? r[cCls] : '', form, oral, machine, duration: cDur >= 0 ? parseInt(r[cDur], 10) || null : null,
        students: cSV >= 0 ? r[cSV] : '', room: cRoom >= 0 ? r[cRoom] : '', need: cNeed >= 0 ? parseInt(r[cNeed], 10) || 0 : 0, people, unmatched })
    }
  }
  // bỏ trùng giữa các sheet (ưu tiên dòng có phòng / có người)
  const best = {}
  for (const x of rowsOut) {
    const k = [x.date, x.session, normalize(x.subject), normalize(x.cls)].join('|')
    const sc = (y) => (y.room ? 2 : 0) + (y.people.length ? 1 : 0)
    if (!best[k] || sc(x) > sc(best[k])) best[k] = x
  }
  // gộp các lớp thi chung phòng, chung buổi → một phòng thi
  const groups = {}
  for (const x of Object.values(best)) {
    const k = x.room ? [x.date, x.session, normalize(x.room)].join('|') : [x.date, x.session, normalize(x.subject), normalize(x.cls)].join('|')
    const g = (groups[k] ||= { date: x.date, session: x.session, room: x.room, subjects: [], classes: [], forms: [], duration: x.duration, students: [], need: 0, people: [], unmatched: [], oral: false, machine: true })
    g.machine = g.machine && x.machine
    if (!g.subjects.includes(x.subject)) g.subjects.push(x.subject)
    if (x.cls && !g.classes.includes(x.cls)) g.classes.push(x.cls)
    if (x.form && !g.forms.includes(x.form)) g.forms.push(x.form)
    if (x.students) g.students.push(x.students)
    g.need = Math.max(g.need, x.need)
    g.duration = g.duration || x.duration
    g.oral = g.oral || x.oral
    x.people.forEach((p) => { if (!g.people.includes(p)) g.people.push(p) })
    x.unmatched.forEach((p) => { if (!g.unmatched.includes(p)) g.unmatched.push(p) })
  }
  const sessions = Object.values(groups).map((g) => ({ exam_date: g.date, session: g.session, room: g.room, subject: g.subjects.join('; '), cls: g.classes.join(', '),
    form: g.forms.join(', '), duration: g.duration, students: g.students.join(' + '), need: g.machine ? 0 : Math.max(g.need, g.people.length, 2), people: g.people, unmatched: g.unmatched, oral: g.oral, machine: g.machine }))
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date) || ['sáng', 'chiều', 'tối'].indexOf(a.session) - ['sáng', 'chiều', 'tối'].indexOf(b.session))
  return { sessions, info }
}
