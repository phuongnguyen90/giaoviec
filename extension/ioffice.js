// Gắn nút "Giao việc" vào hệ thống quản lý văn bản (VNPT iOffice):
//  - danh sách văn bản: mỗi dòng có nút, tự lấy Trích yếu, Số ký hiệu, Ngày, Đơn vị ban hành, Hình thức và tệp đính kèm
//  - trang xem văn bản: nút nổi góc phải (lấy đoạn đang bôi đen hoặc tiêu đề trang + tệp đính kèm)
(() => {
  const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim()
  const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim()
  const isoDate = (s) => { const m = (s || '').match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '' }

  const COLS = {
    summary: /^trich yeu/, number: /^so ky hieu|^so hieu|^ky hieu/, doc_type: /^hinh thuc|^loai van ban/,
    issued: /^ngay van ban|^ngay ban hanh|^ngay ky/, issuer: /^don vi ban hanh|^co quan ban hanh|^noi ban hanh/, files: /^files?$|^tep|^dinh kem/,
  }

  // ----- lấy tệp đính kèm (dùng phiên đăng nhập hiện tại) -----
  function fileLinks(root) {
    const out = []
    root.querySelectorAll('a[href], [onclick]').forEach((a) => {
      let u = a.getAttribute('href') || ''
      if (!u || u === '#' || /^javascript/i.test(u)) {
        const m = (a.getAttribute('onclick') || u).match(/['"]([^'"]*(?:download|file|\.pdf|\.docx?)[^'"]*)['"]/i)
        u = m ? m[1] : ''
      }
      if (!u) return
      try { u = new URL(u, location.href).href } catch { return }
      if (/^https?:/.test(u) && !out.includes(u)) out.push(u)
    })
    // ưu tiên link tải tệp, PDF trước
    return out.sort((a, b) => Number(/\.pdf|pdf/i.test(b)) - Number(/\.pdf|pdf/i.test(a)))
  }
  async function grab(url) {
    try {
      const r = await fetch(url, { credentials: 'include' })
      if (!r.ok) return null
      const type = (r.headers.get('content-type') || '').split(';')[0]
      if (/text\/html/.test(type)) return null
      const blob = await r.blob()
      if (blob.size > 15 * 1024 * 1024 || blob.size < 200) return null
      let name = ''
      const cd = r.headers.get('content-disposition') || ''
      const m = cd.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i)
      if (m) name = decodeURIComponent(m[1] || m[2])
      if (!name) name = decodeURIComponent(url.split('?')[0].split('/').pop() || 'van-ban')
      if (!/\.\w{2,4}$/.test(name)) name += /pdf/.test(type) ? '.pdf' : /word|msword/.test(type) ? '.doc' : ''
      const buf = new Uint8Array(await blob.arrayBuffer())
      let bin = ''
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
      return { name, type: type || 'application/octet-stream', b64: btoa(bin) }
    } catch { return null }
  }

  async function send(kind, meta, links, btn) {
    const old = btn?.textContent
    if (btn) { btn.disabled = true; btn.textContent = 'Đang lấy văn bản…' }
    let file = null
    for (const u of links.slice(0, 4)) { file = await grab(u); if (file) break }
    await chrome.runtime.sendMessage({ type: 'send', payload: { kind, meta, file, from: location.href } })
    if (btn) { btn.textContent = file ? '✓ Đã gửi kèm tệp' : '✓ Đã gửi (không lấy được tệp)'; setTimeout(() => { btn.disabled = false; btn.textContent = old }, 2500) }
  }

  // ----- menu chọn cách triển khai -----
  let menu
  function openMenu(anchor, getData) {
    menu?.remove()
    menu = document.createElement('div')
    menu.className = 'gvx-menu'
    menu.innerHTML = `
      <button data-k="kem-van-ban"><b>📎 Giao việc kèm văn bản</b><span>Tạo việc, tự lấy hạn và người liên quan</span></button>
      <button data-k="thong-bao"><b>📢 Văn bản thông báo</b><span>Gửi để biết / bắt buộc đọc</span></button>
      <button data-k="nhac-lich"><b>🗓 Nhắc lịch coi thi</b><span>Lịch thi, phiếu điều động</span></button>`
    document.body.appendChild(menu)
    const r = anchor.getBoundingClientRect()
    menu.style.top = `${window.scrollY + r.bottom + 4}px`
    menu.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + innerWidth - 300))}px`
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]'); if (!b) return
      const { meta, links } = getData()
      menu.remove(); menu = null
      send(b.dataset.k, meta, links, anchor)
    })
    setTimeout(() => document.addEventListener('click', function off(e) { if (menu && !menu.contains(e.target) && e.target !== anchor) { menu.remove(); menu = null; document.removeEventListener('click', off) } }), 0)
  }

  // ----- danh sách văn bản -----
  function scanTables() {
    document.querySelectorAll('table').forEach((tb) => {
      const head = [...tb.querySelectorAll('thead th, tr:first-child th')].map((th) => norm(txt(th)))
      if (!head.some((h) => COLS.summary.test(h))) return
      const idx = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))]))
      tb.querySelectorAll('tbody tr').forEach((tr) => {
        if (tr.dataset.gvx) return
        const td = tr.children
        if (!td[idx.summary]) return
        tr.dataset.gvx = '1'
        const btn = document.createElement('button')
        btn.type = 'button'; btn.className = 'gvx-btn'; btn.textContent = 'Giao việc ▸'
        btn.title = 'Đưa văn bản này sang hệ thống Quản lý công việc Khoa CNTT'
        btn.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation()
          openMenu(btn, () => ({
            meta: {
              summary: txt(td[idx.summary]).replace(/Giao việc ▸.*$/, '').trim(),
              number: idx.number >= 0 ? txt(td[idx.number]) : '',
              doc_type: idx.doc_type >= 0 ? txt(td[idx.doc_type]) : '',
              issued_date: idx.issued >= 0 ? isoDate(txt(td[idx.issued])) : '',
              issuer: idx.issuer >= 0 ? txt(td[idx.issuer]) : '',
            },
            links: fileLinks(idx.files >= 0 && td[idx.files] ? td[idx.files] : tr),
          }))
        })
        td[idx.summary].appendChild(btn)
      })
    })
  }

  // ----- trang xem chi tiết văn bản: nút nổi -----
  function floating() {
    if (window.top !== window || document.querySelector('.gvx-fab')) return
    const fab = document.createElement('button')
    fab.className = 'gvx-fab'; fab.type = 'button'; fab.innerHTML = '✓ Giao việc'
    fab.title = 'Bôi đen trích yếu (hoặc để trống) rồi bấm để giao việc từ văn bản đang xem'
    fab.addEventListener('click', (e) => {
      e.stopPropagation()
      openMenu(fab, () => {
        const sel = String(window.getSelection() || '').trim()
        const label = (re) => { // tìm ô giá trị cạnh nhãn "Trích yếu:", "Số ký hiệu:"…
          for (const el of document.querySelectorAll('td, th, label, span, div, b, strong')) {
            if (el.children.length > 2) continue
            const t = norm(txt(el)).replace(/:$/, '')
            if (re.test(t) && t.length < 30) {
              const v = el.nextElementSibling || el.parentElement?.nextElementSibling
              const val = txt(v)
              if (val && val.length < 600) return val
            }
          }
          return ''
        }
        return {
          meta: {
            summary: sel || label(COLS.summary) || document.title,
            number: label(COLS.number), doc_type: label(COLS.doc_type),
            issued_date: isoDate(label(COLS.issued)), issuer: label(COLS.issuer),
          },
          links: fileLinks(document.body).filter((u) => /download|file|\.pdf|\.docx?|tai-?lieu|dinhkem/i.test(u)),
        }
      })
    })
    document.body.appendChild(fab)
  }

  scanTables(); floating()
  new MutationObserver(() => { clearTimeout(window.__gvxT); window.__gvxT = setTimeout(scanTables, 300) }).observe(document.body, { childList: true, subtree: true })
})()
