<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { AuctionItem } from '@/api/auction.types'
import { useAuctionAnalysis } from '@/composables/useAuctionAnalysis'
import { AUCTION_LIMIT, auctionBoard, auctionPct, auctionPhaseLabel, filterAuctionRows, formatAuctionAmount, sortAuctionRows } from '@/utils/auction'
import { formatNumber, formatPercent, formatQuoteTime, formatSigned, trendClass } from '@/utils/quoteFormat'
import { chinaClock } from '@/utils/stockChanges'
import AuctionOverview from './AuctionOverview.vue'
import AuctionWatchlistDialog from './AuctionWatchlistDialog.vue'
import AuctionDetailDrawer from './AuctionDetailDrawer.vue'

const { now, date, pool, watchlist, benchmark, snapshot, rows, symbols, tags, loading, errorMessage, storageError,
  isTradingDay, calendarError, autoRefresh, session, refreshStatus, refresh, saveWatchlist } = useAuctionAnalysis()
const watchlistVisible = ref(false)
const selectedCode = ref('')
const filters = reactive({ query: '', board: '', direction: '', minAmount: null as number | null,
  minVolumeRatio: null as number | null, excludeST: false })
const sortField = ref<keyof AuctionItem>('auction_amount')
const descending = ref(true)
const page = ref(1)
const pageSize = ref(25)
const filteredRows = computed(() => sortAuctionRows(filterAuctionRows(rows.value, filters), sortField.value, descending.value))
const pageRows = computed(() => filteredRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const selectedStock = computed(() => rows.value.find(item => item.thscode === selectedCode.value))
const available = computed(() => snapshot.value?.data_status === 'ready')
const clock = computed(() => chinaClock(now.value).time)
const emptyMessage = computed(() => {
  if (errorMessage.value) return '数据获取失败，请检查上方提示后重试'
  if (isTradingDay.value === false) return '当日非交易日，暂无今日竞价数据'
  if (clock.value < '09:15:00') return '等待 09:15 开盘集合竞价开始'
  if (pool.value === 'watchlist' && !watchlist.value.length) return '自选池为空，请先添加观察股票'
  if (snapshot.value && !available.value) return '竞价数据尚未就绪，请稍后刷新'
  if (available.value && rows.value.length) return '没有符合筛选条件的股票'
  return '当前观察池暂无可用竞价数据'
})

function resetFilters() {
  Object.assign(filters, { query: '', board: '', direction: '', minAmount: null, minVolumeRatio: null, excludeST: false })
}

function onSortChange({ prop, order }: { prop?: string | null; order: string | null }) {
  const allowed: (keyof AuctionItem)[] = ['auction_pct', 'auction_amount', 'auction_volume_ratio', 'auction_turnover_pct', 'float_market_cap']
  sortField.value = order && allowed.includes(prop as keyof AuctionItem) ? prop as keyof AuctionItem : 'auction_amount'
  descending.value = order ? order === 'descending' : true
}

watch([filters, sortField, descending, pageSize], () => { page.value = 1 })
watch(() => filteredRows.value.length, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize.value))) })
watch([pool, date], () => { selectedCode.value = '' })
</script>

