// Đọc nhanh trang đầu của văn bản hành chính (PDF có lớp chữ) để điền sẵn thông tin.
// PDF scan (ảnh) không có lớp chữ: chỉ lấy được tên tệp, người dùng tự điền.

export const DOC_TYPES = ['Công văn', 'Quyết định', 'Kế hoạch', 'Thông báo', 'Hướng dẫn', 'Giấy mời', 'Báo cáo',
  'Tờ trình', 'Chỉ thị', 'Nghị quyết', 'Quy định', 'Quy chế', 'Chương trình', 'Biên bản', 'Thông tư', 'Nghị định', 'Khác']

let pdfjsPromise
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default
      return lib
    })
  }
  return pdfjsPromise
}

// Ghép các mẩu chữ thành dòng; khoảng trống lớn giữa hai mẩu => tách cột
async function pageLines(page, keepRow = false) {
  const tc = await page.getTextContent()
  const rows = new Map()
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue
    const y = Math.round(it.transform[5] / 3) * 3
    const x = it.transform[4]
    if (!rows.has(y)) rows.set(y, [])
    rows.get(y).push({ x, w: it.width || 0, s: it.str })
  }
  const out = []
  for (const y of [...rows.keys()].sort((a, b) => b - a)) {
    const items = rows.get(y).sort((a, b) => a.x - b.x)
    let segs = [[items[0]]]
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1]
      const gap = items[i].x - (prev.x + prev.w)
      if (gap > 40) segs.push([items[i]]); else segs[segs.length - 1].push(items[i])
    }
    if (keepRow) out.push(segs.map((seg) => seg.map((s) => s.s).join(' ')).join(' | ').replace(/\s+/g, ' ').trim())
    else for (const seg of segs) out.push(seg.map((s) => s.s).join(' ').replace(/\s+/g, ' ').trim())
  }
  return out.filter(Boolean)
}

const isUpper = (s) => s === s.toUpperCase() && /[A-ZÀ-Ỹ]/.test(s)

