<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import type { StockChangeType } from 'stock-sdk'
import { useStockChanges } from '@/composables/useStockChanges'
import {
  CHANGE_CATEGORIES, CHANGE_TYPES, DEFAULT_BULLISH_FILTER, DEFAULT_MARKET_CAP_RANGE, changeDescription, directionClass, directionLabel,
  changeEventScopes, mainBoardCode, normalizeStockChangePreferences, parseWatchedCodes, rankChangedStocks, summarizeChanges, validBullishFilter, validMarketCapRange,
  type ChangeCategory, type ChangeDirection,
} from '@/utils/stockChanges'
import StockChangeDrawer from './StockChangeDrawer.vue'
import BullishAdvantage from './BullishAdvantage.vue'
import { formatNumber } from '@/utils/quoteFormat'

const { now, date, events, marketCaps, quotes, missingMarketCapCount, newIds, loading, initialized, errorMessage, updatedAt, autoRefresh, refreshSeconds, status, active, refresh } = useStockChanges()
const savedPreferences = useLocalStorage('monitor:stock-changes:filters:v1', normalizeStockChangePreferences(null))
const initialPreferences = normalizeStockChangePreferences(savedPreferences.value)
const keyword = ref(initialPreferences.keyword)
const direction = ref<ChangeDirection | 'all'>(initialPreferences.direction)
const category = ref<ChangeCategory | ''>(initialPreferences.category)
const selectedTypes = ref<StockChangeType[]>(initialPreferences.selectedTypes)
const minutes = ref(initialPreferences.minutes)
const marketCapMin = ref<number | undefined>(initialPreferences.marketCapMin ?? undefined)
const marketCapMax = ref<number | undefined>(initialPreferences.marketCapMax ?? undefined)
const marketCapRangeValid = computed(() => validMarketCapRange(marketCapMin.value, marketCapMax.value))
const onlyWatched = ref(initialPreferences.onlyWatched)
const onlyNew = ref(false)
const bullishRatio = ref<number | undefined>(initialPreferences.bullishRatio)
const bullishMinCount = ref<number | undefined>(initialPreferences.bullishMinCount)
const recentOnly = ref(initialPreferences.recentOnly)
const page = ref(1)
const pageSize = ref(50)
const selectedStock = ref<{ code: string; name: string } | null>(null)
const storedCodes = useLocalStorage<string[]>('monitor:stock-changes:watched:v1', [])
const watchedCodes = computed(() => Array.isArray(storedCodes.value) ? [...new Set(storedCodes.value.filter(code => typeof code === 'string' && mainBoardCode(code) != null))] : [])
const watchedSet = computed(() => new Set(watchedCodes.value))
const watchDialog = ref(false)
const watchDraft = ref('')
const watchError = ref('')

