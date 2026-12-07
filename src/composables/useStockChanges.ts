import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { StockSDK } from 'stock-sdk'
import { getSdkErrorCode } from 'stock-sdk/errors'
import { chinaClock, collectChangeQuotes, collectMarketCaps, isMonitoringSession, mainBoardCode, mergeChangeEvents, type ChangeEvent, type ChangeQuote } from '@/utils/stockChanges'

export function useStockChanges() {
  const controller = new AbortController()
  const sdk = new StockSDK({ timeout: 12_000, retry: { maxRetries: 1, baseDelay: 500 }, signal: controller.signal })
  const now = ref(Date.now())
  const date = ref(chinaClock().date)
  const events = shallowRef<ChangeEvent[]>([])
  const marketCaps = shallowRef(new Map<string, number>())
  const quotes = shallowRef(new Map<string, ChangeQuote>())
  const missingMarketCapCount = ref(0)
  const newIds = shallowRef(new Set<string>())
  const loading = ref(false)
  const initialized = ref(false)
  const errorMessage = ref('')
  const updatedAt = ref('')
  const autoRefresh = ref(true)
  const refreshSeconds = ref(30)
  const isTradingDay = ref<boolean | null>(null)
  const calendarError = ref(false)
  const visibility = useDocumentVisibility()
  let lastAttempt = 0
  let failures = 0
  let calendarDate = ''
  let calendarPending = false
  let calendarAttempt = 0

  function syncDay() {
    now.value = Date.now()
    const today = chinaClock(now.value).date
    if (date.value === today) return
    date.value = today
    events.value = []
    marketCaps.value = new Map()
    quotes.value = new Map()
    missingMarketCapCount.value = 0
    newIds.value = new Set()
    initialized.value = false
    updatedAt.value = ''
    errorMessage.value = ''
    isTradingDay.value = null
    calendarError.value = false
    lastAttempt = 0
    failures = 0
  }

  async function checkCalendar() {
    if (calendarPending || calendarDate === date.value || controller.signal.aborted) return
    if (Date.now() - calendarAttempt < 60_000) return
    calendarPending = true
    calendarAttempt = Date.now()
    const requestedDate = date.value
    try {
      const trading = await sdk.calendar.isTradingDay(requestedDate)
      if (controller.signal.aborted || date.value !== requestedDate) return
      isTradingDay.value = trading
      calendarDate = requestedDate
      calendarError.value = false
    } catch {
      if (!controller.signal.aborted && date.value === requestedDate) calendarError.value = true
    } finally { calendarPending = false }
  }

  async function refresh() {
    syncDay()
    if (loading.value || controller.signal.aborted) return
    const requestedDate = date.value
    lastAttempt = Date.now()
    loading.value = true
    try {
      // 不传分页参数：由 SDK 自动翻页取回全部类型，避免只取首页造成漏报。
      const snapshot = await sdk.marketEvent.stockChanges('all')
      if (controller.signal.aborted || chinaClock().date !== requestedDate) return
      const mainBoardSnapshot = snapshot.flatMap(item => {
        const code = mainBoardCode(item.code)
        return code ? [{ ...item, code }] : []
      })
      const merged = mergeChangeEvents(events.value, mainBoardSnapshot, requestedDate, !initialized.value)
      const codes = [...new Set(merged.events.map(item => item.code))]
      // 按股票去重后批量补齐总市值；与事件快照一起提交，避免刷新过程中筛选口径不一致。
      const quoteSnapshot = codes.length ? await sdk.batch.byCodes(codes, { batchSize: 500, concurrency: 3 }) : []
      if (controller.signal.aborted || chinaClock().date !== requestedDate) return
      const caps = collectMarketCaps(quoteSnapshot, codes)
      events.value = merged.events
      marketCaps.value = caps
      quotes.value = collectChangeQuotes(quoteSnapshot, codes)
      missingMarketCapCount.value = codes.length - caps.size
      newIds.value = merged.newIds
      initialized.value = true
      updatedAt.value = chinaClock().time
      errorMessage.value = ''
      failures = 0
    } catch (error) {
      if (controller.signal.aborted || date.value !== requestedDate) return
      failures++
      errorMessage.value = getSdkErrorCode(error) === 'TIMEOUT'
        ? '异动或总市值查询超时，请稍后重试。' : '异动或总市值数据暂时无法获取，请稍后重试。'
    } finally { loading.value = false }
  }

  const status = computed(() => {
    if (!autoRefresh.value) return '自动刷新已暂停'
    if (visibility.value !== 'visible') return '页面在后台，已暂停轮询'
    if (calendarError.value) return '交易日历不可用，可手动刷新'
    if (isTradingDay.value == null) return '正在确认交易日'
    if (!isTradingDay.value) return '非交易日，自动刷新已休息'
    const time = chinaClock(now.value).time
    if (time > '11:30:30' && time < '13:00:00') return '午间休市，开盘后自动恢复'
    if (!isMonitoringSession(time)) return time < '09:15:00' ? '盘前，09:15 开始监控' : '已收盘，自动刷新已休息'
    if (errorMessage.value) return '更新失败，正在等待重试'
    return '盘中监控中'
  })
  const active = computed(() => autoRefresh.value && visibility.value === 'visible' && isTradingDay.value === true && isMonitoringSession(chinaClock(now.value).time))

  function tick() {
    syncDay()
    if (visibility.value !== 'visible') return
    void checkCalendar()
    const interval = Math.min(120, refreshSeconds.value * 2 ** Math.min(failures, 3)) * 1_000
    if (active.value && Date.now() - lastAttempt >= interval) void refresh()
  }
  useIntervalFn(tick, 1_000)
  watch([visibility, autoRefresh], () => tick())
  onMounted(() => { void checkCalendar(); void refresh() })
  onScopeDispose(() => controller.abort())

  return { now, date, events, marketCaps, quotes, missingMarketCapCount, newIds, loading, initialized, errorMessage, updatedAt, autoRefresh, refreshSeconds, status, active, refresh }
}
