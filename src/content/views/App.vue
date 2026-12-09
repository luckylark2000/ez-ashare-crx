<script setup lang="ts">
import Logo from '@/assets/crx.svg'
import { useDraggable, useEventListener } from '@vueuse/core'
import { onScopeDispose, ref } from 'vue'
import { FLOATING_BUBBLE_POSITION_KEY } from '@/utils/settings'

interface BubblePosition { x: number; y: number }

const props = defineProps<{ container: HTMLElement }>()
const show = ref(false)
const button = ref<HTMLButtonElement | null>(null)
const openRight = ref(false)
let startX = 0
let startY = 0
let moved = false
let dragging = false
let positionChanged = false
let savedPosition: BubblePosition | null = null

function readPosition(value: unknown): BubblePosition | null {
  if (!value || typeof value !== 'object') return null
  const { x, y } = value as Partial<BubblePosition>
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
}

function availableSpace() {
  return {
    x: Math.max(0, window.innerWidth - (button.value?.offsetWidth ?? 40)),
    y: Math.max(0, window.innerHeight - (button.value?.offsetHeight ?? 40)),
  }
}

function moveBubble(x: number, y: number) {
  const space = availableSpace()
  const left = Math.max(0, Math.min(x, space.x))
  const top = Math.max(0, Math.min(y, space.y))
  props.container.style.setProperty('--bubble-left', `${left}px`)
  props.container.style.setProperty('--bubble-top', `${top}px`)
  props.container.style.setProperty('--bubble-right', 'auto')
  props.container.style.setProperty('--bubble-bottom', 'auto')
  openRight.value = left < 160
}

function applySavedPosition() {
  if (!savedPosition) return
  const space = availableSpace()
  moveBubble(savedPosition.x * space.x, savedPosition.y * space.y)
}

function onStorageChanged(changes: { [key: string]: chrome.storage.StorageChange }, area: string) {
  if (area !== 'local' || !changes[FLOATING_BUBBLE_POSITION_KEY]) return
  positionChanged = true
  savedPosition = readPosition(changes[FLOATING_BUBBLE_POSITION_KEY].newValue)
  if (!dragging) applySavedPosition()
}

chrome.storage.onChanged.addListener(onStorageChanged)
onScopeDispose(() => chrome.storage.onChanged.removeListener(onStorageChanged))
chrome.storage.local.get(FLOATING_BUBBLE_POSITION_KEY).then((settings) => {
  if (positionChanged) return
  savedPosition = readPosition(settings[FLOATING_BUBBLE_POSITION_KEY])
  if (!dragging) applySavedPosition()
}).catch(error => console.error('读取气泡位置失败', error))

useDraggable(button, {
  pointerTypes: ['mouse'],
  onStart(_position, event) {
    startX = event.clientX
    startY = event.clientY
    moved = false
    dragging = true
  },
  onMove(position, event) {
    if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) < 4) return
    moved = true
    moveBubble(position.x, position.y)
  },
  onEnd() {
    dragging = false
    if (!moved) {
      applySavedPosition()
      return
    }
    const rect = props.container.getBoundingClientRect()
    const space = availableSpace()
    positionChanged = true
    savedPosition = { x: space.x ? rect.left / space.x : 0, y: space.y ? rect.top / space.y : 0 }
    void chrome.storage.local.set({ [FLOATING_BUBBLE_POSITION_KEY]: savedPosition })
      .catch(error => console.error('保存气泡位置失败', error))
  },
})

useEventListener(window, 'resize', () => {
  if (!dragging) applySavedPosition()
})

function toggle() {
  if (!moved) show.value = !show.value
  moved = false
}
</script>

<template>
  <div class="popup-container">
    <div v-show="show" class="popup-content" :class="{ 'open-right': openRight }">
      <h1>HELLO</h1>
    </div>
    <button
      ref="button"
      type="button"
      aria-label="打开悬浮气泡"
      :aria-expanded="show"
      class="toggle-button"
      @click="toggle"
    >
      <img :src="Logo" alt="CRXJS logo" class="button-icon" draggable="false">
    </button>
  </div>
</template>
