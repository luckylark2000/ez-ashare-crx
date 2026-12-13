<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { RouterView, useRoute } from 'vue-router'
import { monitorMenuItems } from './router'
import UserSettingsDialog from './components/UserSettingsDialog.vue'

const route = useRoute()
const isNarrowScreen = useMediaQuery('(max-width: 767px)')
const isCollapsed = ref(false)
const settingsVisible = ref(false)
const currentPage = computed(() => monitorMenuItems.find((item) => item.path === route.path))

watch(isNarrowScreen, (value) => { isCollapsed.value = value }, { immediate: true })
</script>

<template>
  <div class="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50 text-slate-900">
    <header class="z-10 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
      <div class="flex min-w-0 items-center gap-3">
        <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-lg font-bold text-white" aria-hidden="true">A</span>
        <div class="min-w-0">
          <p class="truncate text-base font-semibold tracking-wide">A 股监控</p>
          <p class="text-xs text-slate-400">监控管理工作台</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span class="hidden rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500 sm:inline-flex">沪深北 A 股</span>
        <el-button aria-label="用户设置" title="用户设置" @click="settingsVisible = true">
          <svg class="mr-1.5 size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.09a2 2 0 0 1 1 1.73v.5a2 2 0 0 1-1 1.73l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.73v-.5a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
          </svg>
          设置
        </el-button>
      </div>
    </header>

    <div class="flex min-h-0 flex-1">
      <aside class="flex shrink-0 flex-col border-r border-slate-200 bg-white" :class="isCollapsed ? 'w-16' : 'w-56'" aria-label="侧边栏">
        <div class="flex h-16 shrink-0 items-center px-4" :class="isCollapsed ? 'justify-center' : 'justify-between'">
          <span v-if="!isCollapsed" class="text-xs font-medium tracking-widest text-slate-400">工作空间</span>
          <el-button
            text
            class="!size-8 !p-0 !text-slate-500"
            :aria-label="isCollapsed ? '展开菜单' : '收起菜单'"
            :title="isCollapsed ? '展开菜单' : '收起菜单'"
            :aria-expanded="!isCollapsed"
            aria-controls="monitor-navigation"
            @click="isCollapsed = !isCollapsed"
          >
            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M4 5h16v14H4zM9 5v14" />
              <path :d="isCollapsed ? 'm13 9 3 3-3 3' : 'm16 9-3 3 3 3'" />
            </svg>
          </el-button>
        </div>

        <nav id="monitor-navigation" class="min-h-0 flex-1 overflow-y-auto" aria-label="主菜单">
          <el-menu router :default-active="route.path" :collapse="isCollapsed" :collapse-transition="false" class="monitor-menu">
            <el-menu-item v-for="item in monitorMenuItems" :key="item.path" :index="item.path" :aria-current="route.path === item.path ? 'page' : undefined">
              <el-icon>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                  <path v-if="item.name === 'overview'" d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
                  <path v-else-if="item.name === 'auction-analysis'" d="M12 8v5l3 2M8 2h8M12 2v3M19 5l2 2M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" />
                  <path v-else-if="item.name === 'stock-changes'" d="M2 12h5l3-8 4 16 3-8h5" />
                  <path v-else d="M4 3v17h17M8 15l4-5 4 3 5-8M16 5h5v5" />
                </svg>
              </el-icon>
              <template #title>{{ item.title }}</template>
            </el-menu-item>
          </el-menu>
        </nav>

        <div v-if="!isCollapsed" class="m-4 rounded-lg bg-slate-50 px-3 py-3 text-xs leading-5 text-slate-400">专注市场，掌握动态</div>
      </aside>

      <main class="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8" aria-labelledby="monitor-page-title">
        <div class="mx-auto max-w-[1536px]">
          <el-breadcrumb separator="/" class="mb-5">
            <el-breadcrumb-item>监控工作台</el-breadcrumb-item>
            <el-breadcrumb-item>{{ currentPage?.title }}</el-breadcrumb-item>
          </el-breadcrumb>
          <div class="mb-6">
            <h1 id="monitor-page-title" class="text-2xl font-semibold tracking-tight">{{ currentPage?.title }}</h1>
            <p class="mt-2 text-sm leading-6 text-slate-500">{{ currentPage?.description }}</p>
          </div>
          <RouterView />
        </div>
      </main>
    </div>
    <UserSettingsDialog v-model="settingsVisible" />
  </div>
</template>

<style scoped>
.monitor-menu {
  border-right: 0;
  --el-menu-item-height: 48px;
  --el-menu-text-color: #64748b;
  --el-menu-active-color: #2563eb;
  --el-menu-hover-bg-color: #f8fafc;
}

.monitor-menu :deep(.el-menu-item) {
  margin: 4px 8px;
  border-radius: 8px;
}

.monitor-menu :deep(.el-menu-item.is-active) {
  background-color: #eff6ff;
  font-weight: 600;
}

.monitor-menu.el-menu--collapse :deep(.el-menu-tooltip__trigger) {
  padding: 0 12px;
}
</style>
