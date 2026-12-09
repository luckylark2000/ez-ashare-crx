<script setup lang="ts">
import Exp from '@/components/Exp.vue'
import MarketOverview from '@/components/MarketOverview.vue'
import SettingsPopover from './SettingsPopover.vue'
</script>

<template>
  <main class="space-y-4 p-4">
    <Exp>
      <template #header-actions>
        <SettingsPopover />
      </template>
    </Exp>
    <MarketOverview />
  </main>
</template>
