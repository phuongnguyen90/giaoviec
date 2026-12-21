// Nhận văn bản từ trang quản lý văn bản → giữ tạm → mở trang Triển khai công việc
const DEFAULT_APP = 'https://congviec-cntt.vercel.app'

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'gv-sel', title: 'Giao việc từ đoạn đã chọn', contexts: ['selection'] })
})

async function appUrl() {
  const { app } = await chrome.storage.sync.get('app')
  return (app || DEFAULT_APP).replace(/\/+$/, '')
}

async function openApp(payload) {
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36)
  await chrome.storage.session.set({ ['p_' + id]: payload })
  const kind = payload.kind || 'kem-van-ban'
  chrome.tabs.create({ url: `${await appUrl()}/giao-viec?loai=${kind}&ext=${id}` })
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'gv-sel' || !info.selectionText) return
  let file = null
  // trên trang văn bản: nhờ trang tải kèm tệp của văn bản đang chọn
  if (tab?.id && /office\.quangngai\.gov\.vn/.test(info.pageUrl || tab.url || '')) {
    try { file = (await chrome.tabs.sendMessage(tab.id, { type: 'collect' }, { frameId: info.frameId ?? 0 }))?.file || null } catch { file = null }
  }
  openApp({ kind: 'kem-van-ban', meta: { summary: info.selectionText.trim().slice(0, 300) }, text: file ? '' : info.selectionText, file, from: tab?.url || '' })
})

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'send') { openApp(msg.payload).then(() => reply({ ok: true })); return true }
  if (msg?.type === 'take') {
    const k = 'p_' + msg.id
    chrome.storage.session.get(k).then((o) => { chrome.storage.session.remove(k); reply(o[k] || null) })
    return true
  }
  return false
})
