// Chạy trên trang Quản lý công việc: chuyển văn bản do tiện ích gửi sang trang (Triển khai công việc)
(async () => {
  const id = new URLSearchParams(location.search).get('ext')
  if (!id) return
  const payload = await chrome.runtime.sendMessage({ type: 'take', id })
  if (!payload) return
  let done = false
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.source === 'giaoviec-app' && e.data.type === 'received' && e.data.id === id) done = true
  })
  // gửi lặp lại tới khi trang nhận (trang có thể đang tải / đang đăng nhập)
  for (let i = 0; i < 120 && !done; i++) {
    window.postMessage({ source: 'giaoviec-ext', type: 'doc', id, ...payload }, location.origin)
    await new Promise((r) => setTimeout(r, 1500))
  }
  if (done) {
    const u = new URL(location.href); u.searchParams.delete('ext'); history.replaceState(null, '', u)
  }
})()
