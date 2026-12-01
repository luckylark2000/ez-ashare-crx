import { computed, ref, shallowRef, watch, type ShallowRef } from 'vue'
import type { FullQuote } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'
import { analyzeIndexLevels, indexSessionDate, type IndexLevelBasis } from '@/utils/indexLevels'
import { loadIndexLevelBasis } from '@/utils/indexLevelHistory'

const HISTORY_RETRY_INTERVAL = 60_000

export function useIndexLevels(quote: ShallowRef<FullQuote | null>, signal: AbortSignal) {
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
      const result = await loadIndexLevelBasis(sessionDate, current.prevClose, force)
      if (signal.aborted) return
      basis.value = result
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
