<script setup lang="ts">
import { computed } from 'vue'
import { useMarketOverview } from '@/composables/useMarketOverview'
import { formatAmount, formatVolume } from '@/utils/quoteFormat'

const { summary, loading, errorMessage, autoRefresh, refresh } = useMarketOverview()
const breadth = computed(() => [
  { label: '上涨家数', value: summary.value?.riseCount, color: 'text-red-500' },
  { label: '下跌家数', value: summary.value?.fallCount, color: 'text-green-600' },
  { label: '平盘家数', value: summary.value?.flatCount, color: 'text-slate-700' },
  { label: '涨停家数', value: summary.value?.limitUpCount, color: 'text-red-500' },
  { label: '跌停家数', value: summary.value?.limitDownCount, color: 'text-green-600' },
  { label: '未成交家数', value: summary.value?.inactiveCount, color: 'text-slate-500' },
])
</script>

<template>
  <section
    class="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm"
    aria-label="全市场概览"
    :aria-busy="loading"
  >
    <header class="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div>
        <h2 class="text-base font-semibold text-slate-900">全市场概览</h2>
        <p class="mt-1 text-xs text-slate-400">沪深北 A 股 · 不含基金、债券及 B 股</p>
      </div>
      <button
        type="button"
        class="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-wait disabled:opacity-50"
        :disabled="loading"
        @click="refresh(true)"
      >
        {{ loading ? '汇总中…' : errorMessage ? '重试' : '刷新' }}
      </button>
    </header>

    <div class="px-5 py-4">
      <div v-if="loading && !summary" class="animate-pulse motion-reduce:animate-none" role="status">
        <span class="sr-only">正在汇总全市场行情</span>
        <div class="grid grid-cols-2 gap-4">
          <div v-for="item in 2" :key="item" class="h-14 rounded-lg bg-slate-100"></div>
        </div>
      </div>
      <dl v-else class="grid grid-cols-2 gap-4 tabular-nums">
        <div>
          <dt class="text-xs text-slate-400">成交量</dt>
          <dd class="mt-1 text-lg font-semibold text-slate-900">{{ formatVolume(summary?.volume) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-slate-400">成交额</dt>
          <dd class="mt-1 text-lg font-semibold text-slate-900">{{ formatAmount(summary?.amount) }}</dd>
        </div>
      </dl>

      <dl class="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 tabular-nums">
        <div v-for="item in breadth" :key="item.label">
          <dt class="text-xs text-slate-400">{{ item.label }}</dt>
          <dd class="mt-1 text-lg font-semibold" :class="item.value == null ? 'text-slate-400' : item.color">
            {{ item.value?.toLocaleString('zh-CN') ?? '--' }}
          </dd>
        </div>
      </dl>

      <p v-if="errorMessage" class="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-700" role="alert">
        {{ errorMessage }}{{ summary ? ' 当前保留上次成功汇总的数据。' : '' }}
      </p>
      <p v-if="summary && summary.count < summary.total" class="mt-3 text-xs leading-5 text-amber-700">
        部分个股行情缺失或日期不一致，当前为已获取数据统计。
      </p>
      <p v-if="summary?.missingLimitCount" class="mt-2 text-xs leading-5 text-amber-700">
        {{ summary.missingLimitCount }} 只股票未提供完整涨跌停价，涨跌停统计可能不完整。
      </p>
      <p class="mt-3 text-xs leading-5 text-slate-400">
        涨跌家数统计当日有成交股票；涨跌停按最新价与有效涨跌停价比对。
      </p>
    </div>

    <footer class="space-y-2 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>行情截至 {{ summary ? `${summary.date} ${summary.time}` : '--' }}</span>
        <span>北京时间</span>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>当日行情 {{ summary ? `${summary.count}/${summary.total}` : '--' }} 只</span>
        <label class="flex cursor-pointer items-center gap-1.5">
          <input v-model="autoRefresh" type="checkbox" class="size-3.5 accent-blue-600" />
          每 60 秒刷新
        </label>
      </div>
      <p>数据来源：腾讯行情</p>
    </footer>
  </section>
</template>
