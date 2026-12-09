<script setup lang="ts">
import Logo from '@/assets/crx.svg'
import { ref } from 'vue'

const show = ref(false)
</script>

<template>
  <div class="popup-container">
    <div v-show="show" class="popup-content">
      <h1>HELLO</h1>
    </div>
    <button
      type="button"
      aria-label="打开悬浮气泡"
      :aria-expanded="show"
      class="toggle-button"
      @click="show = !show"
    >
      <img :src="Logo" alt="CRXJS logo" class="button-icon">
    </button>
  </div>
</template>
