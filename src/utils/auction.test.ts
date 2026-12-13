import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuctionItem } from '../api/auction.types.ts'
import { createHithinkApi } from '../api/hithink.ts'
import { auctionBoard, auctionPct, auctionSession, collectAuctionRows, filterAuctionRows, formatAuctionAmount,
  parseAuctionWatchlist, sortAuctionRows, summarizeAuction } from './auction.ts'

function stock(overrides: Partial<AuctionItem> = {}): AuctionItem {
  return {
    thscode: '600519.SH', ticker: '600519', name: '测试股票', auction_price: 10, auction_pct: 0,
    auction_volume: 1000, auction_amount: 10_000, auction_unmatched: null, auction_turnover_pct: 0.1,
    auction_yesterday_ratio_pct: 2, auction_volume_ratio: 1, pre_close_price: 10,
    open_price: 10, last_price: 10, float_market_cap: 1_000_000_000, ...overrides,
  }
}

const noFilters = { query: '', board: '', direction: '', minAmount: null, minVolumeRatio: null, excludeST: false }

test('开盘竞价阶段准确区分可撤单、不可撤单、终态与连续竞价边界', () => {
  assert.equal(auctionSession('09:14:59').index, -1)
  assert.deepEqual(auctionSession('09:15:00'), { index: 0, label: '可撤单试算', stage: 'live', live: true })
  assert.equal(auctionSession('09:19:59').index, 0)
  assert.equal(auctionSession('09:20:00').index, 1)
  assert.equal(auctionSession('09:24:59').stage, 'live')
  assert.equal(auctionSession('09:25:00').stage, 'final')
  assert.equal(auctionSession('09:29:59').index, 2)
  assert.equal(auctionSession('09:30:00').index, 3)
  assert.equal(auctionSession('14:57:00').stage, 'final')
})

test('高低开、涨幅中位数及七档分布边界不重叠，不丢失样本', () => {
  const items = [-5.01, -5, -3, -0.01, 0, 0.01, 3, 4.99, 5].map(auction_pct => stock({ auction_pct }))
  const summary = summarizeAuction(items)
  assert.equal(summary.count, 9)
  assert.equal(summary.high, 4)
  assert.equal(summary.low, 4)
  assert.equal(summary.flat, 1)
  assert.equal(summary.median, 0)
  assert.equal(summary.strong, 3)
  assert.equal(summary.weak, 3)
  assert.equal(summary.amount, 90_000)
  assert.deepEqual(summary.distribution.map(bucket => bucket.count), [1, 1, 2, 1, 1, 2, 1])
})

test('停牌零价、缺失与非有限涨幅不算平开，缺失金额不补零', () => {
  const invalid = [stock({ auction_price: 0 }), stock({ auction_price: null }), stock({ auction_pct: null }), stock({ auction_pct: NaN })]
  const summary = summarizeAuction(invalid)
  assert.equal(summary.count, 0)
  assert.equal(summary.flat, 0)
  assert.equal(summary.highRate, null)
  assert.equal(summary.median, null)
  assert.equal(summary.amount, null)
  assert.equal(auctionPct({ auction_price: '10', auction_pct: '2' }), null)
  const partial = summarizeAuction([stock({ auction_pct: -1, auction_amount: null }), stock({ auction_pct: 3, auction_amount: 0, auction_volume_ratio: 2 })])
  assert.equal(partial.median, 1)
  assert.equal(partial.amountCount, 1)
  assert.equal(partial.amount, 0)
  assert.equal(partial.expanded, 1)
})

test('金额按元转换万、亿，不复用 stock-sdk 万元口径', () => {
  assert.equal(formatAuctionAmount(10_000), '1.00 万')
  assert.equal(formatAuctionAmount(100_000_000), '1.00 亿')
  assert.equal(formatAuctionAmount(0), '0.00')
  assert.equal(formatAuctionAmount(null), '--')
  assert.equal(formatAuctionAmount(NaN), '--')
  assert.equal(formatAuctionAmount(-1), '--')
})

