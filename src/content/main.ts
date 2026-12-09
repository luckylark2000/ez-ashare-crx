import { createApp, type App as VueApp } from 'vue'
import App from './views/App.vue'
import { FLOATING_BUBBLE_ENABLED_KEY, isFloatingBubbleEnabled } from '@/utils/settings'

let app: VueApp | null = null
let container: HTMLDivElement | null = null
let settingChanged = false

function updateBubble(enabled: boolean) {
  if (enabled && !app) {
    container = document.createElement('div')
    container.id = 'crxjs-app'
    document.body.appendChild(container)
    app = createApp(App)
    app.mount(container)
  } else if (!enabled && app) {
    app.unmount()
    container?.remove()
    app = null
    container = null
  }
}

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
