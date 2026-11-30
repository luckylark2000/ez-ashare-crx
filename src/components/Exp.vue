<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { StockSDK, type FullQuote } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'

const INDEX_CODE = 'sh000001'
const REFRESH_INTERVAL = 10_000
const quote = shallowRef<FullQuote | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const autoRefresh = ref(true)
const visibility = useDocumentVisibility()
const controller = new AbortController()
const sdk = new StockSDK({
  timeout: 8_000,
  retry: { maxRetries: 1, baseDelay: 500 },
  signal: controller.signal,
})
const numberFormatter = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function formatNumber(value: number | null | undefined) {
  return value != null && Number.isFinite(value) ? numberFormatter.format(value) : '--'
}

function formatSigned(value: number | null | undefined, suffix = '') {
  if (value == null || !Number.isFinite(value)) return '--'
  return `${value > 0 ? '+' : ''}${formatNumber(value)}${suffix}`
}

function trendClass(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return 'text-slate-400'
  return value >= 0 ? 'text-red-500' : 'text-green-600'
}

function formatVolume(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '--'
  if (value >= 100_000_000) return `${formatNumber(value / 100_000_000)} 亿手`
  if (value >= 10_000) return `${formatNumber(value / 10_000)} 万手`
  return `${formatNumber(value)} 手`
}

// quotes.cn 的成交额单位为万元，转换为亿元时需除以 10,000。
function formatAmount(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '--'
  return value >= 10_000
    ? `${formatNumber(value / 10_000)} 亿元`
    : `${formatNumber(value)} 万元`
}

const quoteTime = computed(() => {
  const timestamp = quote.value?.timestamp
  return timestamp != null && Number.isFinite(timestamp)
    ? dateFormatter.format(timestamp)
    : '--'
})
const statistics = computed(() => [
  { label: '今开', value: formatNumber(quote.value?.open) },
  { label: '昨收', value: formatNumber(quote.value?.prevClose) },
  { label: '最高', value: formatNumber(quote.value?.high) },
  { label: '最低', value: formatNumber(quote.value?.low) },
  { label: '成交量', value: formatVolume(quote.value?.volume) },
  { label: '成交额', value: formatAmount(quote.value?.amount) },
  {
    label: '振幅',
    value: quote.value?.amplitude != null ? `${formatNumber(quote.value.amplitude)}%` : '--',
    color: trendClass(quote.value?.amplitude),
  },
  { label: '量比', value: formatNumber(quote.value?.volumeRatio) },
])

async function fetchQuote() {
  if (loading.value || controller.signal.aborted) return
  loading.value = true
  try {
    const [result] = await sdk.quotes.cn([INDEX_CODE])
    if (controller.signal.aborted) return
    if (!result || result.code !== '000001' || !Number.isFinite(result.price) || result.price <= 0) {
      errorMessage.value = '暂未获取到上证指数行情，请稍后重试。'
      return
    }
    quote.value = result
    errorMessage.value = ''
  } catch (error) {
    if (controller.signal.aborted) return
    errorMessage.value = getSdkErrorCode(error) === 'TIMEOUT'
      ? '行情查询超时，请稍后重试。'
      : '行情查询失败，请检查网络后重试。'
  } finally {
    loading.value = false
  }
}

const { resume } = useIntervalFn(() => {
  if (autoRefresh.value && visibility.value === 'visible') void fetchQuote()
}, REFRESH_INTERVAL, { immediate: false })

watch([visibility, autoRefresh], ([currentVisibility, enabled]) => {
  if (currentVisibility === 'visible' && enabled) void fetchQuote()
})

onMounted(() => {
  void fetchQuote()
  resume()
})
onScopeDispose(() => controller.abort())
</script>

<template>
  <section
    class="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm"
    aria-labelledby="sh-index-title"
    :aria-busy="loading"
  >
    <header class="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
      <div>
        <h1 id="sh-index-title" class="text-base font-semibold text-slate-900">上证指数</h1>
        <p class="mt-1 text-xs text-slate-400">SH 000001 · 上海证券交易所</p>
      </div>
      <button
        type="button"
        class="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-wait disabled:opacity-50"
        :disabled="loading"
        @click="fetchQuote"
      >
        {{ loading ? '查询中…' : errorMessage ? '重试' : '刷新' }}
      </button>
    </header>

    <div class="px-5 py-5">
      <div v-if="loading && !quote" class="animate-pulse motion-reduce:animate-none" role="status">
        <span class="sr-only">正在查询上证指数行情</span>
        <div class="h-10 w-44 rounded bg-slate-100"></div>
        <div class="mt-3 h-5 w-32 rounded bg-slate-100"></div>
      </div>
      <div v-else class="tabular-nums">
        <p class="text-xs text-slate-400">最新指数</p>
        <p class="mt-1 text-4xl font-semibold tracking-tight" :class="trendClass(quote?.changePercent)">
          {{ formatNumber(quote?.price) }}
          <span class="text-xs font-normal tracking-normal text-slate-400">点</span>
        </p>
        <div class="mt-2 flex items-center gap-3 text-sm font-medium">
          <span :class="trendClass(quote?.change)" aria-label="涨跌点数">
            {{ formatSigned(quote?.change) }}
          </span>
          <span :class="trendClass(quote?.changePercent)" aria-label="涨跌幅">
            {{ formatSigned(quote?.changePercent, '%') }}
          </span>
        </div>
      </div>

      <p v-if="errorMessage" class="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-700" role="alert">
        {{ errorMessage }}{{ quote ? ' 当前保留上次成功查询的行情。' : '' }}
      </p>

      <dl class="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-slate-100 pt-4 min-[400px]:grid-cols-4">
        <div v-for="item in statistics" :key="item.label" class="min-w-0">
          <dt class="text-xs text-slate-400">{{ item.label }}</dt>
          <dd class="mt-1 break-words text-sm font-medium tabular-nums" :class="item.color || 'text-slate-700'">
            {{ item.value }}
          </dd>
        </div>
      </dl>
    </div>

    <footer class="space-y-2 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>行情时间 {{ quoteTime }}</span>
        <span>北京时间</span>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>数据来源：腾讯行情</span>
        <label class="flex cursor-pointer items-center gap-1.5">
          <input v-model="autoRefresh" type="checkbox" class="size-3.5 accent-blue-600" />
          每 10 秒刷新
        </label>
      </div>
    </footer>
  </section>
</template>
