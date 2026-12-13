import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { createRenderer, nextTick } from 'vue'
import { hithinkApi } from '../api/hithink.ts'
import type { AuctionBenchmark, AuctionSnapshot, AuctionStage } from '../api/auction.types.ts'

// Node 的测试入口没有 Vite 别名解析；仅在本测试进程内映射 @/。
registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier.startsWith('@/') ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context)
} })
const { useAuctionAnalysis } = await import('../composables/useAuctionAnalysis.ts')

const settle = async () => { await nextTick(); await new Promise(resolve => setImmediate(resolve)) }
const tradingDate = '2026-12-11'
const benchmark: AuctionBenchmark = { timestamp: 1, date: tradingDate, date_ms: 1,
  item: [{ thscode: '600519.SH', ticker: '600519', name: '测试股票', auction_pct: 1, tags: [] }] }

function mountAnalysis(t: TestContext) {
  const original = globalThis.chrome
  globalThis.chrome = { storage: {
    local: { get: async () => ({}), set: async () => {} },
    onChanged: { addListener() {}, removeListener() {} },
  } } as unknown as typeof chrome
  const renderer = createRenderer({
    insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {},
  })
  let state!: ReturnType<typeof useAuctionAnalysis>
  const app = renderer.createApp({ setup() { state = useAuctionAnalysis(); return () => null } })
  app.mount({})
  t.after(() => { app.unmount(); globalThis.chrome = original })
  return state
}

function snapshot(codes: string[], stage: AuctionStage = 'final'): AuctionSnapshot {
  return { timestamp: Date.now(), auction_phase: stage, data_status: 'ready', total: codes.length,
    item: codes.map(thscode => ({ thscode, ticker: thscode.slice(0, 6), name: '测试股票', auction_price: 10,
      auction_pct: 1, auction_volume: 100, auction_amount: 1000, auction_unmatched: null, auction_turnover_pct: 1,
      auction_yesterday_ratio_pct: 2, auction_volume_ratio: 2, pre_close_price: 9.9,
      open_price: 10, last_price: 10, float_market_cap: 1_000_000_000 })) }
}

test('非交易日确认后不查询风向标或快照', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-12T09:20:00+08:00') })
  t.mock.method(hithinkApi, 'getTradingDays', async () => ({ timestamp: 1, item: [{ date: '20261211', date_ms: 1 }] }))
  const benchmarkMock = t.mock.method(hithinkApi, 'getAuctionBenchmark', async () => benchmark)
  const snapshotMock = t.mock.method(hithinkApi, 'getAuctionSnapshot', async () => snapshot([]))
  const state = mountAnalysis(t)
  await settle()
  assert.equal(state.isTradingDay.value, false)
  assert.equal(benchmarkMock.mock.callCount(), 0)
  assert.equal(snapshotMock.mock.callCount(), 0)
  assert.deepEqual(state.rows.value, [])
})

test('切换观察池后，旧请求晚返回也不能覆盖新池快照', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${tradingDate}T09:20:00+08:00`) })
  t.mock.method(hithinkApi, 'getTradingDays', async () => ({ timestamp: 1, item: [{ date: '20261211', date_ms: 1 }] }))
  let resolveBenchmark!: (value: AuctionBenchmark) => void
  t.mock.method(hithinkApi, 'getAuctionBenchmark', () => new Promise<AuctionBenchmark>(resolve => { resolveBenchmark = resolve }))
  t.mock.method(hithinkApi, 'getAuctionSnapshot', async (codes: string[], stage?: AuctionStage) => snapshot(codes, stage))
  const state = mountAnalysis(t)
  await settle()
  state.watchlist.value = [{ thscode: '000001.SZ', name: '自选股票' }]
  state.pool.value = 'watchlist'
  await settle()
  assert.equal(state.rows.value[0]?.thscode, '000001.SZ')
  resolveBenchmark(benchmark)
  await settle()
  assert.equal(state.rows.value[0]?.thscode, '000001.SZ')
  assert.equal(state.loading.value, false)
})

test('09:25主动切换终态，跨日查询期间先清除旧日快照', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${tradingDate}T09:24:59+08:00`) })
  t.mock.method(hithinkApi, 'getTradingDays', async () => ({ timestamp: 1, item: [{ date: '20261211', date_ms: 1 }] }))
  t.mock.method(hithinkApi, 'getAuctionBenchmark', async () => benchmark)
  t.mock.method(hithinkApi, 'getAuctionSnapshot', async (codes: string[], stage?: AuctionStage) => snapshot(codes, stage))
  const state = mountAnalysis(t)
  await settle()
  assert.equal(state.snapshot.value?.auction_phase, 'live')
  t.mock.timers.setTime(Date.parse(`${tradingDate}T09:25:00+08:00`))
  state.now.value = Date.now()
  await settle()
  assert.equal(state.snapshot.value?.auction_phase, 'final')
  t.mock.timers.setTime(Date.parse('2026-12-12T09:20:00+08:00'))
  const pending = state.refresh()
  assert.equal(state.snapshot.value, null)
  assert.deepEqual(state.rows.value, [])
  await pending
  assert.equal(state.date.value, '2026-12-12')
  assert.equal(state.isTradingDay.value, false)
})
