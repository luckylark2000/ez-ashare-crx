<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import {
  CHANGE_CATEGORIES, buildBullishStocks, bullishTransitions, changeQuoteContext, chinaClock, validBullishFilter,
  type ChangeEvent, type ChangeQuote,
} from '@/utils/stockChanges'
import { formatAmount, formatNumber, formatQuoteTime, formatSigned, trendClass } from '@/utils/quoteFormat'

const props = defineProps<{
  events: ChangeEvent[]
  dayEvents: ChangeEvent[]
  now: number
  date: string
  minutes: number
  quotes: ReadonlyMap<string, ChangeQuote>
  updatedAt: string
  scopeKey: string
  loading: boolean
  initialized: boolean
  watchedSet: ReadonlySet<string>
  newIds: ReadonlySet<string>
}>()
const ratio = defineModel<number | undefined>('ratio', { required: true })
const minCount = defineModel<number | undefined>('minCount', { required: true })
const recentOnly = defineModel<boolean>('recentOnly', { required: true })
defineEmits<{ select: [stock: { code: string; name: string }]; toggleWatch: [code: string] }>()

const page = ref(1)
const pageSize = ref(10)
const showCategories = ref(false)
const showQuotes = ref(true)
const locked = ref(false)
const lockedAt = ref('')
const alertsEnabled = ref(false)
const alerts = ref<{ id: string; code: string; name: string; reason: string; time: string }[]>([])
const alertCooldown = new Map<string, number>()
const valid = computed(() => validBullishFilter(ratio.value, minCount.value))
const liveStocks = computed(() => buildBullishStocks(props.events, props.dayEvents, props.now, ratio.value, minCount.value, recentOnly.value)
  .map(stock => ({ ...stock, quote: changeQuoteContext(props.quotes.get(stock.code), props.date) })))
const frozenStocks = shallowRef<typeof liveStocks.value>([])
const stocks = computed(() => locked.value ? frozenStocks.value : liveStocks.value)
const pageRows = computed(() => stocks.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const rangeLabel = computed(() => props.minutes ? `近${props.minutes}分钟` : '今日累计')
const emptyText = computed(() => {
  if (!valid.value) return '请填写有效的筛选条件'
  if (!props.initialized) return props.loading ? '正在获取盘中异动…' : '尚未取得数据，请点击刷新数据'
  return recentOnly.value ? '当前范围没有同时满足近15分钟条件的股票' : '当前范围内没有符合条件的股票，可调整倍数或最少方向事件数'
})

watch(locked, value => {
  if (value) {
    frozenStocks.value = liveStocks.value
    lockedAt.value = chinaClock(props.now).time
  } else frozenStocks.value = []
}, { flush: 'sync' })
watch([ratio, minCount, recentOnly, () => props.scopeKey, () => props.date], () => { locked.value = false; page.value = 1 })
watch(pageSize, () => { page.value = 1 })
watch(() => stocks.value.length, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize.value))) })
watch(() => props.updatedAt, () => {
  if (!alertsEnabled.value || !props.initialized) return
  const changes = bullishTransitions(props.events, props.dayEvents, props.newIds, props.now, ratio.value, minCount.value, recentOnly.value)
  for (const change of changes) {
    if (!props.watchedSet.has(change.code)) continue
    const key = `${change.code}:${change.kind}`
    if (props.now - (alertCooldown.get(key) ?? 0) < 5 * 60_000) continue
    alertCooldown.set(key, props.now)
    alerts.value = [{ ...change, id: `${props.now}:${key}`, time: chinaClock(props.now).time }, ...alerts.value].slice(0, 5)
  }
})
watch([ratio, minCount, recentOnly, () => props.scopeKey, () => props.date, alertsEnabled], () => {
  alerts.value = []
  alertCooldown.clear()
})
</script>

