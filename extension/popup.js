const el = document.getElementById('app')
chrome.storage.sync.get('app').then(({ app }) => { el.value = app || 'https://congviec-cntt.vercel.app' })
el.addEventListener('change', async () => {
  await chrome.storage.sync.set({ app: el.value.trim() })
  document.getElementById('ok').textContent = '✓ Đã lưu'
})
