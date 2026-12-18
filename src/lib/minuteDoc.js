// Biên bản theo thể thức văn bản hành chính (Nghị định 30/2020/NĐ-CP).
// Một cấu trúc nội dung chung → (1) HTML cho xem/In/PDF, (2) tệp .docx thật cho Word.

const SCHOOL = 'TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG'
const UNITS = {
  khoa: { top: SCHOOL, unit: 'KHOA CÔNG NGHỆ THÔNG TIN', code: 'BB-KCNTT' },
  other: { top: SCHOOL, unit: 'KHOA CÔNG NGHỆ THÔNG TIN', code: 'BB-KCNTT' },
  PPT: { top: 'KHOA CÔNG NGHỆ THÔNG TIN', unit: 'BỘ MÔN PHƯƠNG PHÁP TIN', code: 'BB-BMPPT' },
  HTTT: { top: 'KHOA CÔNG NGHỆ THÔNG TIN', unit: 'BỘ MÔN HỆ THỐNG THÔNG TIN', code: 'BB-BMHTTT' },
  KHMT: { top: 'KHOA CÔNG NGHỆ THÔNG TIN', unit: 'BỘ MÔN KHOA HỌC MÁY TÍNH', code: 'BB-BMKHMT' },
  union: { top: 'CĐ TRƯỜNG ĐH PHẠM VĂN ĐỒNG', unit: 'CĐBP KHOA CÔNG NGHỆ THÔNG TIN', code: 'BB-CĐBP' },
  youth: { top: 'ĐOÀN TRƯỜNG ĐH PHẠM VĂN ĐỒNG', unit: 'LCĐ KHOA CÔNG NGHỆ THÔNG TIN', code: 'BB-LCĐ', youth: true },
}

const two = (n) => String(n).padStart(2, '0')
const hm = (v) => { const d = new Date(v); return `${two(d.getHours())} giờ ${two(d.getMinutes())}` }
const dmy = (v) => { const d = new Date(v); return `ngày ${two(d.getDate())} tháng ${two(d.getMonth() + 1)} năm ${d.getFullYear()}` }
export const cleanTitle = (t) => String(t || '').replace(/^\s*\[Mẫu\]\s*/, '')

// Văn bản nhiều dòng → khối: p (đoạn lùi đầu dòng) | li (mục có ký hiệu, thụt lề treo)
function blocksOf(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return [{ t: 'p', text: '…' }]
  return lines.map((l) => {
    const n = l.match(/^(\d+(?:\.\d+)*[.)]|[a-zđ]\))\s*(.*)$/i)
    if (n) return { t: 'li', mark: n[1], text: n[2] }
    const d = l.match(/^[-–•*+]\s*(.*)$/)
    if (d) return { t: 'li', mark: '–', text: d[1] }
    return { t: 'p', text: l }
  })
}

export function minuteModel(m, people) {
  const u = UNITS[m.scope] || UNITS.khoa
  const isConf = /^hội nghị/i.test(m.meeting_type || '')
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI']
  let n = 0
  const B = []
  const h = (t) => B.push({ t: 'h', text: `${roman[n++]}. ${t}` })
  const p = (text) => B.push({ t: 'p', text })

  p(`Thời gian: bắt đầu lúc ${hm(m.meeting_at)}, ${dmy(m.meeting_at)}.`)
  if (m.location) p(`Địa điểm: ${m.location}.`)
  h('THÀNH PHẦN THAM DỰ')
  p(`Chủ trì: ${m.chair || '…'}.`)
  p(`Thư ký: ${m.secretary || '…'}.`)
  p(`Thành viên có mặt: ${people.length} người, gồm:`)
  B.push({ t: 'people', list: people })
  if (m.guests) p(`Khách mời: ${m.guests}.`)
  p(`Vắng mặt: ${m.absent || 'không'}.`)
  if (m.agenda) { h('NỘI DUNG CHƯƠNG TRÌNH'); B.push(...blocksOf(m.agenda)) }
  h(isConf ? 'DIỄN BIẾN HỘI NGHỊ' : 'DIỄN BIẾN CUỘC HỌP')
  B.push(...blocksOf(m.content))
  if (m.conclusions) { h('KẾT LUẬN'); B.push(...blocksOf(m.conclusions)) }
  B.push({ t: 'p', gap: true, text: `${isConf ? 'Hội nghị' : 'Cuộc họp'} kết thúc lúc ${m.ended_at ? hm(m.ended_at) : '…'} cùng ngày. Biên bản đã được thông qua trước các thành viên dự họp và thống nhất nội dung.` })

  return {
    unit: u,
    place: `Quảng Ngãi, ${dmy(m.meeting_at)}`,
    number: m.number ? `Số: ${m.number}` : `Số:        /${u.code}`,
    subject: cleanTitle(m.title),
    blocks: B,
    sign: [{ role: 'THƯ KÝ', name: m.secretary || '' }, { role: 'CHỦ TRÌ', name: m.chair || '' }],
  }
}

