import { MONITOR_PAGE } from '@/utils/monitor'

const MENU_ID = 'open-monitor'
let openingMonitor: Promise<void> | null = null

function openMonitor() {
  if (openingMonitor) return openingMonitor
  openingMonitor = (async () => {
    const url = chrome.runtime.getURL(MONITOR_PAGE)
    const [tab] = await chrome.tabs.query({ url })
    if (tab?.id != null) {
      await chrome.windows.update(tab.windowId, { focused: true })
      await chrome.tabs.update(tab.id, { active: true })
    } else {
      await chrome.tabs.create({ url })
    }
  })().finally(() => {
    openingMonitor = null
  })
  return openingMonitor
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.remove(MENU_ID, () => {
    // 首次安装时菜单不存在，读取 lastError 以忽略这次移除失败。
    void chrome.runtime.lastError
    chrome.contextMenus.create({
      id: MENU_ID,
      title: '打开监视器',
      contexts: ['action'],
    })
  })
})

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== MENU_ID) return
  void openMonitor().catch((error) => console.error('打开监视器失败', error))
})

