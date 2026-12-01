<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { StockSDK, type ZTPoolItem } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'

type PoolKey = 'zt' | 'dt' | 'broken'
type ViewKey = PoolKey

const REFRESH_INTERVAL = 60_000
const controller = new AbortController()
const sdk = new StockSDK({
  timeout: 10_000,
  retry: { maxRetries: 1, baseDelay: 500 },
  signal: controller.signal,
})
const visibility = useDocumentVisibility()
const selectedDate = ref(formatDate(new Date()))
const activeView = ref<ViewKey>('zt')
const keyword = ref('')
const streakFilter = ref<number | ''>('')
const sortBy = ref<'streak' | 'amount' | 'seal' | 'time'>('streak')
const pools = ref<Record<PoolKey, ZTPoolItem[]>>({ zt: [], dt: [], broken: [] })
const loading = ref(false)
const errorMessage = ref('')
const updatedAt = ref('')
const autoRefresh = ref(true)
let requestId = 0

function formatDate(date: Date) {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}${month}${day}`
}

function formatNumber(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(value)) return '--'
  return value.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: digits })
}

function formatAmount(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '--'
  if (Math.abs(value) >= 100_000_000) return `${(value / 100_000_000).toFixed(2)}亿`
  if (Math.abs(value) >= 10_000) return `${(value / 10_000).toFixed(0)}万`
  return `${value.toLocaleString('zh-CN')}元`
}

function formatClock(value: string | null | undefined) {
  if (!value) return '--'
  return value.length === 6 ? `${value.slice(0, 2)}:${value.slice(2, 4)}:${value.slice(4, 6)}` : value
}

async function refresh(force = false) {
  if (loading.value || controller.signal.aborted) return
  const currentRequest = ++requestId
  loading.value = true
  errorMessage.value = ''
  try {
    const date = selectedDate.value
    const [zt, dt, broken] = await Promise.all([
      sdk.marketEvent.ztPool('zt', date),
      sdk.marketEvent.ztPool('dt', date),
      sdk.marketEvent.ztPool('broken', date),
    ])
    if (controller.signal.aborted || currentRequest !== requestId) return
    pools.value = { zt, dt, broken }
    updatedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  } catch (error) {
    if (controller.signal.aborted || currentRequest !== requestId) return
    errorMessage.value = getSdkErrorCode(error) === 'TIMEOUT'
      ? '涨跌停数据查询超时，请稍后重试。'
      : '涨跌停数据查询失败，请稍后重试。'
  } finally {
    if (currentRequest === requestId) loading.value = false
  }
}

watch(selectedDate, () => { void refresh(true) })

const maxStreak = computed(() => Math.max(0, ...pools.value.zt.map((item) => item.continuousBoardCount ?? 0)))
const sealRate = computed(() => {
  const total = pools.value.zt.length + pools.value.broken.length
  return total ? pools.value.zt.length / total * 100 : null
})
const highBoardCount = computed(() => pools.value.zt.filter((item) => (item.continuousBoardCount ?? 0) >= 3).length)
const marketTone = computed(() => {
  if (pools.value.dt.length > pools.value.zt.length) return { label: '情绪偏弱', color: 'text-emerald-700', panel: 'bg-emerald-50', dot: 'bg-emerald-500' }
  if (pools.value.zt.length > pools.value.dt.length * 2 && maxStreak.value >= 3) return { label: '情绪偏强', color: 'text-rose-700', panel: 'bg-rose-50', dot: 'bg-rose-500' }
  return { label: '情绪分化', color: 'text-amber-700', panel: 'bg-amber-50', dot: 'bg-amber-500' }
})

const ladder = computed(() => {
  const counts = new Map<number, number>()
  for (const item of pools.value.zt) {
    const streak = item.continuousBoardCount ?? 0
    if (streak > 0) counts.set(streak, (counts.get(streak) ?? 0) + 1)
  }
  return [...counts.entries()].sort(([left], [right]) => right - left)
})

const sectorRows = computed(() => {
  const counts = new Map<string, number>()
  for (const item of pools.value.zt) {
    const industry = item.industry?.trim() || '行业未提供'
    counts.set(industry, (counts.get(industry) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count, ratio: pools.value.zt.length ? count / pools.value.zt.length * 100 : 0 }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 6)
})

const sectorConcentration = computed(() => {
  if (!sectorRows.value.length) return null
  return sectorRows.value[0].ratio
})

const currentRows = computed(() => {
  const rows = pools.value[activeView.value]
  const query = keyword.value.trim().toLowerCase()
  const filtered = rows.filter((item) => !query
    || item.name.toLowerCase().includes(query)
    || item.code.toLowerCase().includes(query)
    || item.industry.toLowerCase().includes(query))
    .filter((item) => streakFilter.value === '' || item.continuousBoardCount === streakFilter.value)
  return [...filtered].sort((left, right) => {
    if (sortBy.value === 'amount') return (right.amount ?? -1) - (left.amount ?? -1)
    if (sortBy.value === 'seal') return (right.sealAmount ?? right.boardAmount ?? -1) - (left.sealAmount ?? left.boardAmount ?? -1)
    if (sortBy.value === 'time') return (left.firstBoardTime ?? '999999').localeCompare(right.firstBoardTime ?? '999999')
    return (right.continuousBoardCount ?? 0) - (left.continuousBoardCount ?? 0)
  })
})

const streakOptions = computed(() => [...new Set(
  pools.value.zt
    .map((item) => item.continuousBoardCount)
    .filter((value): value is number => value != null && value > 0),
)].sort((left, right) => left - right))

const tabs = computed(() => [
  { key: 'zt' as const, label: '涨停', count: pools.value.zt.length, color: 'text-rose-600' },
  { key: 'broken' as const, label: '炸板', count: pools.value.broken.length, color: 'text-amber-600' },
  { key: 'dt' as const, label: '跌停', count: pools.value.dt.length, color: 'text-emerald-600' },
])

const { pause, resume } = useIntervalFn(() => {
  if (autoRefresh.value && visibility.value === 'visible') void refresh()
}, REFRESH_INTERVAL, { immediate: false })

watch([visibility, autoRefresh], ([currentVisibility, enabled]) => {
  if (currentVisibility === 'visible' && enabled) void refresh()
  if (!enabled || currentVisibility !== 'visible') pause()
  else resume()
}, { immediate: true })

onScopeDispose(() => {
  requestId++
  controller.abort()
})

function tabClass(key: ViewKey) {
  return activeView.value === key
    ? 'border-blue-600 text-blue-700'
    : 'border-transparent text-slate-500 hover:text-slate-800'
}

function priceTone(value: number | null) {
  if (activeView.value === 'dt') return 'text-emerald-600'
  if (activeView.value === 'zt') return 'text-rose-600'
  return 'text-slate-700'
}
</script>

<template>
  <section class="space-y-4" aria-label="涨停跌停分析" :aria-busy="loading">
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div class="flex items-center gap-3">
        <el-date-picker
          v-model="selectedDate"
          type="date"
          value-format="YYYYMMDD"
          format="YYYY-MM-DD"
          :clearable="false"
          :disabled-date="(date: Date) => date > new Date()"
          placeholder="选择交易日"
          class="!w-40"
        />
        <span class="hidden text-xs text-slate-400 sm:inline">涨停池 · 跌停池 · 炸板池</span>
      </div>
      <div class="flex items-center gap-3">
        <label class="flex cursor-pointer items-center gap-1.5 text-xs text-slate-500">
          <input v-model="autoRefresh" type="checkbox" class="size-3.5 accent-blue-600" />
          每 60 秒刷新
        </label>
        <el-button type="primary" plain :loading="loading" @click="refresh(true)">刷新数据</el-button>
      </div>
    </div>

    <div v-if="errorMessage" class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="alert">
      {{ errorMessage }}<span v-if="updatedAt"> 当前保留上次成功数据。</span>
    </div>

    <div class="grid grid-cols-2 gap-3 xl:grid-cols-5">
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">涨停家数</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-rose-600">{{ pools.zt.length }}</p>
        <p class="mt-1 text-xs text-slate-400">较跌停 {{ pools.zt.length - pools.dt.length >= 0 ? '+' : '' }}{{ pools.zt.length - pools.dt.length }}</p>
      </article>
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">跌停家数</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-emerald-600">{{ pools.dt.length }}</p>
        <p class="mt-1 text-xs text-slate-400">跌停扩散观察</p>
      </article>
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">最高连板</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{{ maxStreak }}<span class="ml-1 text-sm font-medium">板</span></p>
        <p class="mt-1 text-xs text-slate-400">3 板及以上 {{ highBoardCount }} 只</p>
      </article>
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">炸板家数</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-amber-600">{{ pools.broken.length }}</p>
        <p class="mt-1 text-xs text-slate-400">观察封板承接质量</p>
      </article>
      <article class="col-span-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-1">
        <p class="text-xs text-slate-500">盘面情绪</p>
        <p class="mt-2 flex items-center gap-2 text-xl font-semibold" :class="marketTone.color">
          <span class="size-2.5 rounded-full" :class="marketTone.dot"></span>{{ marketTone.label }}
        </p>
        <p class="mt-1 text-xs text-slate-400">涨跌停数量与连板高度综合观察</p>
      </article>
    </div>

    <div class="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.85fr)]">
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="涨跌停个股列表">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 pt-2">
          <div class="flex gap-5" role="tablist" aria-label="个股池">
            <button
              v-for="tab in tabs"
              :key="tab.key"
              type="button"
              role="tab"
              :aria-selected="activeView === tab.key"
              class="border-b-2 px-1 py-3 text-sm font-medium transition"
              :class="[tabClass(tab.key), tab.color]"
              @click="activeView = tab.key"
            >{{ tab.label }} <span class="ml-1 text-xs">{{ tab.count }}</span></button>
          </div>
          <div class="flex flex-wrap items-center gap-2 pb-2">
            <el-input v-model="keyword" clearable placeholder="搜索名称 / 代码 / 行业" class="!w-52" />
            <el-select
              v-model="streakFilter"
              clearable
              placeholder="连板数"
              class="!w-28"
              :disabled="activeView !== 'zt'"
              aria-label="按连板数筛选"
            >
              <el-option v-for="streak in streakOptions" :key="streak" :label="`${streak}连板`" :value="streak" />
            </el-select>
            <el-select v-model="sortBy" class="!w-36" aria-label="排序方式">
              <el-option label="连板数优先" value="streak" />
              <el-option label="成交额优先" value="amount" />
              <el-option label="封单资金优先" value="seal" />
              <el-option label="首次封板时间" value="time" />
            </el-select>
          </div>
        </div>

        <div v-if="loading && !updatedAt" class="space-y-3 p-4" role="status">
          <div class="h-8 animate-pulse rounded bg-slate-100"></div>
          <div v-for="row in 5" :key="row" class="h-10 animate-pulse rounded bg-slate-50"></div>
          <span class="sr-only">正在读取涨跌停数据</span>
        </div>
        <el-table v-else :data="currentRows" height="480" stripe size="small" empty-text="当前日期暂无对应个股数据">
          <el-table-column label="股票" min-width="160" fixed="left">
            <template #default="{ row }">
              <div class="flex min-w-0 flex-col">
                <span class="truncate font-medium text-slate-800">{{ row.name }}</span>
                <span class="text-xs tabular-nums text-slate-400">{{ row.code }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="涨跌幅" width="92" align="right">
            <template #default="{ row }"><span class="font-semibold tabular-nums" :class="priceTone(row.changePercent)">{{ formatNumber(row.changePercent) }}%</span></template>
          </el-table-column>
          <el-table-column label="连板" width="72" align="center">
            <template #default="{ row }">
              <span v-if="row.continuousBoardCount" class="rounded bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-600">{{ row.continuousBoardCount }}板</span>
              <span v-else class="text-slate-400">--</span>
            </template>
          </el-table-column>
          <el-table-column label="首次封板" width="100" align="center">
            <template #default="{ row }">{{ formatClock(row.firstBoardTime) }}</template>
          </el-table-column>
          <el-table-column label="炸板" width="68" align="center">
            <template #default="{ row }">{{ row.failedCount ?? '--' }}</template>
          </el-table-column>
          <el-table-column label="封单资金" width="110" align="right">
            <template #default="{ row }">{{ formatAmount(row.sealAmount ?? row.boardAmount) }}</template>
          </el-table-column>
          <el-table-column label="成交额" width="110" align="right">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="换手率" width="92" align="right">
            <template #default="{ row }">{{ formatNumber(row.turnoverRate) }}%</template>
          </el-table-column>
          <el-table-column label="行业" min-width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ row.industry || '--' }}</template>
          </el-table-column>
        </el-table>
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
          <span>{{ currentRows.length }} 只 · 排序侧重盘中强度与封板质量</span>
          <span>数据更新时间 {{ updatedAt || '--' }}</span>
        </div>
      </section>

      <aside class="space-y-4">
        <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="连板梯队">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-slate-800">连板梯队</h2>
            <span class="text-xs text-slate-400">高度与宽度</span>
          </div>
          <div v-if="ladder.length" class="mt-4 space-y-3">
            <div v-for="[streak, count] in ladder" :key="streak" class="flex items-center gap-3 text-xs">
              <span class="w-10 shrink-0 font-medium text-slate-600">{{ streak }}板</span>
              <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div class="h-full rounded-full bg-rose-400" :style="{ width: `${Math.max(count / Math.max(...ladder.map((item) => item[1])) * 100, 6)}%` }"></div>
              </div>
              <span class="w-8 text-right tabular-nums font-semibold text-slate-700">{{ count }}</span>
            </div>
          </div>
          <el-empty v-else :image-size="48" description="暂无连板数据" />
          <div class="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
            <div><p class="text-slate-400">封板率估算</p><p class="mt-1 font-semibold tabular-nums text-slate-800">{{ sealRate == null ? '--' : `${formatNumber(sealRate)}%` }}</p></div>
            <div><p class="text-slate-400">最高连板</p><p class="mt-1 font-semibold tabular-nums text-slate-800">{{ maxStreak || '--' }}{{ maxStreak ? '板' : '' }}</p></div>
          </div>
        </section>

        <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="涨停行业分布">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-slate-800">涨停行业分布</h2>
            <span class="text-xs text-slate-400">前六行业</span>
          </div>
          <div v-if="sectorRows.length" class="mt-4 space-y-3">
            <div v-for="sector in sectorRows" :key="sector.name" class="space-y-1.5">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="truncate text-slate-600">{{ sector.name }}</span>
                <span class="shrink-0 tabular-nums text-slate-500">{{ sector.count }}只 · {{ formatNumber(sector.ratio, 0) }}%</span>
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-blue-500" :style="{ width: `${sector.ratio}%` }"></div></div>
            </div>
          </div>
          <el-empty v-else :image-size="48" description="暂无行业分布" />
          <p class="mt-3 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-400">
            {{ sectorConcentration == null ? '行业数据待获取。' : `第一大行业占涨停 ${formatNumber(sectorConcentration, 0)}%，可观察热点是否集中。` }}
          </p>
        </section>
      </aside>
    </div>

    <p class="px-1 text-xs leading-5 text-slate-400">
      数据来自 stock-sdk 涨停板接口。封板率按涨停池 ÷（涨停池 + 炸板池）估算，池子统计口径可能存在重叠。行情和封单数据存在延迟，页面指标用于盘面观察。
    </p>
  </section>
</template>
