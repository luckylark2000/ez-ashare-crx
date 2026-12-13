<script setup lang="ts">
import { computed } from 'vue'
import type { AuctionItem } from '@/api/auction.types'
import { AUCTION_STEPS, formatAuctionAmount, summarizeAuction } from '@/utils/auction'
import { formatPercent, formatSigned, trendClass } from '@/utils/quoteFormat'

const props = defineProps<{ rows: AuctionItem[]; requested: number; phaseIndex: number; trading: boolean | null; available: boolean }>()
const summary = computed(() => summarizeAuction(props.rows))
const maxBucket = computed(() => Math.max(1, ...summary.value.distribution.map(item => item.count)))
const leaders = computed(() => props.rows.filter(item => item.auction_price != null && item.auction_price > 0 && item.auction_amount != null && Number.isFinite(item.auction_amount) && item.auction_amount > 0)
  .sort((a, b) => b.auction_amount! - a.auction_amount!).slice(0, 5))
</script>

<template>
  <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <p class="text-xs text-slate-500">有效竞价 / 查询样本</p>
      <p class="mt-2 text-2xl font-semibold tabular-nums">{{ available ? summary.count : '--' }} <span class="text-sm font-normal text-slate-400">/ {{ requested }}</span></p>
      <p class="mt-2 text-xs text-slate-400">有正竞价价格且涨跌幅有效的标的</p>
    </article>
    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <p class="text-xs text-slate-500">样本竞价金额 / 元</p>
      <p class="mt-2 text-2xl font-semibold tabular-nums">{{ available ? formatAuctionAmount(summary.amount) : '--' }}</p>
      <p class="mt-2 text-xs text-slate-400">{{ available ? `${summary.amountCount} 只有效金额样本` : '等待有效数据' }}</p>
    </article>
    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <p class="text-xs text-slate-500">高开占比</p>
      <p class="mt-2 text-2xl font-semibold tabular-nums" :class="trendClass(available ? summary.highRate : null)">{{ available ? formatPercent(summary.highRate) : '--' }}</p>
      <p class="mt-2 text-xs"><span class="text-red-500">高开 {{ available ? summary.high : '--' }}</span><span class="mx-2 text-green-600">低开 {{ available ? summary.low : '--' }}</span><span class="text-slate-400">平开 {{ available ? summary.flat : '--' }}</span></p>
    </article>
    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <p class="text-xs text-slate-500">竞价涨幅中位数</p>
      <p class="mt-2 text-2xl font-semibold tabular-nums" :class="trendClass(available ? summary.median : null)">{{ available ? formatSigned(summary.median, '%') : '--' }}</p>
      <p class="mt-2 text-xs text-slate-400">量比 ≥2：{{ available ? summary.expanded : '--' }} 只 · 高开 ≥3%：{{ available ? summary.strong : '--' }} 只</p>
    </article>
  </div>

  <div class="grid gap-4 lg:grid-cols-3">
    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <div class="mb-4 flex items-center justify-between"><h2 class="text-sm font-semibold">竞价涨幅分布</h2><span class="text-xs text-slate-400">观察池 · 筛选前</span></div>
      <div class="space-y-2.5" role="img" :aria-label="available ? `竞价分布：高开${summary.high}只，低开${summary.low}只，平开${summary.flat}只` : '尚无有效竞价分布'">
        <div v-for="bucket in summary.distribution" :key="bucket.label" class="flex items-center gap-3 text-xs">
          <span class="w-24 shrink-0 text-right tabular-nums text-slate-500">{{ bucket.label }}</span>
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full transition-all" :class="bucket.color" :style="{ width: `${bucket.count / maxBucket * 100}%` }" /></div>
          <span class="w-7 text-right tabular-nums text-slate-500">{{ available ? bucket.count : '--' }}</span>
        </div>
      </div>
    </article>

    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <div class="mb-3 flex items-center justify-between"><h2 class="text-sm font-semibold">竞价金额前五</h2><span class="text-xs text-slate-400">观察池内排名</span></div>
      <ol v-if="leaders.length" class="space-y-3">
        <li v-for="(stock, index) in leaders" :key="stock.thscode" class="flex items-center gap-3 text-sm">
          <span class="w-4 text-xs tabular-nums text-slate-400">{{ index + 1 }}</span>
          <div class="min-w-0 flex-1"><p class="truncate text-slate-700">{{ stock.name }}</p><div class="mt-1 h-1 rounded-full bg-slate-100"><div class="h-1 rounded-full bg-blue-400" :style="{ width: `${stock.auction_amount! / leaders[0]!.auction_amount! * 100}%` }" /></div></div>
          <span class="text-xs tabular-nums text-slate-600">{{ formatAuctionAmount(stock.auction_amount) }}</span>
        </li>
      </ol>
      <div v-else class="flex h-36 items-center justify-center text-xs text-slate-400">暂无有效竞价金额</div>
    </article>

    <article class="rounded-xl border border-slate-200 bg-white p-4">
      <div class="mb-3 flex items-center justify-between"><h2 class="text-sm font-semibold">开盘竞价阶段</h2><span class="text-xs text-slate-400">北京时间</span></div>
      <ol class="space-y-3">
        <li v-for="(step, index) in AUCTION_STEPS" :key="step.time" class="flex items-start gap-3">
          <span class="mt-1.5 size-2 shrink-0 rounded-full" :class="trading === true && phaseIndex === index ? 'bg-blue-600 ring-4 ring-blue-50' : 'bg-slate-200'" />
          <div><p class="text-xs" :class="trading === true && phaseIndex === index ? 'font-semibold text-blue-600' : 'text-slate-600'">{{ step.time }} <span class="ml-2">{{ step.title }}</span></p><p class="mt-1 text-[11px] leading-4 text-slate-400">{{ step.description }}</p></div>
        </li>
      </ol>
    </article>
  </div>
</template>