test('观察池只接受完整证券代码，去重并限制100只，展示板块不改写证券代码', () => {
  const symbols = parseAuctionWatchlist([{ thscode: '600519.SH', name: '旧名' }, { thscode: '600519.SH', name: '新名' },
    { thscode: 'sh600519', name: '无效' }, { thscode: '000001.SZ', name: '股票' }, null])
  assert.deepEqual(symbols, [{ thscode: '600519.SH', name: '新名' }, { thscode: '000001.SZ', name: '股票' }])
  assert.equal(parseAuctionWatchlist(Array.from({ length: 120 }, (_, i) => ({ thscode: `${600000 + i}.SH`, name: '测试' }))).length, 100)
  assert.equal(auctionBoard('600519.SH'), '主板')
  assert.equal(auctionBoard('000001.SZ'), '主板')
  assert.equal(auctionBoard('688001.SH'), '科创板')
  assert.equal(auctionBoard('300001.SZ'), '创业板')
  assert.equal(auctionBoard('920001.BJ'), '北交所')
})

test('返回记录按请求集合过滤并去重，不混入观察池之外的股票', () => {
  const result = collectAuctionRows([stock(), stock({ auction_pct: 2 }), stock({ thscode: '000001.SZ' })], [{ thscode: '600519.SH', name: '测试' }])
  assert.equal(result.length, 1)
  assert.equal(result[0]?.auction_pct, 2)
})

test('组合筛选包含金额和量比边界，不让缺失指标通过零阈值', () => {
  const items = [stock({ auction_pct: 3, auction_volume_ratio: 2 }), stock({ thscode: '000001.SZ', name: '*ST测试', auction_pct: -3 }),
    stock({ thscode: '300001.SZ', auction_amount: null, auction_volume_ratio: null, auction_pct: 5 })]
  assert.equal(filterAuctionRows(items, { ...noFilters, minAmount: 1, minVolumeRatio: 2, direction: 'strong' }).length, 1)
  assert.equal(filterAuctionRows(items, { ...noFilters, minAmount: 0 }).length, 2)
  assert.equal(filterAuctionRows(items, { ...noFilters, minVolumeRatio: 0 }).length, 2)
  assert.equal(filterAuctionRows(items, { ...noFilters, excludeST: true }).length, 2)
  assert.equal(filterAuctionRows(items, { ...noFilters, board: '创业板', query: '300001' }).length, 1)
  assert.equal(filterAuctionRows(items, { ...noFilters, direction: 'weak' })[0]?.thscode, '000001.SZ')
  assert.equal(filterAuctionRows([stock({ auction_price: 0 })], { ...noFilters, direction: 'flat' }).length, 0)
})

test('升序与降序均将缺失值置底，不原地改写行情列表', () => {
  const items = [stock({ auction_pct: null }), stock({ thscode: '000001.SZ', auction_pct: -1 }), stock({ thscode: '300001.SZ', auction_pct: 2 })]
  assert.deepEqual(sortAuctionRows(items, 'auction_pct').map(item => item.auction_pct), [2, -1, null])
  assert.deepEqual(sortAuctionRows(items, 'auction_pct', false).map(item => item.auction_pct), [-1, 2, null])
  assert.equal(items[0]?.auction_pct, null)
})

test('竞价API按约定传stage、完整代码和日期；超过100个原始token时拒绝请求', async () => {
  const calls: { url?: string; params: Record<string, unknown> }[] = []
  const api = createHithinkApi(() => 'test-key', { adapter: async config => {
    calls.push({ url: config.url, params: config.params })
    return { config, status: 200, statusText: 'OK', headers: {}, data: { code: 0, message: 'success', request_id: 'auction-test', data: { item: [] } } }
  } })
  await api.getAuctionSnapshot(['600519.SH', '000001.SZ'], 'live')
  assert.deepEqual(calls[0], { url: '/api/a-share/auction/snapshot', params: { thscodes: '600519.SH,000001.SZ', stage: 'live' } })
  await api.getAuctionSnapshot(['600519.SH'])
  assert.equal(calls[1]?.params.stage, 'final')
  await api.getAuctionBenchmark('2026-12-11')
  assert.equal(calls[2]?.params.date, '2026-12-11')
  await api.getTradingDays()
  assert.equal(calls[3]?.url, '/api/a-share/calendar/trading-days')
  for (const invalid of [[], ['600519'], ['sh600519'], ['600519.SH,000001.SZ'], Array(101).fill('600519.SH')]) {
    await assert.rejects(api.getAuctionSnapshot(invalid), { kind: 'configuration' })
  }
  assert.equal(calls.length, 4)
})