/* ---------------- HTML (xem, In / Lưu PDF) ---------------- */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const CSS = `
@page { size: A4; margin: 2cm 1.5cm 2cm 3cm; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "Times New Roman", Times, serif; font-size: 14pt; line-height: 1.3; color: #000; }
.page { width: 16.5cm; max-width: 100%; margin: 0 auto; }
table { border-collapse: collapse; }
td { vertical-align: top; padding: 0; }
.hd { width: calc(100% + 1.1cm); margin-left: -0.55cm; table-layout: fixed; }
.hd td { text-align: center; white-space: nowrap; line-height: 1.25; }
.hd .c1 { width: 45%; } .hd .c2 { width: 55%; }
.hd .top { font-size: 12pt; }
.hd .unit { font-size: 12pt; font-weight: bold; }
.hd .qh { font-size: 12pt; font-weight: bold; }
.hd .tn { font-size: 13pt; font-weight: bold; }
.hd .bar { display: inline-block; border-top: 1px solid #000; height: 0; margin-top: 2pt; vertical-align: top; }
.hd .no { font-size: 13pt; padding-top: 8pt; }
.hd .place { font-size: 13.5pt; font-style: italic; padding-top: 8pt; }
.title { text-align: center; font-weight: bold; font-size: 14pt; margin: 20pt 0 0; }
.subj { text-align: center; font-weight: bold; font-size: 14pt; margin: 0 0 12pt; }
p { margin: 0 0 6pt; text-align: justify; text-indent: 1cm; }
p.li { text-indent: -0.75cm; padding-left: 1.75cm; }
p.li .mk { display: inline-block; width: 0.75cm; text-indent: 0; }
p.gap { margin-top: 10pt; }
h5 { font-size: 14pt; font-weight: bold; margin: 10pt 0 4pt; text-indent: 1cm; page-break-after: avoid; }
.ppl { width: calc(100% - 1cm); margin: 0 0 6pt 1cm; table-layout: fixed; }
.ppl td { width: 50%; padding: 0 0 2pt; }
.sg { width: 100%; margin-top: 16pt; page-break-inside: avoid; table-layout: fixed; }
.sg td { width: 50%; text-align: center; }
.sg .r { font-weight: bold; } .sg .hint { font-style: italic; font-size: 13pt; }
.sg .n { font-weight: bold; padding-top: 72pt; }
@media screen { body { padding: 1.5cm 1cm; } }
@media screen and (max-width: 640px) { body { padding: 14px 10px; font-size: 12pt; } .hd td { white-space: normal; } .page { width: auto; } }
`

