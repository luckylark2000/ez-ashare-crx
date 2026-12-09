<script setup lang="ts">
import Logo from '@/assets/crx.svg'
import { useDraggable, useEventListener } from '@vueuse/core'
import { ref } from 'vue'

const props = defineProps<{ container: HTMLElement }>()
const show = ref(false)
const button = ref<HTMLButtonElement | null>(null)
const openRight = ref(false)
let startX = 0
let startY = 0
let moved = false

function moveBubble(x: number, y: number) {
  const width = button.value?.offsetWidth ?? 40
  const height = button.value?.offsetHeight ?? 40
  const left = Math.max(0, Math.min(x, window.innerWidth - width))
  const top = Math.max(0, Math.min(y, window.innerHeight - height))
  props.container.style.setProperty('--bubble-left', `${left}px`)
  props.container.style.setProperty('--bubble-top', `${top}px`)
  props.container.style.setProperty('--bubble-right', 'auto')
  props.container.style.setProperty('--bubble-bottom', 'auto')
  openRight.value = left < 160
}

useDraggable(button, {
  pointerTypes: ['mouse'],
  onStart(_position, event) {
    startX = event.clientX
    startY = event.clientY
    moved = false
  },
  onMove(position, event) {
    if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) < 4) return
    moved = true
    moveBubble(position.x, position.y)
  },
})

useEventListener(window, 'resize', () => {
  if (!props.container.style.getPropertyValue('--bubble-left')) return
  const rect = props.container.getBoundingClientRect()
  moveBubble(rect.left, rect.top)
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