const eventScopes = computed(() => changeEventScopes(events.value, {
  keyword: keyword.value, direction: 'all', category: category.value, types: selectedTypes.value,
  minutes: minutes.value, onlyWatched: onlyWatched.value, watchedCodes: watchedCodes.value, now: minutes.value ? now.value : 0,
  marketCaps: marketCaps.value, marketCapMin: marketCapMin.value, marketCapMax: marketCapMax.value,
}, onlyNew.value, newIds.value))
const scopeRows = computed(() => eventScopes.value.scope)
const summary = computed(() => summarizeChanges(scopeRows.value))
const detailSummary = computed(() => summarizeChanges(eventScopes.value.details))
const filteredRows = computed(() => eventScopes.value.details.filter(item => direction.value === 'all' || item.direction === direction.value))
const pageRows = computed(() => filteredRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const ranking = computed(() => rankChangedStocks(scopeRows.value))
const typeOptions = computed(() => CHANGE_TYPES.filter(item => !category.value || item.category === category.value))
const latestTime = computed(() => scopeRows.value[0]?.time ?? '--')
const newEventCount = computed(() => scopeRows.value.filter(item => newIds.value.has(item.id)).length)
const directionTabs = computed(() => [
  { value: 'all' as const, label: '全部事件', count: detailSummary.value.total },
  { value: 'up' as const, label: '偏多事件', count: detailSummary.value.up },
  { value: 'down' as const, label: '偏空事件', count: detailSummary.value.down },
  { value: 'neutral' as const, label: '未分类', count: detailSummary.value.neutral },
])
const scopeKey = computed(() => JSON.stringify([keyword.value, category.value, minutes.value, marketCapMin.value, marketCapMax.value, onlyWatched.value, onlyWatched.value ? watchedCodes.value : []]))
const preferences = computed(() => ({
  keyword: keyword.value, direction: direction.value, category: category.value, selectedTypes: selectedTypes.value,
  minutes: minutes.value, marketCapMin: marketCapMin.value ?? null, marketCapMax: marketCapMax.value ?? null,
  onlyWatched: onlyWatched.value, bullishRatio: bullishRatio.value, bullishMinCount: bullishMinCount.value, recentOnly: recentOnly.value,
}))
watch(preferences, value => {
  if (marketCapRangeValid.value && validBullishFilter(value.bullishRatio, value.bullishMinCount)) {
    savedPreferences.value = normalizeStockChangePreferences(value)
  }
}, { deep: true })

watch([keyword, direction, category, selectedTypes, minutes, marketCapMin, marketCapMax, onlyWatched, onlyNew, pageSize], () => { page.value = 1 })
watch(() => filteredRows.value.length, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize.value))) })
watch(category, () => {
  const allowed = new Set(typeOptions.value.map(item => item.value))
  selectedTypes.value = selectedTypes.value.filter(type => allowed.has(type))
})
watch(date, () => { selectedStock.value = null })

function toggleWatch(code: string) {
  storedCodes.value = watchedSet.value.has(code) ? watchedCodes.value.filter(item => item !== code) : [...watchedCodes.value, code]
}
function openWatchDialog() {
  watchDraft.value = watchedCodes.value.join('\n')
  watchError.value = ''
  watchDialog.value = true
}
function saveWatchList() {
  const result = parseWatchedCodes(watchDraft.value)
  if (result.invalid.length) { watchError.value = `以下代码格式不正确：${result.invalid.slice(0, 5).join('、')}。请输入6位股票代码。`; return }
  const excluded = result.codes.filter(code => !mainBoardCode(code))
  if (excluded.length) { watchError.value = `仅支持沪深主板 A 股，请移除：${excluded.slice(0, 5).join('、')}`; return }
  storedCodes.value = result.codes
  watchDialog.value = false
}
function resetFilters() {
  keyword.value = ''; direction.value = 'all'; category.value = ''; selectedTypes.value = []
  minutes.value = 0; onlyWatched.value = false; onlyNew.value = false
  marketCapMin.value = DEFAULT_MARKET_CAP_RANGE.min; marketCapMax.value = DEFAULT_MARKET_CAP_RANGE.max
  bullishRatio.value = DEFAULT_BULLISH_FILTER.ratio; bullishMinCount.value = DEFAULT_BULLISH_FILTER.minCount
  recentOnly.value = false
}
</script>

