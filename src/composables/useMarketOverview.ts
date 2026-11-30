import { onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { StockSDK } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'
import { summarizeMarket, type MarketSummary } from '@/utils/marketSummary'

const REFRESH_INTERVAL = 60_000

export function useMarketOverview() {
  const summary = shallowRef<MarketSummary | null>(null)
  const loading = ref(false)
  const errorMessage = ref('')
  const autoRefresh = ref(true)
  const visibility = useDocumentVisibility()
  const controller = new AbortController()
  const sdk = new StockSDK({
    timeout: 8_000,
    retry: { maxRetries: 1, baseDelay: 500 },
    signal: controller.signal,
  })
  let lastAttempt = -Infinity

  async function refresh(force = false) {
    if (loading.value || controller.signal.aborted) return
    if (!force && Date.now() - lastAttempt < REFRESH_INTERVAL) return
    lastAttempt = Date.now()
    loading.value = true
    try {
      const codes = [...new Set(await sdk.codes.cn())]
      if (controller.signal.aborted) return
      if (!codes.length) throw new Error('Empty A-share code list')
      const quotes = await sdk.batch.byCodes(codes, { batchSize: 500, concurrency: 3 })
      if (controller.signal.aborted) return
      summary.value = summarizeMarket(codes, quotes)
      errorMessage.value = ''
    } catch (error) {
      if (controller.signal.aborted) return
      errorMessage.value = getSdkErrorCode(error) === 'TIMEOUT'
        ? '全市场查询超时，请稍后重试。'
        : '全市场查询失败，请稍后重试。'
    } finally {
      loading.value = false
    }
  }

  const { resume } = useIntervalFn(() => {
    if (autoRefresh.value && visibility.value === 'visible') void refresh()
  }, REFRESH_INTERVAL, { immediate: false })

  watch([visibility, autoRefresh], ([currentVisibility, enabled]) => {
    if (currentVisibility === 'visible' && enabled) void refresh()
  })

  onMounted(() => {
    void refresh()
    resume()
  })
  onScopeDispose(() => controller.abort())

  return { summary, loading, errorMessage, autoRefresh, refresh }
}
