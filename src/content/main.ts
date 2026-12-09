import { createApp, type App as VueApp } from 'vue'
import App from './views/App.vue'
import bubbleStyles from './bubble.css?inline'
import { FLOATING_BUBBLE_ENABLED_KEY, isFloatingBubbleEnabled } from '@/utils/settings'

let bubble: { app: VueApp; container: HTMLElement } | null = null
let settingChanged = false

function updateBubble(enabled: boolean) {
  if (enabled && !bubble) {
    const container = document.createElement('ez-ashare-bubble')
    const shadow = container.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    const mountPoint = document.createElement('div')
    style.textContent = bubbleStyles
    shadow.append(style, mountPoint)
    document.documentElement.appendChild(container)
    const app = createApp(App, { container })
    app.mount(mountPoint)
    bubble = { app, container }
  } else if (!enabled && bubble) {
    bubble.app.unmount()
    bubble.container.remove()
    bubble = null
  }
}

// 先监听再读取，避免异步读取期间发生的设置变更被旧值覆盖。
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[FLOATING_BUBBLE_ENABLED_KEY]) return
  settingChanged = true
  updateBubble(isFloatingBubbleEnabled(changes[FLOATING_BUBBLE_ENABLED_KEY].newValue))
})

chrome.storage.local.get(FLOATING_BUBBLE_ENABLED_KEY).then((settings) => {
  if (!settingChanged) updateBubble(isFloatingBubbleEnabled(settings[FLOATING_BUBBLE_ENABLED_KEY]))
}).catch((error) => {
  console.error('读取悬浮气泡设置失败', error)
  if (!settingChanged) updateBubble(true)
})