export function parseMeta(lines, fileName = '') {
  const text = lines.join('\n')
  const meta = { doc_type: '', number: '', issued_date: '', issuer: '', summary: '' }

  const num = text.match(/Số\s*[:.]?\s*([0-9]{1,6}\s*[/-]\s*[^\s,;]*)/i)
  if (num) meta.number = num[1].replace(/\s+/g, '').replace(/[.,;]+$/, '')

  const d = text.match(/ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i)
  if (d) meta.issued_date = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`

  // Loại văn bản: dòng in hoa trùng tên loại
  let typeIdx = -1
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    const l = lines[i].trim()
    const hit = DOC_TYPES.find((t) => l.toUpperCase() === t.toUpperCase() || l.toUpperCase().startsWith(t.toUpperCase() + ' '))
    if (hit && isUpper(l)) { meta.doc_type = hit; typeIdx = i; break }
  }

  // Trích yếu: sau tên loại, hoặc dòng V/v
  if (typeIdx >= 0) {
    const tail = lines[typeIdx].slice(meta.doc_type.length).trim()
    const parts = tail ? [tail] : []
    for (let i = typeIdx + 1; i < Math.min(lines.length, typeIdx + 4); i++) {
      const l = lines[i]
      if (/^(Căn cứ|Kính gửi|HIỆU TRƯỞNG|GIÁM ĐỐC|TRƯỞNG|Thực hiện|Theo|Đề nghị|Nhằm|Để|Nay|Hiện nay|Trên cơ sở|Ban Chủ nhiệm|Lãnh đạo)/i.test(l) || /^-+$/.test(l)) break
      if (parts.length && /[.:]$/.test(l)) break
      parts.push(l)
      if (parts.join(' ').length > 160) break
    }
    meta.summary = parts.join(' ').replace(/^(Về việc|V\/v)\s*:?\s*/i, '')
  }
  if (!meta.summary) {
    const vv = lines.find((l) => /^V\/v|^Về việc/i.test(l))
    if (vv) {
      const i = lines.indexOf(vv)
      meta.summary = (vv + ' ' + (lines[i + 1] && !/Kính gửi/i.test(lines[i + 1]) ? lines[i + 1] : '')).replace(/^(V\/v|Về việc)\s*:?\s*/i, '').trim()
      if (!meta.doc_type) meta.doc_type = 'Công văn'
    }
  }

  // Cơ quan ban hành: dòng in hoa ở đầu trang, bỏ quốc hiệu
  const head = []
  for (const l of lines.slice(0, 12)) {
    if (/^Số\s*[:.]/i.test(l) || /ngày\s*\d/i.test(l) || DOC_TYPES.some((t) => l.toUpperCase().startsWith(t.toUpperCase()))) break
    const s = l.split(/CỘNG HÒA|CỘNG HOÀ|Độc lập/i)[0].trim()
    if (s && isUpper(s) && !/^-+$/.test(s) && s.length > 3) head.push(s)
  }
  meta.issuer = head.slice(-1)[0] || ''
  if (head.length > 1 && head[head.length - 1].length < 12) meta.issuer = head.slice(-2).join(' ')

  if (!meta.summary) meta.summary = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  meta.summary = meta.summary.replace(/\s+/g, ' ').slice(0, 400)
  meta.summary = meta.summary.charAt(0).toLocaleUpperCase('vi') + meta.summary.slice(1)
  meta.excerpt = text.slice(0, 2500)
  meta.deadline = parseDeadline(text, meta.issued_date)
  return meta
}

// Tìm hạn xử lý trong nội dung: "trước 17h00 ngày 25/12/2026", "chậm nhất ngày 20 tháng 12 năm 2026",
// "hạn nộp: 30/12/2026", giấy mời "Thời gian: 14 giờ 00, ngày 22/12/2026". Trả về { date, time, quote } hoặc null.
const DATE_RE = String.raw`(?:ngày\s*)?(\d{1,2})\s*(?:[/.-]|\s+tháng\s+)\s*(\d{1,2})(?:\s*(?:[/.-]|\s+năm\s+)\s*(\d{4}))?`
const TIME_RE = String.raw`(\d{1,2})\s*(?:giờ|g|h|:)\s*(\d{2})?(?:\s*phút)?`
const KEY_RE = String.raw`(?:trước|chậm nhất|hạn chót|hạn cuối|thời hạn|hạn nộp|hạn gửi|hạn hoàn thành|không quá|không muộn hơn|đến hết|kết thúc|thời gian)`
export function parseDeadline(text, issued = '') {
  const flat = text.replace(/\s+/g, ' ')
  const re = new RegExp(`${KEY_RE}\\s*(?:là|vào|:|,|lúc|trong)?[^.;]{0,30}?(?:${TIME_RE}[^.;\\d]{0,12})?${DATE_RE}(?:[^.;\\d]{0,8}?(?:lúc\\s*)?${TIME_RE})?`, 'gi')
  const out = []
  for (const m of flat.matchAll(re)) {
    const [, h1, mi1, dd, mm, yy, h2, mi2] = m
    const d = +dd, mo = +mm
    if (d < 1 || d > 31 || mo < 1 || mo > 12) continue
    const y = yy ? +yy : (issued ? +issued.slice(0, 4) : new Date().getFullYear())
    const date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (issued && date < issued) continue
    const h = h1 ?? h2, mi = h1 != null ? mi1 : mi2
    const time = h != null && +h <= 23 ? `${String(+h).padStart(2, '0')}:${(mi || '00').padStart(2, '0')}` : ''
    out.push({ date, time, quote: m[0].trim().slice(0, 90), meeting: /^thời gian/i.test(m[0]) })
  }
  if (!out.length) return null
  return out.find((x) => !x.meeting) || out[0]
}

// Word (.docx): lấy chữ trong document.xml để điền sẵn giống PDF
export async function extractDocxMeta(file) {
  try {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    let xml = await zip.file('word/document.xml').async('string')
    // mỗi hàng bảng → một dòng, các ô cách nhau bằng tab (để đọc được bảng phân công)
    const cellText = (c) => [...c.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join('')
    xml = xml.replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, (tr) => `<w:p><w:r><w:t>${tr.split(/<\/w:tc>/).slice(0, -1).map((c) => c.split(/<\/w:p>/).map(cellText).filter(Boolean).join(' ')).join('\t')}</w:t></w:r></w:p>`)
    const lines = xml.split(/<\/w:p>/).map((p) => [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join('')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim()).filter(Boolean)
    // phần đầu dạng bảng 2 cột: tách quốc hiệu khỏi tên cơ quan
    return { ...parseMeta(lines, file.name), text: lines.join('\n'), scanned: false }
  } catch {
    return { ...parseMeta([], file.name), scanned: true }
  }
}

// Word đời cũ (.doc): nhờ máy chủ đọc chữ (giữ nguyên tab giữa các ô bảng)
export async function extractDocMeta(file, token) {
  try {
    const buf = new Uint8Array(await file.arrayBuffer())
    let bin = ''
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    const r = await fetch('/api/doc-text', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data: btoa(bin) }) })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error)
    const text = j.text || ''
    const lines = text.split(/\n/).map((l) => l.replace(/[ \u00a0]+/g, ' ').trim()).filter(Boolean)
    return { ...parseMeta(lines.map((l) => l.replace(/\t+/g, ' ').trim()), file.name), text, scanned: false }
  } catch {
    return { ...parseMeta([], file.name), scanned: true }
  }
}

export async function extractPdfMeta(file) {
  try {
    const pdfjs = await loadPdfjs()
    const buf = await file.arrayBuffer()
    const doc = await pdfjs.getDocument({ data: buf }).promise
    const lines = []
    for (let p = 1; p <= Math.min(doc.numPages, 3); p++) lines.push(...(await pageLines(await doc.getPage(p))))
    const meta = parseMeta(lines, file.name)
    meta.pages = doc.numPages
    meta.scanned = lines.join('').length < 40
    return meta
  } catch {
    return { ...parseMeta([], file.name), scanned: true }
  }
}

export async function sha256(file) {
  const buf = await file.arrayBuffer()
  const h = await crypto.subtle.digest('SHA-256', buf)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Toàn bộ các dòng (giữ nguyên hàng của bảng) — dùng cho lịch coi thi dạng PDF
export async function extractPdfRows(file, maxPages = 40) {
  const pdfjs = await loadPdfjs()
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const rows = []
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) rows.push(...(await pageLines(await doc.getPage(p), true)))
  return rows.map((r) => r.split(' | '))
}
