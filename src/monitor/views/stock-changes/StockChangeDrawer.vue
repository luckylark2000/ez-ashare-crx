<script setup lang="ts">
import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { StockSDK, type IndividualStockChangeItem } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'
import { changeDescription, changeMeta, directionClass, directionLabel } from '@/utils/stockChanges'
import { formatNumber, formatSigned, trendClass } from '@/utils/quoteFormat'

const props = defineProps<{ stock: { code: string; name: string }; date: string }>()
defineEmits<{ close: [] }>()
const controller = new AbortController()
const sdk = new StockSDK({ timeout: 12_000, retry: { maxRetries: 1, baseDelay: 500 }, signal: controller.signal })
const events = shallowRef<IndividualStockChangeItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
const updatedAt = ref('')

async function load() {
  if (loading.value || controller.signal.aborted) return
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await sdk.marketEvent.individualChanges(props.stock.code, { date: props.date })
    if (controller.signal.aborted) return
    events.value = [...result].sort((a, b) => b.time.localeCompare(a.time))
    updatedAt.value = new Date().toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
  } catch (error) {
    if (controller.signal.aborted) return
    errorMessage.value = getSdkErrorCode(error) === 'TIMEOUT' ? '个股异动查询超时，请重试。' : '个股异动暂时无法获取，请重试。'
  } finally { loading.value = false }
}
onMounted(() => { void load() })
onScopeDispose(() => controller.abort())
</script>

<template>
  <el-drawer :model-value="true" size="min(760px, 100vw)" :title="`${stock.name} · 个股异动`" @update:model-value="$emit('close')">
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
        <div>
          <p class="font-medium text-slate-800">{{ stock.code }} <span class="ml-2 text-sm font-normal text-slate-500">{{ date }}</span></p>
          <p class="mt-1 text-xs text-slate-500">按事件触发时间倒序 · {{ events.length }} 条<span v-if="updatedAt"> · 更新于 {{ updatedAt }}</span></p>
        </div>
        <el-button :loading="loading" @click="load">刷新明细</el-button>
      </div>
      <el-alert v-if="errorMessage" :title="errorMessage" type="warning" :closable="false" show-icon />
      <p class="text-xs leading-5 text-slate-500">价格和涨跌幅为事件触发时的数据。个股接口与全市场接口的覆盖范围可能不同；此处需手动刷新。</p>
      <el-table v-loading="loading" :data="events" max-height="600" stripe empty-text="该股票当日暂无可用异动记录">
        <el-table-column prop="time" label="触发时间" width="100" />
        <el-table-column label="异动事件" min-width="130">
          <template #default="{ row }">
            <el-tooltip :content="changeDescription(row.changeType)" placement="top">
              <span :class="directionClass(changeMeta(row.changeType)?.direction ?? 'neutral')">{{ row.changeTypeLabel || `未分类（${row.typeCode}）` }}</span>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column label="方向" width="75">
          <template #default="{ row }"><span :class="directionClass(changeMeta(row.changeType)?.direction ?? 'neutral')">{{ directionLabel(changeMeta(row.changeType)?.direction ?? 'neutral') }}</span></template>
        </el-table-column>
        <el-table-column label="触发价 / 元" width="115" align="right">
          <template #default="{ row }">{{ formatNumber(row.price) }}</template>
        </el-table-column>
        <el-table-column label="触发涨跌幅" width="115" align="right">
          <template #default="{ row }"><span :class="trendClass(row.changePercent)">{{ formatSigned(row.changePercent, '%') }}</span></template>
        </el-table-column>
      </el-table>
      <div class="rounded-xl border border-slate-200 px-4 py-3 text-xs leading-6 text-slate-500">
        <p class="font-medium text-slate-700">如何理解这些信号</p>
        <p>大单成交与大额挂单含义不同；挂单可能撤销。偏多、偏空描述事件方向，不能确认主力身份，也不代表后续涨跌。</p>
      </div>
    </div>
  </el-drawer>
</template>