<template>
  <section class="space-y-4" aria-label="个股异动监控" :aria-busy="loading">
    <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span class="font-medium tabular-nums text-slate-700">{{ date }}</span>
        <span class="inline-flex items-center gap-2 text-xs text-slate-500" role="status">
          <span class="size-2 rounded-full" :class="active && !errorMessage ? 'bg-emerald-500' : 'bg-slate-300'" />{{ status }}
        </span>
        <span class="text-xs tabular-nums text-slate-400">最近更新 {{ updatedAt || '--' }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <el-switch v-model="autoRefresh" active-text="自动刷新" aria-label="自动刷新" />
        <el-select v-model="refreshSeconds" class="!w-28" aria-label="刷新间隔">
          <el-option v-for="seconds in [15, 30, 60]" :key="seconds" :label="`${seconds} 秒`" :value="seconds" />
        </el-select>
        <el-button type="primary" :loading="loading" @click="refresh">刷新数据</el-button>
      </div>
    </div>

    <el-alert v-if="errorMessage" type="warning" :title="errorMessage" :description="updatedAt ? `当前保留 ${updatedAt} 成功获取的数据。自动更新失败后会延长重试间隔。` : '尚未取得有效数据，可点击刷新数据重试。'" :closable="false" show-icon />
    <el-alert v-if="missingMarketCapCount" type="info" :title="`${missingMarketCapCount} 只沪深主板股票暂缺有效总市值，已从筛选结果中排除，将在下次刷新时重试。`" :closable="false" show-icon />

    <div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">监控范围内事件</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums">{{ initialized ? summary.total.toLocaleString('zh-CN') : '--' }} <span class="text-xs font-normal text-slate-400">条</span></p>
        <p class="mt-2 text-xs text-slate-400">覆盖 {{ summary.stocks }} 只股票 · 同一事件去重</p>
      </article>
      <article class="rounded-xl border border-red-100 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">偏多事件</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-red-500">{{ initialized ? summary.up.toLocaleString('zh-CN') : '--' }} <span class="text-xs font-normal text-slate-400">条</span></p>
        <p class="mt-2 text-xs text-slate-400">买入成交、买盘、拉升与向上突破</p>
      </article>
      <article class="rounded-xl border border-green-100 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">偏空事件</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-green-600">{{ initialized ? summary.down.toLocaleString('zh-CN') : '--' }} <span class="text-xs font-normal text-slate-400">条</span></p>
        <p class="mt-2 text-xs text-slate-400">卖出成交、卖盘、下跌与向下突破</p>
      </article>
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p class="text-xs text-slate-500">范围内最新异动时间</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums">{{ latestTime }}</p>
        <p class="mt-2 text-xs text-slate-400">范围内本轮新增 {{ newEventCount }} 条 · 首次加载为基线</p>
      </article>
    </div>

    <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div class="flex flex-wrap items-center gap-3">
        <el-input v-model="keyword" clearable placeholder="搜索股票名称 / 代码" class="!w-56" aria-label="搜索股票名称或代码" />
        <el-select v-model="category" clearable placeholder="全部异动类别" class="!w-36" aria-label="异动类别">
          <el-option v-for="item in CHANGE_CATEGORIES" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-select v-model="minutes" class="!w-36" aria-label="事件时间范围">
          <el-option label="今日全部" :value="0" />
          <el-option v-for="value in [5, 15, 30, 60]" :key="value" :label="`最近 ${value} 分钟`" :value="value" />
        </el-select>
        <el-button text @click="resetFilters">重置筛选</el-button>
      </div>
      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-sm text-slate-600">总市值（亿元）</span>
          <el-input-number v-model="marketCapMin" :min="0" :precision="2" :controls="false" placeholder="最低不限" class="!w-32" aria-label="总市值下限（亿元）" />
          <span class="text-slate-400">至</span>
          <el-input-number v-model="marketCapMax" :min="0" :precision="2" :controls="false" placeholder="最高不限" class="!w-32" aria-label="总市值上限（亿元）" />
          <span class="rounded bg-blue-50 px-2 py-1 text-xs text-blue-600">仅沪深主板 A 股</span>
          <span class="text-xs text-slate-400">已排除北交所、科创板、创业板及其他证券</span>
        </div>
      </div>
      <p v-if="!marketCapRangeValid" class="mt-2 text-xs text-red-500" role="alert">总市值下限不能高于上限，请调整筛选区间。</p>
      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
          <el-checkbox v-model="onlyWatched">仅关注股票（{{ watchedCodes.length }}）</el-checkbox>
          <el-button link type="primary" @click="openWatchDialog">管理关注列表</el-button>
        </div>
        <span class="text-xs text-slate-400">范围筛选已自动保存 · 异动类型、方向与本轮新增仅筛选下方事件明细</span>
      </div>
    </div>

    <BullishAdvantage v-model:ratio="bullishRatio" v-model:min-count="bullishMinCount" v-model:recent-only="recentOnly" :events="scopeRows" :day-events="eventScopes.daily" :now="now" :date="date" :minutes="minutes" :quotes="quotes" :updated-at="updatedAt" :scope-key="scopeKey" :loading="loading" :initialized="initialized" :watched-set="watchedSet" :new-ids="newIds" @select="selectedStock = $event" @toggle-watch="toggleWatch" />

    <div class="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_280px]">
      <div class="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
          <h2 class="mr-1 font-semibold text-slate-800">事件明细</h2>
          <el-select v-model="selectedTypes" multiple collapse-tags collapse-tags-tooltip clearable placeholder="全部异动类型" class="!w-60" aria-label="明细异动类型">
            <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <el-checkbox v-model="onlyNew">仅本轮新增（{{ newEventCount }}）</el-checkbox>
          <span class="text-xs text-slate-400">此处筛选不改变偏多优势和高频排行</span>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 pt-3">
          <div class="flex flex-wrap gap-x-5">
            <button v-for="tab in directionTabs" :key="tab.value" type="button" class="border-b-2 pb-3 text-sm transition-colors" :class="direction === tab.value ? 'border-blue-600 font-medium text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'" :aria-pressed="direction === tab.value" @click="direction = tab.value">
              {{ tab.label }} <span class="ml-1 text-xs tabular-nums">{{ tab.count.toLocaleString('zh-CN') }}</span>
            </button>
          </div>
          <span class="mb-3 text-xs text-slate-400">触发时间倒序 · 点击股票查看明细</span>
        </div>
        <el-table v-loading="loading && !initialized" :data="pageRows" :row-key="row => row.id" height="540" stripe :row-class-name="({ row }) => newIds.has(row.id) ? 'new-change-row' : ''">
          <el-table-column label="关注" width="60" align="center">
            <template #default="{ row }">
              <button type="button" class="px-2 py-1 text-lg" :class="watchedSet.has(row.code) ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'" :aria-label="`${watchedSet.has(row.code) ? '取消关注' : '关注'}${row.name}`" :aria-pressed="watchedSet.has(row.code)" @click="toggleWatch(row.code)">{{ watchedSet.has(row.code) ? '★' : '☆' }}</button>
            </template>
          </el-table-column>
          <el-table-column label="触发时间" width="110">
            <template #default="{ row }"><span class="font-mono text-xs tabular-nums">{{ row.time }}</span><span v-if="newIds.has(row.id)" class="ml-1 text-[10px] text-blue-600">新</span></template>
          </el-table-column>
          <el-table-column label="股票" min-width="125">
            <template #default="{ row }"><button class="text-left hover:text-blue-600" type="button" @click="selectedStock = { code: row.code, name: row.name }"><span class="block font-medium">{{ row.name }}</span><span class="text-xs tabular-nums text-slate-400">{{ row.code }}</span></button></template>
          </el-table-column>
          <el-table-column label="总市值 / 亿元" width="125" align="right">
            <template #default="{ row }"><span class="tabular-nums">{{ formatNumber(marketCaps.get(row.code)) }}</span></template>
          </el-table-column>
          <el-table-column label="异动事件" min-width="140">
            <template #default="{ row }"><span class="rounded px-2 py-1 text-xs" :class="row.direction === 'up' ? 'bg-red-50 text-red-500' : row.direction === 'down' ? 'bg-green-50 text-green-600' : 'bg-slate-100 text-slate-500'">{{ row.changeTypeLabel || `未分类（${row.typeCode}）` }}</span></template>
          </el-table-column>
          <el-table-column label="方向" width="80">
            <template #default="{ row }"><span class="text-xs" :class="directionClass(row.direction)">{{ directionLabel(row.direction) }}</span></template>
          </el-table-column>
          <el-table-column label="事件说明" min-width="250" show-overflow-tooltip>
            <template #default="{ row }"><span class="text-xs text-slate-500">{{ changeDescription(row.changeType) }}</span></template>
          </el-table-column>
          <template #empty>
            <el-empty :description="!initialized ? (loading ? '正在获取盘中异动…' : '尚未取得数据，请点击刷新数据') : events.length ? '当前筛选条件下没有异动事件' : '今日暂无可用异动记录'" :image-size="64">
              <el-button v-if="events.length" plain @click="resetFilters">重置筛选</el-button>
            </el-empty>
          </template>
        </el-table>
        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
          <p class="text-xs text-slate-400">当前 {{ filteredRows.length.toLocaleString('zh-CN') }} 条 / 今日已获取沪深主板 {{ events.length.toLocaleString('zh-CN') }} 条</p>
          <el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="filteredRows.length" :page-sizes="[25, 50, 100]" :pager-count="5" layout="prev, pager, next, sizes" small />
        </div>
      </div>

      <aside class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="高频异动排行">
        <h2 class="font-semibold text-slate-800">高频异动</h2>
        <p class="mt-1 text-xs leading-5 text-slate-400">按上方范围内全部方向的事件次数排序，最多10只；次数不代表信号强度。</p>
        <el-empty v-if="!ranking.length" description="当前范围暂无排行" :image-size="56" />
        <ol v-else class="mt-3 divide-y divide-slate-100">
          <li v-for="(stock, index) in ranking" :key="stock.code" class="flex items-start gap-3 py-3">
            <span class="mt-0.5 w-4 shrink-0 text-xs font-medium tabular-nums" :class="index < 3 ? 'text-blue-600' : 'text-slate-400'">{{ index + 1 }}</span>
            <button type="button" class="min-w-0 flex-1 text-left" @click="selectedStock = { code: stock.code, name: stock.name }">
              <span class="flex justify-between gap-2 text-sm"><span class="truncate font-medium text-slate-700 hover:text-blue-600">{{ stock.name }}</span><span class="shrink-0 font-semibold tabular-nums text-slate-700">{{ stock.count }} <span class="text-xs font-normal text-slate-400">次</span></span></span>
              <span class="mt-1 block text-xs tabular-nums text-slate-400">{{ stock.code }} · {{ stock.latest }}</span>
              <span class="mt-1 flex gap-3 text-xs"><span class="text-red-500">偏多 {{ stock.up }}</span><span class="text-green-600">偏空 {{ stock.down }}</span></span>
            </button>
          </li>
        </ol>
      </aside>
    </div>

    <div class="rounded-xl border border-slate-200 bg-slate-100/60 px-4 py-3 text-xs leading-6 text-slate-500">
      <p><span class="font-medium text-slate-700">数据口径：</span>东方财富盘口异动，经 stock-sdk 获取；覆盖22类已知事件，未知类型单独展示。以数据源实际返回为准，可能存在延迟；当日列表不等同于逐笔成交记录。时间均为北京时间。</p>
      <p>仅监控沪深主板 A 股。总市值取腾讯最新行情快照，单位亿元，并非异动触发时市值；默认50–200亿元，含上下边界，清空单侧表示该侧不限。缺失有效总市值的股票不进入结果。</p>
      <p>偏多 / 偏空按事件方向分类，不确认主力身份。大额挂单可能撤销；重复异动次数不等于资金规模。滚动时间窗口按当前时刻计算，盘后可选择“今日全部”查看。</p>
    </div>

    <el-dialog v-model="watchDialog" title="管理关注列表" width="min(480px, 92vw)">
      <p class="mb-3 text-sm leading-6 text-slate-500">输入沪深主板 A 股6位代码，以换行、空格或逗号分隔，支持 sh / sz 前缀。也可点击事件行的星标关注股票，列表保存在当前浏览器。关注股票仍受市值区间筛选限制。</p>
      <el-input v-model="watchDraft" type="textarea" :rows="8" placeholder="例如：600519，sz000858，002415" aria-label="关注股票代码" @input="watchError = ''" />
      <p v-if="watchError" class="mt-2 text-sm text-red-500" role="alert">{{ watchError }}</p>
      <template #footer><el-button @click="watchDialog = false">取消</el-button><el-button type="primary" @click="saveWatchList">保存</el-button></template>
    </el-dialog>
    <StockChangeDrawer v-if="selectedStock" :key="`${date}:${selectedStock.code}`" :stock="selectedStock" :date="date" @close="selectedStock = null" />
  </section>
</template>

<style scoped>
:deep(.new-change-row) { --el-table-tr-bg-color: #eff6ff; }
</style>
