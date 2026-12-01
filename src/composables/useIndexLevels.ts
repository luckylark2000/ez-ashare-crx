import { computed, ref, shallowRef, watch, type ShallowRef } from 'vue'
import type { FullQuote, StockSDK } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'
import { analyzeIndexLevels, createIndexLevelBasis, indexSessionDate, type IndexLevelBasis } from '@/utils/indexLevels'

const HISTORY_RETRY_INTERVAL = 60_000

export function useIndexLevels(quote: ShallowRef<FullQuote | null>, sdk: StockSDK, signal: AbortSignal) {
  const basis = shallowRef<IndexLevelBasis | null>(null)
  const loading = ref(false)
  const errorMessage = ref('')
  let lastAttempt = -Infinity
  let attemptedDate = ''
  const result = computed(() => {
    if (!quote.value || !basis.value) return { analysis: null, message: '' }
    try {
      return { analysis: analyzeIndexLevels(basis.value, quote.value), message: '' }
    } catch (error) {
      return { analysis: null, message: error instanceof Error ? error.message : '支撑压力计算失败。' }
    }
  })

  async function refreshHistory(force = false) {
    const current = quote.value
    const sessionDate = indexSessionDate(current)
    if (!current || !sessionDate || loading.value || signal.aborted) return
    if (!force && basis.value?.sessionDate === sessionDate && basis.value.prevClose === current.prevClose) return
    if (!force && attemptedDate === sessionDate && Date.now() - lastAttempt < HISTORY_RETRY_INTERVAL) return
    lastAttempt = Date.now()
    attemptedDate = sessionDate
    loading.value = true
    try {
      // 拉取一年确保节假日后仍覆盖 120 根；计算时固定截取最近 120 根完整日线。
      const start = new Date(`${sessionDate}T00:00:00Z`)
      start.setUTCDate(start.getUTCDate() - 370)
      const history = await sdk.kline.cn('sh000001', {
        period: 'daily', adjust: '',
        startDate: start.toISOString().slice(0, 10).replaceAll('-', ''),
        endDate: sessionDate.replaceAll('-', ''),
      })
      if (signal.aborted) return
      basis.value = createIndexLevelBasis(history, sessionDate, current.prevClose)
      errorMessage.value = ''
    } catch (error) {
      if (signal.aborted) return
      errorMessage.value = getSdkErrorCode(error) === 'TIMEOUT'
        ? '历史日线查询超时，可重试。'
        : error instanceof Error && !getSdkErrorCode(error)
          ? error.message
          : '历史日线查询失败，请稍后重试。'
    } finally {
      loading.value = false
      // 请求期间跨交易日时，立即切换到新行情日期，避免旧日结果短暂显示。
      if (!signal.aborted && indexSessionDate(quote.value) !== sessionDate) void refreshHistory()
    }
  }

  watch(quote, () => { void refreshHistory() }, { immediate: true })

  return {
    analysis: computed(() => result.value.analysis),
    loading,
    errorMessage: computed(() => errorMessage.value || result.value.message),
    refreshHistory,
  }
}