export function minuteDocument(m, people) {
  const d = minuteModel(m, people)
  const u = d.unit
  const right = u.youth
    ? `<div class="qh" style="font-size:13.5pt">ĐOÀN TNCS HỒ CHÍ MINH</div><div>***</div>`
    : `<div class="qh">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div><div class="tn">Độc lập – Tự do – Hạnh phúc</div><div class="bar" style="width:5.2cm"></div>`
  const head = `<table class="hd"><tr>
<td class="c1"><div class="top">${esc(u.top)}</div><div class="unit">${esc(u.unit)}</div><div class="bar" style="width:3cm"></div></td>
<td class="c2">${right}</td></tr>
<tr><td class="no">${esc(d.number).replace(/ {2,}/g, (s) => '&nbsp;'.repeat(s.length))}</td><td class="place">${esc(d.place)}</td></tr></table>`
  const body = d.blocks.map((b) => {
    if (b.t === 'h') return `<h5>${esc(b.text)}</h5>`
    if (b.t === 'li') return `<p class="li"><span class="mk">${esc(b.mark)}</span>${esc(b.text)}</p>`
    if (b.t === 'people') {
      if (!b.list.length) return ''
      const rows = []
      for (let i = 0; i < b.list.length; i += 2) rows.push(`<tr><td>${i + 1}. ${esc(b.list[i])}</td><td>${b.list[i + 1] ? `${i + 2}. ${esc(b.list[i + 1])}` : ''}</td></tr>`)
      return `<table class="ppl">${rows.join('')}</table>`
    }
    return `<p${b.gap ? ' class="gap"' : ''}>${esc(b.text)}</p>`
  }).join('\n')
  const sign = `<table class="sg"><tr>${d.sign.map((s) => `<td class="r">${s.role}</td>`).join('')}</tr>
<tr>${d.sign.map(() => '<td class="hint">(Ký, ghi rõ họ tên)</td>').join('')}</tr>
<tr>${d.sign.map((s) => `<td class="n">${esc(s.name)}</td>`).join('')}</tr></table>`
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Biên bản – ${esc(d.subject)}</title><style>${CSS}</style></head>
<body><div class="page">${head}<div class="title">BIÊN BẢN</div><div class="subj">${esc(d.subject)}</div>${body}${sign}</div></body></html>`
}

/* ---------------- Word (.docx thật) ---------------- */
export async function minuteDocx(m, people) {
  const X = await import('docx')
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, TableLayoutType } = X
  const d = minuteModel(m, people)
  const u = d.unit
  const cm = (v) => Math.round(v * 567) // twip
  const FONT = 'Times New Roman'
  const R = (text, o = {}) => new TextRun({ text, font: FONT, size: Math.round((o.pt || 14) * 2), bold: o.b, italics: o.i, underline: o.u ? {} : undefined })
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const noB = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }
  const cell = (children, w) => new TableCell({ children, width: { size: w, type: WidthType.DXA }, borders: noB, margins: { top: 0, bottom: 0, left: 40, right: 40 } })
  const C = (runs, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before || 0, after: o.after || 0, line: 264 }, children: runs, border: o.border })
  const W = cm(16.5), HW = cm(17.6), W1 = cm(8), W2 = HW - W1
  // gạch dưới ngắn ở giữa ô: đoạn rỗng có viền dưới, thu hẹp bằng lề trái/phải
  const midRule = (w, total) => new Paragraph({
    spacing: { before: 0, after: 0, line: 100, lineRule: 'exact' },
    indent: { left: Math.round((total - w) / 2), right: Math.round((total - w) / 2) },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 1 } },
    children: [R('', { pt: 4 })],
  })
  const leftCell = [C([R(u.top, { pt: 12 })]), C([R(u.unit, { pt: 12, b: true })]), midRule(cm(3), W1 - 80)]
  const rightCell = u.youth
    ? [C([R('ĐOÀN TNCS HỒ CHÍ MINH', { pt: 13.5, b: true })]), C([R('***', { pt: 13 })])]
    : [C([R('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { pt: 12, b: true })]), C([R('Độc lập – Tự do – Hạnh phúc', { pt: 13, b: true })]), midRule(cm(5.2), W2 - 80)]
  const header = new Table({
    width: { size: HW, type: WidthType.DXA }, indent: { size: -cm(0.55), type: WidthType.DXA }, layout: TableLayoutType.FIXED, borders: noB, columnWidths: [W1, W2],
    rows: [
      new TableRow({ children: [cell(leftCell, W1), cell(rightCell, W2)] }),
      new TableRow({ children: [cell([C([R(d.number, { pt: 13 })], { before: 120 })], W1), cell([C([R(d.place, { pt: 13.5, i: true })], { before: 120 })], W2)] }),
    ],
  })

  const body = []
  body.push(C([R('BIÊN BẢN', { b: true })], { before: 400 }))
  body.push(C([R(d.subject, { b: true })], { after: 240 }))
  const P = (runs, o = {}) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { before: o.before || 0, after: 120, line: 288 }, indent: o.indent || { firstLine: cm(1) }, keepNext: o.keepNext, children: runs })
  for (const b of d.blocks) {
    if (b.t === 'h') body.push(P([R(b.text, { b: true })], { before: 120, keepNext: true }))
    else if (b.t === 'li') body.push(P([R(b.mark + '\t'), R(b.text)], { indent: { left: cm(1.75), hanging: cm(0.75) } }))
    else if (b.t === 'people' && b.list.length) {
      const cw = (W - cm(1)) / 2
      const rows = []
      for (let i = 0; i < b.list.length; i += 2) {
        const pc = (t) => cell([new Paragraph({ spacing: { after: 40, line: 264 }, children: [R(t)] })], cw)
        rows.push(new TableRow({ cantSplit: true, children: [pc(`${i + 1}. ${b.list[i]}`), pc(b.list[i + 1] ? `${i + 2}. ${b.list[i + 1]}` : '')] }))
      }
      body.push(new Table({ width: { size: W - cm(1), type: WidthType.DXA }, indent: { size: cm(1), type: WidthType.DXA }, layout: TableLayoutType.FIXED, borders: noB, columnWidths: [cw, cw], rows }))
      body.push(new Paragraph({ spacing: { after: 60 }, children: [R('', { pt: 6 })] }))
    } else if (b.t === 'p') body.push(P([R(b.text)], { before: b.gap ? 120 : 0 }))
  }
  const half = W / 2
  const sc = (lines) => cell(lines, half)
  body.push(new Paragraph({ spacing: { after: 120 }, keepNext: true, children: [] }))
  body.push(new Table({
    width: { size: W, type: WidthType.DXA }, layout: TableLayoutType.FIXED, borders: noB, columnWidths: [half, half],
    rows: [new TableRow({ cantSplit: true, children: d.sign.map((s) => sc([
      C([R(s.role, { b: true })]),
      C([R('(Ký, ghi rõ họ tên)', { pt: 13, i: true })]),
      C([R('')]), C([R('')]), C([R('')]), C([R('')]),
      C([R(s.name, { b: true })]),
    ])) })],
  }))

  const doc = new Document({
    creator: 'Quản lý công việc nội bộ Khoa CNTT', title: `Biên bản – ${d.subject}`,
    styles: { default: { document: { run: { font: FONT, size: 28 } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: cm(2), bottom: cm(2), left: cm(3), right: cm(1.5) } } }, children: [header, ...body] }],
  })
  return Packer.toBlob(doc)
}
