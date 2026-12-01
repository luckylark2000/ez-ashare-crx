<script setup lang="ts">
import { computed } from 'vue'
import type { IndexLevelAnalysis, PriceZone } from '@/utils/indexLevels'
import { INDEX_LEVEL_RULES } from '@/utils/indexLevels'
import { formatNumber, formatSigned, trendClass } from '@/utils/quoteFormat'

const props = defineProps<{
  analysis: IndexLevelAnalysis | null
  loading: boolean
  errorMessage: string
}>()
defineEmits<{ retry: [] }>()

const groups = computed(() => [
  { title: '支撑区域', zones: props.analysis?.supports ?? [], color: 'text-green-700', background: 'bg-green-50/60' },
  { title: '压力区域', zones: props.analysis?.resistances ?? [], color: 'text-red-600', background: 'bg-red-50/60' },
])
function formatZone(zone: PriceZone) {
  return formatNumber(zone.low) === formatNumber(zone.high)
    ? formatNumber(zone.low)
    : `${formatNumber(zone.low)}～${formatNumber(zone.high)}`
}
</script>

<template>
  <section class="mt-5 border-t border-slate-100 pt-4" aria-labelledby="index-levels-title" :aria-busy="loading">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="index-levels-title" class="text-sm font-semibold text-slate-800">支撑与压力</h2>
      <span class="text-xs text-slate-400">日线结构 · 盘中参考</span>
    </div>

    <p v-if="loading && !analysis" class="mt-3 text-xs text-slate-500" role="status">正在获取日线并计算参考区域…</p>
    <div v-if="errorMessage" class="mt-3 flex items-start justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2" role="alert">
      <p class="text-xs leading-5 text-amber-700">{{ errorMessage }}{{ analysis ? ' 当前保留已计算区域。' : '' }}</p>
      <el-button size="small" link type="primary" :loading="loading" @click="$emit('retry')">重试</el-button>
    </div>

    <template v-if="analysis">
      <p class="mt-2 text-xs leading-5 text-slate-400">
        行情日 {{ analysis.sessionDate }} · 日线截至 {{ analysis.baseDate }} · {{ analysis.barCount }} 根
      </p>
      <div class="mt-3 grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
        <div v-for="group in groups" :key="group.title" class="min-w-0 rounded-xl p-3" :class="group.background">
          <h3 class="text-xs font-semibold" :class="group.color">{{ group.title }}</h3>
          <div v-for="(zone, index) in group.zones" :key="`${zone.low}-${zone.high}`" class="mt-3 border-t border-white/80 pt-2 first-of-type:mt-2 first-of-type:border-0 first-of-type:pt-0">
            <div class="flex items-center justify-between gap-1 text-xs text-slate-500">
              <span>{{ index === 0 ? '近端' : '下一组' }}</span>
              <span :class="trendClass(zone.distancePercent)">{{ formatSigned(zone.distancePercent, '%') }}</span>
            </div>
            <p class="mt-1 break-words text-sm font-semibold tabular-nums" :class="group.color">{{ formatZone(zone) }}</p>
            <p class="mt-1 text-xs text-slate-500">{{ zone.evidence.length }} 项依据</p>
            <ul class="mt-1 space-y-1 text-xs leading-4 text-slate-500">
              <li v-for="evidence in zone.evidence" :key="evidence.label" class="break-words">
                {{ evidence.label }} <span class="tabular-nums">{{ formatNumber(evidence.price) }}</span>
              </li>
            </ul>
          </div>
          <p v-if="!group.zones.length" class="mt-2 text-xs leading-5 text-slate-500">观察窗口内暂无候选区域</p>
        </div>
      </div>

      <div v-for="zone in analysis.activeZones" :key="zone.low" class="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-700">
        当前争夺区 {{ formatZone(zone) }}：现价已进入区域，等待离开后再归类为支撑或压力。
        <ul class="mt-1 text-blue-600">
          <li v-for="evidence in zone.evidence" :key="evidence.label">{{ evidence.label }} {{ formatNumber(evidence.price) }}</li>
        </ul>
      </div>

      <el-collapse class="mt-3">
        <el-collapse-item title="计算规则与参数" name="rules">
          <div class="space-y-2 text-xs leading-5 text-slate-500">
            <p>固定使用行情日期之前最近 {{ INDEX_LEVEL_RULES.lookback }} 根完整日线；不足 {{ INDEX_LEVEL_RULES.minBars }} 根不计算。指数使用不复权点位，当日未收盘 K 线不参与历史指标。</p>
            <p>候选点：前一交易日高低点、枢轴 P/S1/S2/R1/R2、MA20/MA60、布林上下轨、已确认历史高低点，以及当日有成交时的实时高低点。</p>
            <p>枢轴使用前一交易日 H（最高）、L（最低）、C（收盘）：P=(H+L+C)/3；S1=2P−H；S2=P−(H−L)；R1=2P−L；R2=P+(H−L)。</p>
            <p class="tabular-nums">P {{ formatNumber(analysis.pivot.p) }} · S1 {{ formatNumber(analysis.pivot.s1) }} · S2 {{ formatNumber(analysis.pivot.s2) }} · R1 {{ formatNumber(analysis.pivot.r1) }} · R2 {{ formatNumber(analysis.pivot.r2) }}</p>
            <p>MA(N)=最近 N 日收盘均值。布林上下轨=MA20±2×最近20日收盘价总体标准差。历史高点须严格高于左右各 {{ INDEX_LEVEL_RULES.swingWindow }} 根最高价，低点反之；右侧日线完成后才确认。</p>
            <p>TR=max(H−L, |H−前收|, |L−前收|)；ATR14 按 SDK 的 Wilder 平滑计算，使用本观察窗口初始化。候选点按价格升序合并，每组最高与最低价差不超过 0.25×ATR14。</p>
            <p class="tabular-nums">当前 ATR14 {{ formatNumber(analysis.atr) }} 点 · 合并阈值 {{ formatNumber(analysis.tolerance) }} 点。区间边界为组内最低/最高候选价，单点直接显示点位。</p>
            <p>整体低于现价的区域归为支撑，高于现价的归为压力，分别按距离取最近 {{ INDEX_LEVEL_RULES.levelsPerSide }} 组；包含现价的单列为争夺区。百分比为最近区域边界相对现价的距离。依据数量表示候选点数量，不代表成功概率。</p>
          </div>
        </el-collapse-item>
      </el-collapse>
      <p class="mt-2 text-xs leading-5 text-slate-400">日线由 stock-sdk 获取。参考区域随现价变化，不代表必然止跌或回落；当日高低点仍会更新。</p>
    </template>
    <p v-else-if="!loading && !errorMessage" class="mt-3 text-xs text-slate-400">获取有效行情后展示参考区域</p>
  </section>
</template>
