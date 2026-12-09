<script setup lang="ts">
import { onMounted, onScopeDispose, ref } from 'vue'
import { FLOATING_BUBBLE_ENABLED_KEY, isFloatingBubbleEnabled } from '@/utils/settings'

const bubbleEnabled = ref(true)
const settingBusy = ref(true)
const settingError = ref('')
let settingChanged = false

function onStorageChanged(changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) {
  if (areaName !== 'local' || !changes[FLOATING_BUBBLE_ENABLED_KEY]) return
  settingChanged = true
  bubbleEnabled.value = isFloatingBubbleEnabled(changes[FLOATING_BUBBLE_ENABLED_KEY].newValue)
}

chrome.storage.onChanged.addListener(onStorageChanged)
onScopeDispose(() => chrome.storage.onChanged.removeListener(onStorageChanged))

onMounted(async () => {
  try {
    const settings = await chrome.storage.local.get(FLOATING_BUBBLE_ENABLED_KEY)
    if (!settingChanged) bubbleEnabled.value = isFloatingBubbleEnabled(settings[FLOATING_BUBBLE_ENABLED_KEY])
  } catch {
    settingError.value = '读取设置失败，请重新打开插件重试。'
    return
  }
  settingBusy.value = false
})

async function saveBubbleSetting(value: string | number | boolean) {
  settingBusy.value = true
  settingError.value = ''
  try {
    await chrome.storage.local.set({ [FLOATING_BUBBLE_ENABLED_KEY]: value })
    bubbleEnabled.value = Boolean(value)
  } catch {
    settingError.value = '保存设置失败，请重试。'
  } finally {
    settingBusy.value = false
  }
}
</script>

<template>
  <el-popover placement="bottom-end" :width="260" trigger="click">
    <template #reference>
      <button
        type="button"
        aria-label="设置"
        title="设置"
        class="flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      >
        <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.09a2 2 0 0 1 1 1.73v.5a2 2 0 0 1-1 1.73l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.73v-.5a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
        </svg>
      </button>
    </template>
    <div class="px-1 py-1">
      <p class="text-sm font-semibold text-slate-800">设置</p>
      <div class="mt-3 flex items-center justify-between gap-3">
        <div>
          <p class="text-sm font-medium text-slate-700">网页悬浮气泡</p>
          <p class="mt-1 text-xs text-slate-400">在网页右下角显示快捷入口</p>
        </div>
        <el-switch :model-value="bubbleEnabled" :disabled="settingBusy" aria-label="网页悬浮气泡" @change="saveBubbleSetting" />
      </div>
      <p v-if="settingError" class="mt-2 text-xs text-red-600" role="alert">{{ settingError }}</p>
    </div>
  </el-popover>
</template>