<template>
  <section class="space-y-4" aria-label="开盘集合竞价分析">
    <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-4">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-semibold tabular-nums">{{ date }} <span class="ml-1 font-normal text-slate-400">{{ clock }}</span></span>
          <el-tag size="small" :type="isTradingDay === false ? 'info' : 'primary'">{{ isTradingDay === false ? '非交易日' : isTradingDay == null ? '交易日待确认' : session.label }}</el-tag>
          <el-tag v-if="snapshot" size="small" :type="snapshot.auction_phase === 'final' ? 'success' : 'warning'">{{ auctionPhaseLabel(snapshot.auction_phase) }}</el-tag>
        </div>
        <p class="mt-2 text-xs text-slate-400">{{ refreshStatus }}<span v-if="snapshot"> · 接口响应 {{ formatQuoteTime(snapshot.timestamp) }}</span></p>
      </div>
      <div class="flex items-center gap-3"><el-switch v-model="autoRefresh" inline-prompt active-text="自动" inactive-text="手动" aria-label="竞价自动刷新" /><el-button :loading="loading" @click="refresh">刷新竞价</el-button></div>
    </div>

    <el-alert v-if="errorMessage || storageError" :title="errorMessage || storageError" :description="snapshot ? '当前保留上次成功快照，请留意接口响应时间。' : '如未配置 API Key，请点击右上角「设置」。'" type="warning" :closable="false" show-icon />
    <el-alert v-if="calendarError" title="交易日历暂不可用，当前仅支持手动查询，交易日状态待确认。" type="warning" :closable="false" show-icon />
    <el-alert v-if="snapshot && !available" title="竞价数据尚未就绪，请等待上游数据发布后刷新。" type="info" :closable="false" show-icon />
    <el-alert v-if="snapshot?.auction_phase === 'live' && session.stage === 'final'" title="当前仍是实时试算快照，尚未获取终态结果，请刷新竞价。" type="warning" :closable="false" show-icon />

    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-3"><el-radio-group v-model="pool" aria-label="竞价观察池"><el-radio-button value="benchmark">短线风向标</el-radio-button><el-radio-button value="watchlist">我的自选（{{ watchlist.length }}）</el-radio-button></el-radio-group><span class="text-xs text-slate-500">当前查询 {{ symbols.length }} 只 · 统计覆盖观察池，不代表全市场</span></div>
      <el-button @click="watchlistVisible = true">管理自选池</el-button>
    </div>
    <p v-if="pool === 'benchmark'" class="text-xs leading-5 text-slate-400">样本由同花顺短线风向标接口提供，标签沿用数据源；{{ (benchmark?.item.length ?? 0) > AUCTION_LIMIT ? `共 ${benchmark!.item.length} 只，本页按接口顺序观察前 ${AUCTION_LIMIT} 只。` : `单次最多观察 ${AUCTION_LIMIT} 只。` }}当日样本可能随数据发布变化。</p>

    <AuctionOverview :rows="rows" :requested="symbols.length" :phase-index="session.index" :trading="isTradingDay" :available="available" />

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div class="space-y-4 border-b border-slate-100 p-4">
        <div class="flex flex-wrap items-center justify-between gap-3"><div><h2 class="text-sm font-semibold">竞价观察明细</h2><p class="mt-1 text-xs text-slate-400">默认按竞价金额降序 · 点击列头排序 · 概览统计不随筛选变化</p></div><el-button text @click="resetFilters">重置筛选</el-button></div>
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div class="space-y-1.5"><p class="text-xs text-slate-500">搜索股票</p><el-input v-model="filters.query" clearable placeholder="股票名称 / 代码" aria-label="筛选股票名称或代码" /></div>
          <div class="space-y-1.5"><p class="text-xs text-slate-500">上市板块</p><el-select v-model="filters.board" clearable placeholder="全部板块" aria-label="筛选上市板块"><el-option v-for="board in ['主板', '创业板', '科创板', '北交所']" :key="board" :label="board" :value="board" /></el-select></div>
          <div class="space-y-1.5"><p class="text-xs text-slate-500">竞价金额下限 / 万元</p><el-input-number v-model="filters.minAmount" :min="0" :controls="false" class="!w-full" placeholder="不限" aria-label="最低竞价金额，万元" /></div>
          <div class="space-y-1.5"><p class="text-xs text-slate-500">竞价量比下限</p><el-input-number v-model="filters.minVolumeRatio" :min="0" :precision="2" :controls="false" class="!w-full" placeholder="不限" aria-label="最低竞价量比" /></div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <el-radio-group v-model="filters.direction" size="small" aria-label="筛选竞价强弱"><el-radio-button value="">全部</el-radio-button><el-radio-button value="high">高开</el-radio-button><el-radio-button value="strong">高开 ≥3%</el-radio-button><el-radio-button value="flat">平开</el-radio-button><el-radio-button value="low">低开</el-radio-button><el-radio-button value="weak">低开 ≤-3%</el-radio-button></el-radio-group>
          <el-checkbox v-model="filters.excludeST">排除 ST / 退市标识</el-checkbox>
        </div>
      </div>

      <el-table v-loading="loading" :data="pageRows" row-key="thscode" stripe max-height="580" :default-sort="{ prop: 'auction_amount', order: 'descending' }" :empty-text="loading ? '正在获取竞价数据…' : emptyMessage" @sort-change="onSortChange">
        <el-table-column type="index" label="#" width="52" :index="(index: number) => (page - 1) * pageSize + index + 1" />
        <el-table-column label="股票 / 板块" min-width="170" fixed="left">
          <template #default="{ row }"><button class="text-left" type="button" @click="selectedCode = row.thscode"><span class="font-medium text-slate-700 hover:text-blue-600">{{ row.name }}</span><span class="mt-0.5 block text-xs text-slate-400">{{ row.thscode }} · {{ auctionBoard(row.thscode) }}</span></button></template>
        </el-table-column>
        <el-table-column prop="auction_pct" label="竞价涨幅" width="115" sortable="custom" align="right"><template #default="{ row }"><span class="font-medium tabular-nums" :class="trendClass(auctionPct(row))">{{ formatSigned(auctionPct(row), '%') }}</span></template></el-table-column>
        <el-table-column label="竞价价 / 元" width="115" align="right"><template #default="{ row }">{{ row.auction_price > 0 ? formatNumber(row.auction_price) : '--' }}</template></el-table-column>
        <el-table-column prop="auction_amount" label="竞价额 / 元" width="130" sortable="custom" align="right"><template #default="{ row }"><span class="tabular-nums">{{ formatAuctionAmount(row.auction_amount) }}</span></template></el-table-column>
        <el-table-column prop="auction_volume_ratio" label="竞价量比" width="120" sortable="custom" align="right"><template #default="{ row }"><span class="tabular-nums" :class="row.auction_volume_ratio >= 2 ? 'font-semibold text-blue-600' : ''">{{ formatNumber(row.auction_volume_ratio) }}</span></template></el-table-column>
        <el-table-column prop="auction_turnover_pct" label="竞价换手率" width="130" sortable="custom" align="right"><template #default="{ row }"><span :class="trendClass(row.auction_turnover_pct)">{{ formatPercent(row.auction_turnover_pct) }}</span></template></el-table-column>
        <el-table-column label="占昨成交量" width="120" align="right"><template #default="{ row }"><span :class="trendClass(row.auction_yesterday_ratio_pct)">{{ formatPercent(row.auction_yesterday_ratio_pct) }}</span></template></el-table-column>
        <el-table-column prop="float_market_cap" label="流通市值 / 元" width="145" sortable="custom" align="right"><template #default="{ row }">{{ formatAuctionAmount(row.float_market_cap) }}</template></el-table-column>
        <el-table-column label="风向标标签" min-width="165"><template #default="{ row }"><div v-if="tags.get(row.thscode)?.length" class="flex flex-wrap gap-1"><el-tag v-for="tag in tags.get(row.thscode)" :key="tag" type="info" size="small">{{ tag }}</el-tag></div><span v-else class="text-slate-400">--</span></template></el-table-column>
        <el-table-column label="操作" width="75" fixed="right" align="center"><template #default="{ row }"><el-button link type="primary" @click="selectedCode = row.thscode">详情</el-button></template></el-table-column>
      </el-table>

      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3"><p class="text-xs text-slate-400">符合筛选 {{ filteredRows.length }} 只 / 已返回 {{ rows.length }} 只 / 查询 {{ symbols.length }} 只</p><el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="filteredRows.length" :page-sizes="[25, 50, 100]" :pager-count="5" layout="prev, pager, next, sizes" small /></div>
    </div>

    <div class="rounded-xl border border-slate-200 bg-slate-100/60 px-4 py-3 text-xs leading-6 text-slate-500">
      <p><span class="font-medium text-slate-700">观察口径：</span>同花顺开盘集合竞价，09:15—09:25 展示实时试算，09:25 起查询终态；终态以数据源发布状态为准。接口响应时间不代表上游行情时间，当前页面仅查询今日，不提供历史竞价回放。</p>
      <p><span class="font-medium text-slate-700">指标说明：</span>概览只统计当前观察池，竞价金额按元展示；竞价涨幅和换手率为百分比原值。竞价价无效或涨幅缺失的标的不参与高低开统计，缺失指标显示「--」。金额和量比不等同于主力净流入；高开不代表开盘后继续上涨，页面用于盘面观察，非投资建议。</p>
    </div>

    <AuctionWatchlistDialog v-model="watchlistVisible" :symbols="watchlist" :save="saveWatchlist" />
    <AuctionDetailDrawer v-if="selectedStock" :stock="selectedStock" :tags="tags.get(selectedStock.thscode) ?? []" :phase="snapshot?.auction_phase ?? ''" @close="selectedCode = ''" />
  </section>
</template>
