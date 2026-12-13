<script setup lang="ts">
import type { AuctionItem } from '@/api/auction.types'
import { auctionBoard, auctionPct, auctionPhaseLabel, formatAuctionAmount } from '@/utils/auction'
import { formatNumber, formatPercent, formatSigned, trendClass } from '@/utils/quoteFormat'

defineProps<{ stock: AuctionItem; tags: string[]; phase: string }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <el-drawer :model-value="true" :title="`${stock.name} · 竞价详情`" size="min(640px, 100vw)" @update:model-value="$emit('close')">
    <div class="space-y-5">
      <div class="rounded-xl bg-slate-50 p-5">
        <div class="flex items-center justify-between text-xs text-slate-500"><span>{{ stock.thscode }} · {{ auctionBoard(stock.thscode) }}</span><span>{{ auctionPhaseLabel(phase) }}</span></div>
        <div class="mt-4 flex items-end gap-6"><div><p class="text-xs text-slate-400">竞价涨幅</p><p class="mt-1 text-3xl font-semibold tabular-nums" :class="trendClass(auctionPct(stock))">{{ formatSigned(auctionPct(stock), '%') }}</p></div><div><p class="text-xs text-slate-400">竞价价格 / 元</p><p class="mt-1 text-xl font-semibold tabular-nums">{{ stock.auction_price != null && stock.auction_price > 0 ? formatNumber(stock.auction_price) : '--' }}</p></div></div>
        <div v-if="tags.length" class="mt-4 flex flex-wrap gap-2"><el-tag v-for="tag in tags" :key="tag" size="small" type="info">{{ tag }}</el-tag></div>
      </div>
      <el-descriptions title="价格与成交" :column="2" border>
        <el-descriptions-item label="竞价金额 / 元">{{ formatAuctionAmount(stock.auction_amount) }}</el-descriptions-item>
        <el-descriptions-item label="竞价量比">{{ formatNumber(stock.auction_volume_ratio) }}</el-descriptions-item>
        <el-descriptions-item label="竞价换手率"><span :class="trendClass(stock.auction_turnover_pct)">{{ formatPercent(stock.auction_turnover_pct) }}</span></el-descriptions-item>
        <el-descriptions-item label="占昨日成交量"><span :class="trendClass(stock.auction_yesterday_ratio_pct)">{{ formatPercent(stock.auction_yesterday_ratio_pct) }}</span></el-descriptions-item>
        <el-descriptions-item label="前收盘价 / 元">{{ formatNumber(stock.pre_close_price) }}</el-descriptions-item>
        <el-descriptions-item label="开盘价 / 元">{{ formatNumber(stock.open_price) }}</el-descriptions-item>
        <el-descriptions-item label="流通市值 / 元">{{ formatAuctionAmount(stock.float_market_cap) }}</el-descriptions-item>
        <el-descriptions-item label="快照最新价 / 元">{{ formatNumber(stock.last_price) }}</el-descriptions-item>
        <el-descriptions-item label="竞价成交量">{{ formatNumber(stock.auction_volume) }}</el-descriptions-item>
        <el-descriptions-item label="未匹配量">{{ formatNumber(stock.auction_unmatched) }}</el-descriptions-item>
      </el-descriptions>
      <div class="rounded-xl border border-slate-200 p-4 text-xs leading-6 text-slate-500">
        <p class="font-medium text-slate-700">指标解读</p>
        <p>涨幅反映相对前收盘的价格表现；竞价金额、换手率与量比反映成交参与度，应结合流通市值一起观察。</p>
        <p>占昨日成交量是比例，不是涨幅；量比为上游计算指标。竞价量和未匹配量保留上游原值，接口未明确量单位及未匹配方向，不将其解释为买盘、卖盘或封单。</p>
        <p>详情沿用列表所示快照，最新价不单独实时刷新。竞价试算在最终撮合前可能变化。</p>
      </div>
    </div>
  </el-drawer>
</template>
