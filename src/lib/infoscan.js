// Thông tin triển khai từ ảnh chụp (lịch thi, tin nhắn Zalo…) hoặc chữ dán vào:
// nhận diện chữ ngay trên trình duyệt, rồi gợi ý nội dung, hạn, người liên quan.
import { normalize } from './utils'
import { buildMatcher, parseExamText } from './exam'
import { parseDeadline } from './pdfmeta'

let workerP
export async function ocrImage(file, onProgress) {
  if (!workerP) {
    workerP = import('tesseract.js').then(async ({ createWorker }) => {
      // Bộ đọc + dữ liệu tiếng Việt lưu sẵn trên chính trang web (không phụ thuộc máy chủ ngoài)
      const w = await createWorker('vie', 1, {
        workerPath: '/ocr/worker.min.js', corePath: '/ocr/core', langPath: '/ocr', gzip: true,
        logger: (m) => { if (m.status === 'recognizing text' && workerP.onProgress) workerP.onProgress(m.progress) },
      })
      // PSM 4: đọc theo cột/dòng — hợp với bảng lịch thi và tin nhắn
      await w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1' })
      return w
    })
  }
  workerP.onProgress = onProgress
  const w = await workerP
  const { data } = await w.recognize(await enlarge(file))
  return data.text || ''
}

// Ảnh chụp màn hình chữ nhỏ: phóng to ×2, chuyển xám để đọc chính xác hơn
async function enlarge(file) {
  try {
    const bmp = await createImageBitmap(file)
    const k = bmp.width < 1600 ? 2 : 1
    const c = document.createElement('canvas')
    c.width = bmp.width * k; c.height = bmp.height * k
    const g = c.getContext('2d')
    g.filter = 'grayscale(1)'; g.imageSmoothingQuality = 'high'
    g.drawImage(bmp, 0, 0, c.width, c.height)
    return c
  } catch { return file }
}

const HONOR = /(?:@|\b(?:thầy|thây|thấy|thay|cô|cố|co|anh|chị|chi|em|gv|ts|ths|pgs|đ\/c|đồng chí)\s+)([A-ZÀ-Ỹ][\p{L}]+(?:\s+[A-ZÀ-Ỹ][\p{L}]+){0,2})/gu
const NOISE = /^(\d{1,2}[:h.]?\d{2}|đã xem|đã nhận|hôm nay|hôm qua|trả lời|chuyển tiếp|tin nhắn|zalo|\W*)$/i

// Gợi ý người liên quan: họ tên đầy đủ / 2 chữ cuối (khi duy nhất) / "thầy Bảo", "cô Phương", "@Hoàng Phương" (khi duy nhất)
export function suggestPeople(text, profiles) {
  const ids = new Set(buildMatcher(profiles)(text))
  const words = (p) => normalize(p.full_name).replace(/[^a-z ]/g, ' ').trim().split(/\s+/)
  for (const m of text.matchAll(HONOR)) {
    const q = normalize(m[1]).split(/\s+/)
    const hit = profiles.filter((p) => { const w = words(p); return q.length <= w.length && q.every((x, i) => w[w.length - q.length + i] === x) })
    if (hit.length === 1) ids.add(hit[0].id)
  }
  return [...ids]
}

// Bảng chụp: một hàng có thể bị ngắt xuống dòng → nối phần sau (không có ngày) vào hàng có ngày
const HAS_DATE = /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/
function mergeRows(lines) {
  const out = []
  for (const l of lines) {
    const prev = out[out.length - 1]
    if (prev && HAS_DATE.test(prev) && !HAS_DATE.test(l) && !/ng[aà]y|cán bộ|học phần/i.test(l)) out[out.length - 1] = prev.replace(/\s*\|?\s*$/, '') + ' | ' + l.replace(/^\s*\|/, '')
    else out.push(l)
  }
  return out
}

export function analyzeInfo(text, profiles, forceExam = false) {
  const raw = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').replace(/^['"`‘’]+/, '').trim()).filter((l) => l.length > 1 && !NOISE.test(l))
  // ảnh chụp tin nhắn: một câu bị ngắt thành nhiều dòng → nối lại khi dòng sau viết thường
  const lines = []
  for (const l of raw) {
    const prev = lines[lines.length - 1]
    if (prev && !/[.!?:]$/.test(prev) && /^[a-zà-ỹđ0-9(]/.test(l)) lines[lines.length - 1] = prev + ' ' + l
    else lines.push(l)
  }
  const examLike = forceExam || /coi thi|lịch thi|cbct|giám thị|phòng thi/i.test(text)
  const slots = examLike ? parseExamText(mergeRows(raw), profiles) : []
  const people = suggestPeople(text, profiles)
  // Nội dung chính: dòng có từ khoá triển khai, nếu không thì dòng đủ dài đầu tiên
  const prose = lines.filter((l) => (l.match(/\|/g) || []).length < 2)
  const key = prose.find((l) => /thông báo|đề nghị|nhờ|kính gửi|lịch|họp|nộp|triển khai|yêu cầu|nhắc/i.test(l) && l.split(' ').length >= 4)
  const first = key || prose.find((l) => l.split(' ').length >= 4) || (examLike ? 'Lịch coi thi' : prose[0] || '')
  const title = first === first.toUpperCase()
  let summary = title ? first.toLocaleLowerCase('vi').replace(/\bkỳ i\b/g, 'kỳ I').replace(/\bkỳ ii\b/g, 'kỳ II') : first.replace(/^(kính gửi|thông báo)\s*:?\s*/i, '')
  if (!title && summary.length < 50) { const nx = prose[prose.indexOf(first) + 1]; if (nx && nx.split(' ').length >= 3) summary += ' ' + nx }
  summary = summary.slice(0, 160)
  summary = summary.charAt(0).toLocaleUpperCase('vi') + summary.slice(1)
  return { summary, people, slots, examLike, deadline: parseDeadline(lines.join('\n')) }
}
