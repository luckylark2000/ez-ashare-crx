import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { hithinkApi } from '@/api/hithink'
import type { AuctionBenchmark, AuctionItem, AuctionSnapshot, AuctionSymbol } from '@/api/auction.types'
import { AUCTION_LIMIT, AUCTION_WATCHLIST_KEY, auctionSession, collectAuctionRows, parseAuctionWatchlist } from '@/utils/auction'
import { API_KEY_STORAGE_KEY } from '@/utils/hithinkAuth'
import { HttpError } from '@/utils/http'
import { chinaClock } from '@/utils/stockChanges'

export function useAuctionAnalysis() {
  const now = ref(Date.now())
  const date = ref(chinaClock().date)
  const pool = ref<'benchmark' | 'watchlist'>('benchmark')
  const watchlist = shallowRef<AuctionSymbol[]>([])
  const benchmark = shallowRef<AuctionBenchmark | null>(null)
  const snapshot = shallowRef<AuctionSnapshot | null>(null)
  const rows = shallowRef<AuctionItem[]>([])
  const loading = ref(false)
  const errorMessage = ref('')
  const storageError = ref('')
  const isTradingDay = ref<boolean | null>(null)
  const calendarError = ref(false)
  const autoRefresh = ref(true)
  const failures = ref(0)
  const visibility = useDocumentVisibility()
  const session = computed(() => auctionSession(chinaClock(now.value).time))
  const symbols = computed(() => pool.value === 'watchlist' ? watchlist.value : (benchmark.value?.item ?? []).slice(0, AUCTION_LIMIT))
  const tags = computed(() => new Map((benchmark.value?.item ?? []).map(item => [item.thscode, item.tags])))
  let controller: AbortController | null = null
  let sequence = 0
  let lastAttempt = 0
  let disposed = false

  function resetSnapshot() {
    controller?.abort()
    sequence++
    loading.value = false
    snapshot.value = null
    rows.value = []
    errorMessage.value = ''
    failures.value = 0
  }

  function syncDay() {
    now.value = Date.now()
    const today = chinaClock(now.value).date
    if (date.value === today) return false
    resetSnapshot()
    date.value = today
    benchmark.value = null
    isTradingDay.value = null
    calendarError.value = false
    lastAttempt = 0
    return true
  }

  async function refresh() {
    syncDay()
    if (disposed || loading.value) return
    const version = ++sequence
    const requestedDate = date.value
    controller?.abort()
    controller = new AbortController()
    const options = { signal: controller.signal, retries: 1 as const }
    loading.value = true
    errorMessage.value = ''
    lastAttempt = Date.now()
    try {
      if (isTradingDay.value == null) {
        try {
          const days = await hithinkApi.getTradingDays(options)
          if (version !== sequence || disposed) return
          if (!days || !Array.isArray(days.item) || !days.item.length) throw new Error('calendar unavailable')
          isTradingDay.value = days.item.some(item => item.date === requestedDate.replaceAll('-', ''))
          calendarError.value = false
        } catch (error) {
          if (error instanceof HttpError && (error.kind === 'configuration' || error.code === 2001 || error.code === 2003 || error.kind === 'cancelled')) throw error
          calendarError.value = true
        }
      }
      if (version !== sequence || disposed) return
      if (isTradingDay.value === false || chinaClock(now.value).time < '09:15:00') {
        snapshot.value = null
        rows.value = []
        return
      }
      let nextBenchmark = benchmark.value
      if (pool.value === 'benchmark') {
        const result = await hithinkApi.getAuctionBenchmark(requestedDate, options)
        if (version !== sequence || disposed) return
        if (!result || result.date !== requestedDate || !Array.isArray(result.item)) {
          throw new HttpError('风向标日期或数据格式不匹配，请稍后重试', { kind: 'invalid-response' })
        }
        nextBenchmark = { ...result, item: [...new Map(result.item
          .filter(item => item && /^\d{6}\.(SH|SZ|BJ)$/.test(item.thscode))
          .map(item => [item.thscode, item])).values()] }
      }
      const requested = pool.value === 'watchlist' ? watchlist.value : (nextBenchmark?.item ?? []).slice(0, AUCTION_LIMIT)
      if (!requested.length) {
        benchmark.value = nextBenchmark
        snapshot.value = null
        rows.value = []
        failures.value = 0
        return
      }
      const result = await hithinkApi.getAuctionSnapshot(requested.map(item => item.thscode), session.value.stage, options)
      if (version !== sequence || disposed || chinaClock().date !== requestedDate) return
      if (!result || !Array.isArray(result.item) || typeof result.data_status !== 'string') {
        throw new HttpError('竞价数据格式异常，请稍后重试', { kind: 'invalid-response' })
      }
      snapshot.value = result
      benchmark.value = nextBenchmark
      rows.value = result.data_status === 'ready' ? collectAuctionRows(result.item, requested) : []
      failures.value = 0
    } catch (error) {
      if (version !== sequence || disposed || error instanceof HttpError && error.kind === 'cancelled') return
      failures.value++
      const message = error instanceof HttpError ? error.message : '竞价数据暂时无法获取，请稍后重试'
      errorMessage.value = `${message}${error instanceof HttpError && error.requestId ? `（请求编号：${error.requestId}）` : ''}`
    } finally {
      if (version === sequence) loading.value = false
    }
  }

  const refreshStatus = computed(() => {
    if (!autoRefresh.value) return '自动刷新已关闭'
    if (visibility.value !== 'visible') return '后台页面暂停刷新'
    if (failures.value >= 3) return '连续更新失败，请手动重试'
    if (calendarError.value) return '交易日未确认，仅支持手动刷新'
    if (isTradingDay.value == null) return loading.value ? '正在确认交易日' : '交易日待确认，请手动重试'
    if (isTradingDay.value === false) return '非交易日'
    const time = chinaClock(now.value).time
    if (time < '09:15:00') return '09:15 起自动刷新'
    if (time >= '09:31:00') return '竞价已结束，可手动复盘'
    return '每 15 秒刷新 · 09:31 停止'
  })

  function tick() {
    const changed = syncDay()
    if (visibility.value !== 'visible' || !autoRefresh.value || disposed) return
    if (changed) { void refresh(); return }
    const time = chinaClock(now.value).time
    const interval = 15_000 * 2 ** Math.min(failures.value, 2)
    if (isTradingDay.value === true && time >= '09:15:00' && time < '09:31:00'
      && failures.value < 3 && !loading.value && now.value - lastAttempt >= interval) void refresh()
  }

  async function saveWatchlist(items: AuctionSymbol[]) {
    const next = parseAuctionWatchlist(items)
    await chrome.storage.local.set({ [AUCTION_WATCHLIST_KEY]: next })
    updateWatchlist(next)
    storageError.value = ''
  }

  function updateWatchlist(value: unknown) {
    const next = parseAuctionWatchlist(value)
    if (JSON.stringify(next) === JSON.stringify(watchlist.value)) return
    watchlist.value = next
    if (pool.value === 'watchlist') { resetSnapshot(); void refresh() }
  }

  function onStorageChanged(changes: Record<string, chrome.storage.StorageChange>, area: string) {
    if (area !== 'local') return
    if (changes[AUCTION_WATCHLIST_KEY]) {
      updateWatchlist(changes[AUCTION_WATCHLIST_KEY].newValue)
    }
    if (changes[API_KEY_STORAGE_KEY]) {
      isTradingDay.value = null
      resetSnapshot()
      void refresh()
    }
  }

  watch(pool, () => { resetSnapshot(); void refresh() })
  watch([visibility, autoRefresh], () => {
    tick()
    if (visibility.value === 'visible' && autoRefresh.value && snapshot.value?.auction_phase === 'live'
      && session.value.stage === 'final' && !loading.value) void refresh()
  })
  // 09:25 立即切换终态，避免沿用上一轮实时试算。
  watch(() => session.value.stage, () => {
    if (visibility.value === 'visible' && autoRefresh.value && isTradingDay.value === true) {
      resetSnapshot()
      void refresh()
    }
  })
  useIntervalFn(tick, 1_000)
  onMounted(async () => {
    chrome.storage.onChanged.addListener(onStorageChanged)
    try {
      const values = await chrome.storage.local.get(AUCTION_WATCHLIST_KEY)
      if (!disposed) watchlist.value = parseAuctionWatchlist(values[AUCTION_WATCHLIST_KEY])
    } catch { storageError.value = '自选池读取失败，可重新打开页面重试。' }
    if (!disposed) void refresh()
  })
  onScopeDispose(() => {
    disposed = true
    controller?.abort()
    chrome.storage.onChanged.removeListener(onStorageChanged)
  })

  return { now, date, pool, watchlist, benchmark, snapshot, rows, symbols, tags, loading, errorMessage, storageError,
    isTradingDay, calendarError, autoRefresh, session, refreshStatus, refresh, saveWatchlist }
}
