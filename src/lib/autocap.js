// Tự viết hoa chữ cái đầu câu cho mọi ô nhập văn bản (khi rời ô),
// đồng thời bật chế độ viết hoa đầu câu của bàn phím điện thoại.
// Bỏ qua: email, mật khẩu, liên kết, ô tìm kiếm, ô số/ngày và ô có class "no-cap".

export function capSentences(s) {
  if (!s) return s
  return s.replace(/(^\s*|[.!?…]\s+|\n\s*(?:[-–•*+]|\d+[.)])?\s*)(\p{Ll})/gu, (m, pre, ch) => pre + ch.toLocaleUpperCase('vi'))
}

function eligible(el) {
  if (!el || el.classList?.contains('no-cap') || el.readOnly || el.disabled) return false
  if (el.tagName === 'TEXTAREA') return true
  if (el.tagName !== 'INPUT') return false
  const t = (el.getAttribute('type') || 'text').toLowerCase()
  if (t !== 'text') return false
  if (el.classList.contains('search') || /tìm|link|liên kết|email|http/i.test(el.placeholder || '')) return false
  return true
}

// Gán giá trị để React nhận biết thay đổi
function setNative(el, v) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

export function installAutoCap() {
  document.addEventListener('focusin', (e) => {
    if (eligible(e.target)) e.target.setAttribute('autocapitalize', 'sentences')
  })
  document.addEventListener('focusout', (e) => {
    const el = e.target
    if (!eligible(el) || /^(https?:|www\.)/i.test(el.value)) return
    const v = capSentences(el.value)
    if (v !== el.value) setNative(el, v)
  })
}
