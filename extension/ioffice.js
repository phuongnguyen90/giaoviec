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
        const m = (a.getAttribute('onclick') || u).match(/['"]((?:https?:\/\/|\/|\.\.?\/)?[^'"\s]*(?:download|file|tep|dinhkem|attach|view|xem|\.pdf|\.docx?)[^'"\s]*)['"]/i)
        u = m ? m[1] : ''
      }
      if (!u) return
      try { u = new URL(u, location.href).href } catch { return }
      if (/^https?:/.test(u) && !out.includes(u)) out.push(u)
    })
    // ưu tiên link tải tệp, PDF trước
    return out.sort((a, b) => Number(/\.pdf|pdf/i.test(b)) - Number(/\.pdf|pdf/i.test(a)))
  }
  async function grab(url, depth = 0) {
    try {
      const r = await fetch(url, { credentials: 'include' })
      if (!r.ok) return null
      const type = (r.headers.get('content-type') || '').split(';')[0]
      if (/text\/html/.test(type)) {
        // trang xem tệp: tìm tệp nhúng (iframe/embed/object) hoặc link tải bên trong
        if (depth > 0) return null
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html')
        const cand = [...doc.querySelectorAll('iframe[src], embed[src], object[data], a[href]')]
          .map((e) => e.getAttribute('src') || e.getAttribute('data') || e.getAttribute('href'))
          .filter((u) => u && /download|file|\.pdf|\.docx?|viewer|pdf/i.test(u))
          .map((u) => { const q = u.match(/[?&]file=([^&]+)/); return new URL(q ? decodeURIComponent(q[1]) : u, url).href })
        for (const u of cand.slice(0, 4)) { const f = await grab(u, 1); if (f) return f }
        return null
      }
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
    if (btn?.dataset.busy) return // đang gửi: bỏ qua lần bấm lặp
    if (btn) btn.dataset.busy = '1'
    const old = btn?.textContent
    if (btn) { btn.disabled = true; btn.textContent = 'Đang lấy văn bản…' }
    let file = null
    for (const u of links.slice(0, 4)) { file = await grab(u); if (file) break }
    await chrome.runtime.sendMessage({ type: 'send', payload: { kind, meta, file, from: location.href } })
    if (btn) { btn.textContent = file ? '✓ Đã gửi kèm tệp' : '✓ Đã gửi (không lấy được tệp)'; setTimeout(() => { btn.disabled = false; btn.textContent = old; delete btn.dataset.busy }, 2500) }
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
    const mine = menu
    const off = (e) => { if (mine.contains(e.target) || e.target === anchor) return; close() }
    const close = () => { mine.remove(); if (menu === mine) menu = null; document.removeEventListener('click', off, true) }
    mine.addEventListener('click', (e) => {
      e.stopPropagation()
      const b = e.target.closest('button[data-k]'); if (!b) return
      const { meta, links } = getData()
      close()
      send(b.dataset.k, meta, links, anchor)
    }, { once: false })
    setTimeout(() => document.addEventListener('click', off, true), 0)
  }

  // ----- danh sách văn bản -----
  // tiêu đề cột: <th> trong thead / dòng đầu, hoặc dòng đầu toàn <td>; bảng cuộn (DataTables) để tiêu đề ở bảng riêng
  const headOf = (tb) => {
    let cells = [...tb.querySelectorAll(':scope > thead > tr:last-child > th, :scope > thead > tr:last-child > td')]
    if (!cells.length) { const r = tb.querySelector('tr'); cells = r ? [...r.children] : [] }
    return cells.map((c) => norm(txt(c)))
  }
  const hasSummary = (h) => h.some((x) => COLS.summary.test(x))
  function findHeader(tb) {
    const own = headOf(tb)
    if (hasSummary(own)) return own
    // tìm bảng tiêu đề tách rời gần đó (cùng khối cuộn)
    let el = tb
    for (let i = 0; i < 6 && el; i++) {
      el = el.parentElement
      if (!el) break
      for (const t of el.querySelectorAll('table')) {
        if (t === tb) continue
        const h = headOf(t)
        if (hasSummary(h)) return h
      }
    }
    return null
  }

  function scanTables() {
    document.querySelectorAll('table').forEach((tb) => {
      if (tb.querySelector('table')) return // bảng bọc ngoài (bố cục): chỉ gắn nút vào bảng trong cùng
      const head = findHeader(tb)
      if (!head) return
      const idx = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))]))
      const rows = [...tb.querySelectorAll(':scope > tbody > tr, :scope > tr')].filter((tr) => tr.querySelector('td'))
      rows.forEach((tr) => {
        if (tr.dataset.gvx || tr.querySelector('.gvx-btn')) return
        const td = [...tr.children].filter((c) => c.tagName === 'TD')
        if (td.length < head.length - 1 || !td[idx.summary] || !txt(td[idx.summary])) return
        if (norm(txt(td[idx.summary])) === head[idx.summary]) return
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

  // Chuột phải → "Giao việc từ đoạn đã chọn": lấy luôn tệp của dòng/trang đang xem
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg?.type !== 'collect') return false
    ;(async () => {
      const sel = window.getSelection()
      const node = sel && sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null
      const row = node && (node.nodeType === 1 ? node : node.parentElement)?.closest('tr')
      let links = row ? fileLinks(row) : []
      if (!links.length) links = fileLinks(document.body).filter((u) => /download|file|tep|dinhkem|attach|\.pdf|\.docx?/i.test(u))
      let file = null
      for (const u of links.slice(0, 5)) { file = await grab(u); if (file) break }
      reply({ file, links: links.length })
    })()
    return true
  })

  const start = () => { try { scanTables() } catch (e) { console.warn('[Giao việc]', e) } try { floating() } catch (e) { console.warn('[Giao việc]', e) } }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start)
  setInterval(() => { try { scanTables() } catch { /* bỏ qua */ } }, 2000)
  new MutationObserver(() => { clearTimeout(window.__gvxT); window.__gvxT = setTimeout(() => { try { scanTables() } catch { /* bỏ qua */ } }, 300) }).observe(document.documentElement, { childList: true, subtree: true })
})()
