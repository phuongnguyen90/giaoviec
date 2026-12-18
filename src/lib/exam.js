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

export async function parseExamFile(file, profiles, pdfRows) {
  const match = buildMatcher(profiles)
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true })
    let best = { slots: [] }
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, dateNF: 'dd/mm/yyyy', defval: '' })
      const res = fromRows(rows, match)
      if (res.slots.length > best.slots.length) best = res
    }
    return best.slots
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