<template>
  <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="偏多优势股票">
    <div class="space-y-3 border-b border-slate-100 p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-semibold text-slate-800">偏多优势 <span class="ml-1 text-sm font-normal tabular-nums text-slate-400">{{ stocks.length }} 只 · {{ rangeLabel }}</span></h2>
        <div class="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span>异动总数降序 · 同次数按最近异动倒序</span>
          <el-switch v-model="locked" :disabled="!initialized || !valid" active-text="锁定列表" aria-label="锁定偏多列表" />
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label class="flex items-center gap-2 text-sm text-slate-600">
          偏多 / 偏空至少
          <el-input-number v-model="ratio" :min="1.1" :step="0.1" :precision="1" class="!w-36" aria-label="偏多相对偏空的最低倍数" />
          倍
        </label>
        <label class="flex items-center gap-2 text-sm text-slate-600">
          最少方向事件
          <el-input-number v-model="minCount" :min="0" :step="1" :precision="0" class="!w-36" aria-label="最少方向事件数" />
          次
        </label>
        <el-checkbox v-model="recentOnly">近15分钟仍达标</el-checkbox>
        <el-checkbox v-model="showQuotes">行情背景</el-checkbox>
        <el-checkbox v-model="showCategories">分类明细</el-checkbox>
        <el-checkbox v-model="alertsEnabled">关注股状态提醒</el-checkbox>
      </div>
      <p v-if="!valid" class="text-xs text-red-500" role="alert">倍数须大于 1，最少方向事件数须为不小于 0 的整数，两项均不能为空。</p>
      <p class="text-xs leading-5 text-slate-400">最少方向事件＝偏多＋偏空；未分类仅计入总数。统计保留所选类别的完整双向事件，不受明细类型、方向和“仅本轮新增”影响。近5/15分钟按当前北京时间独立计算，15分钟达标使用同一倍数与样本门槛，盘后会随窗口自然清空。</p>
      <p v-if="locked" class="rounded bg-amber-50 px-3 py-2 text-xs text-amber-700" role="status">已锁定 {{ lockedAt }} 的排名、统计和行情；后台继续获取数据，取消锁定后同步。修改范围或偏多条件将解除锁定。</p>
      <p v-else-if="showQuotes" class="text-xs text-slate-400">最近获取 {{ updatedAt || '--' }} · 行情来自腾讯最新快照，逐股时间见末列；跨日、时间不明及无效价格显示“--”。</p>
      <div v-if="alertsEnabled" class="rounded bg-blue-50 px-3 py-2 text-xs leading-6 text-slate-600" role="status">
        <div class="flex items-center justify-between gap-2"><span>关注股状态变化 · 仅本页提示，同股票同状态5分钟内不重复</span><el-button v-if="alerts.length" link type="primary" @click="alerts = []">清空</el-button></div>
        <p v-if="!alerts.length" class="text-slate-400">等待新增事件触发：进入偏多优势、失去优势、近15分钟转为偏空。首次加载与窗口自然过期不提醒。</p>
        <p v-for="item in alerts" :key="item.id"><span class="mr-2 tabular-nums text-slate-400">{{ item.time }}</span><button type="button" class="mr-2 text-blue-600 hover:underline" @click="$emit('select', { code: item.code, name: item.name })">{{ item.name }}</button>{{ item.reason }}</p>
      </div>
    </div>
    <el-table v-loading="loading && !initialized" :data="pageRows" row-key="code" stripe max-height="540" :empty-text="emptyText">
      <el-table-column label="关注" width="60" align="center" fixed="left">
        <template #default="{ row }">
          <button type="button" class="px-2 py-1 text-lg" :class="watchedSet.has(row.code) ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'" :aria-label="`${watchedSet.has(row.code) ? '取消关注' : '关注'}${row.name}`" :aria-pressed="watchedSet.has(row.code)" @click="$emit('toggleWatch', row.code)">{{ watchedSet.has(row.code) ? '★' : '☆' }}</button>
        </template>
      </el-table-column>
      <el-table-column label="股票" min-width="150" fixed="left">
        <template #default="{ row, $index }">
          <button type="button" class="text-left hover:text-blue-600" @click="$emit('select', { code: row.code, name: row.name })">
            <span class="block font-medium"><span class="mr-2 text-xs tabular-nums text-slate-400">{{ (page - 1) * pageSize + $index + 1 }}</span>{{ row.name }}</span>
            <span class="text-xs tabular-nums text-slate-400">{{ row.code }}</span>
          </button>
        </template>
      </el-table-column>
      <el-table-column label="异动总数" width="100" align="right">
        <template #default="{ row }"><span class="font-semibold tabular-nums">{{ row.count }}</span><span class="mt-1 block text-xs text-slate-400">方向 {{ row.up + row.down }}</span></template>
      </el-table-column>
      <el-table-column label="范围多 / 空" width="110" align="right">
        <template #default="{ row }"><span class="tabular-nums text-red-500">{{ row.up }}</span><span class="mx-1 text-slate-300">/</span><span class="tabular-nums text-green-600">{{ row.down }}</span></template>
      </el-table-column>
      <el-table-column label="偏多 / 偏空" width="115" align="right">
        <template #default="{ row }"><span class="tabular-nums text-red-500">{{ row.down === 0 ? '仅偏多' : `${(row.up / row.down).toFixed(2)} 倍` }}</span></template>
      </el-table-column>
      <el-table-column v-if="minutes" label="今日多 / 空" width="110" align="right">
        <template #default="{ row }"><span class="tabular-nums text-red-500">{{ row.daily.up }}</span><span class="mx-1 text-slate-300">/</span><span class="tabular-nums text-green-600">{{ row.daily.down }}</span></template>
      </el-table-column>
      <el-table-column label="近5分钟多 / 空" width="130" align="right">
        <template #default="{ row }"><span class="tabular-nums text-red-500">{{ row.recent5.up }}</span><span class="mx-1 text-slate-300">/</span><span class="tabular-nums text-green-600">{{ row.recent5.down }}</span></template>
      </el-table-column>
      <el-table-column label="近15分钟" width="125" align="center">
        <template #default="{ row }">
          <span class="rounded px-2 py-1 text-xs" :class="row.recentQualified ? 'bg-red-50 text-red-500' : row.recentStatus === '偏空占优' ? 'bg-green-50 text-green-600' : 'bg-slate-100 text-slate-500'">{{ row.recentStatus }}</span>
          <span class="mt-2 block text-xs tabular-nums"><span class="text-red-500">多 {{ row.recent15.up }}</span><span class="ml-2 text-green-600">空 {{ row.recent15.down }}</span></span>
        </template>
      </el-table-column>
      <el-table-column label="最近偏多" width="105" align="right">
        <template #default="{ row }"><span class="font-mono text-xs tabular-nums">{{ row.latestUp || '--' }}</span></template>
      </el-table-column>
      <el-table-column v-if="showQuotes" label="最新价 / 涨跌幅" width="135" align="right">
        <template #default="{ row }"><span class="tabular-nums">{{ formatNumber(row.quote.price) }}</span><span class="mt-1 block text-xs tabular-nums" :class="trendClass(row.quote.changePercent)">{{ formatSigned(row.quote.changePercent, '%') }}</span></template>
      </el-table-column>
      <el-table-column v-if="showQuotes" label="距日高" width="105" align="right">
        <template #default="{ row }"><span class="tabular-nums" :class="trendClass(row.quote.highDrawdown)">{{ formatSigned(row.quote.highDrawdown, '%') }}</span></template>
      </el-table-column>
      <el-table-column v-if="showQuotes" label="成交额 / 换手率" width="155" align="right">
        <template #default="{ row }"><span class="tabular-nums">{{ formatAmount(row.quote.amount) }}</span><span class="mt-1 block text-xs tabular-nums" :class="trendClass(row.quote.turnoverRate)">{{ formatSigned(row.quote.turnoverRate, '%') }}</span></template>
      </el-table-column>
      <el-table-column v-if="showQuotes" label="总市值 / 亿元" width="125" align="right">
        <template #default="{ row }"><span class="tabular-nums">{{ formatNumber(row.quote.marketCap) }}</span></template>
      </el-table-column>
      <template v-if="showCategories">
        <el-table-column v-for="item in CHANGE_CATEGORIES" :key="item.value" :label="`${item.label}多/空`" width="135" align="right">
          <template #default="{ row }"><span class="tabular-nums text-red-500">{{ row.categories[item.value].up }}</span><span class="mx-1 text-slate-300">/</span><span class="tabular-nums text-green-600">{{ row.categories[item.value].down }}</span></template>
        </el-table-column>
      </template>
      <el-table-column v-if="showQuotes" label="行情时间" width="175" align="right">
        <template #default="{ row }"><span class="text-xs tabular-nums text-slate-400">{{ formatQuoteTime(row.quote.timestamp) }}</span><span v-if="!row.quote.current" class="mt-1 block text-xs text-amber-600">{{ row.quote.timestamp == null ? '时间未知' : '非当日行情' }}</span></template>
      </el-table-column>
    </el-table>
    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
      <p class="text-xs text-slate-400">符合条件 {{ stocks.length }} 只 · 点击股票查看当日明细 · 次数不代表资金规模或上涨概率</p>
      <el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="stocks.length" :page-sizes="[10, 20, 50]" :pager-count="5" layout="prev, pager, next, sizes" small />
    </div>
  </section>
</template>
