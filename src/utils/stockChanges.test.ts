import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StockChangeItem } from 'stock-sdk'
import {
  CHANGE_TYPES, DEFAULT_MARKET_CAP_RANGE, chinaClock, collectMarketCaps, filterChangeEvents, isMonitoringSession, mainBoardCode, mergeChangeEvents,
  parseWatchedCodes, rankChangedStocks, summarizeChanges, validMarketCapRange,
} from './stockChanges.ts'

const date = '2026-12-04'
function event(overrides: Partial<StockChangeItem> = {}): StockChangeItem {
  return { time: '10:00:00', code: '600519', name: '贵州茅台', changeType: 'large_buy', typeCode: '8193', changeTypeLabel: '大笔买入', info: '100,200', ...overrides }
}

test('22种已知异动都有方向，买卖成交与挂单分别分类', () => {
  assert.equal(new Set(CHANGE_TYPES.map(item => item.value)).size, 22)
  assert.equal(CHANGE_TYPES.filter(item => item.direction === 'up').length, 11)
  assert.equal(CHANGE_TYPES.filter(item => item.direction === 'down').length, 11)
  assert.equal(CHANGE_TYPES.find(item => item.value === 'large_buy')?.category, 'trade')
  assert.equal(CHANGE_TYPES.find(item => item.value === 'big_buy_order')?.category, 'order')
})

test('首次快照作为基线；重叠分页去重；同秒不同股票和类型均保留', () => {
  const buy = event()
  const sell = event({ changeType: 'large_sell', typeCode: '8194', changeTypeLabel: '大笔卖出' })
  const another = event({ code: '000858', name: '五粮液' })
  const baseline = mergeChangeEvents([], [buy, buy, sell, another], date, true)
  assert.equal(baseline.events.length, 3)
  assert.equal(baseline.newIds.size, 0)
  const next = mergeChangeEvents(baseline.events, [buy, event({ time: '10:01:00' }), event({ time: '10:01:00' })], date, false)
  assert.equal(next.events.length, 4)
  assert.equal(next.newIds.size, 1)
  assert.equal(next.events[0]?.time, '10:01:00')
  assert.equal(mergeChangeEvents(next.events, [], date, false).events.length, 4)
})

test('跨日清除旧事件，未知类型保留中性方向，非法时间不污染事件流', () => {
  const baseline = mergeChangeEvents([], [event()], date, true)
  const next = mergeChangeEvents(baseline.events, [event({ changeType: 'unknown', typeCode: '8219' }), event({ time: 'bad' }), event({ time: '24:00:00' })], '2026-12-07', true)
  assert.equal(next.events.length, 1)
  assert.equal(next.events[0]?.direction, 'neutral')
  assert.equal(next.events[0]?.category, 'unknown')
  assert.equal(next.events[0]?.date, '2026-12-07')
  assert.equal(next.newIds.size, 0)
})

test('组合筛选遵守时间窗口边界，不把未来事件或上一日事件算入最近5分钟', () => {
  const rows = mergeChangeEvents([], [event({ time: '09:54:59' }), event({ time: '09:55:00' }), event(), event({ time: '10:00:01' }), event({ code: '000858', name: '五粮液' })], date, true).events
  const filters = {
    keyword: '茅台', direction: 'up' as const, category: 'trade' as const, types: ['large_buy' as const], minutes: 5,
    onlyWatched: true, watchedCodes: ['600519'], now: Date.parse(`${date}T10:00:00+08:00`),
    marketCaps: new Map([['600519', 100], ['000858', 150]]), marketCapMin: 50, marketCapMax: 200,
  }
  assert.deepEqual(filterChangeEvents(rows, filters).map(item => item.time), ['10:00:00', '09:55:00'])
  assert.equal(filterChangeEvents(rows, { ...filters, direction: 'down' }).length, 0)
  assert.equal(filterChangeEvents(rows, { ...filters, now: Date.parse('2026-12-05T10:00:00+08:00') }).length, 0)
  assert.equal(filterChangeEvents(rows, { ...filters, watchedCodes: [] }).length, 0)
})

test('统计区分事件数和股票数，排行按次数排序且保留多空共存', () => {
  const rows = mergeChangeEvents([], [event(), event({ time: '10:01:00', changeType: 'large_sell', typeCode: '8194' }), event({ code: '000858', name: '五粮液' })], date, true).events
  assert.deepEqual(summarizeChanges(rows), { total: 3, stocks: 2, up: 2, down: 1, neutral: 0 })
  const top = rankChangedStocks(rows)[0]!
  assert.equal(top.code, '600519')
  assert.equal(top.count, 2)
  assert.equal(top.up, 1)
  assert.equal(top.down, 1)
})

test('关注代码支持交易所前缀和中文分隔符，保留错误项供用户修正', () => {
  assert.deepEqual(parseWatchedCodes('sh600519，SZ000858\nbj920000;600519 bad 123'), {
    codes: ['600519', '000858', '920000'], invalid: ['bad', '123'],
  })
  assert.deepEqual(parseWatchedCodes(''), { codes: [], invalid: [] })
})

test('北京时间不依赖宿主时区，竞价、午休和收盘边界正确', () => {
  assert.deepEqual(chinaClock(Date.parse('2026-12-03T16:00:00Z')), { date, time: '00:00:00' })
  assert.equal(isMonitoringSession('09:14:59'), false)
  assert.equal(isMonitoringSession('09:15:00'), true)
  assert.equal(isMonitoringSession('12:00:00'), false)
  assert.equal(isMonitoringSession('13:00:00'), true)
  assert.equal(isMonitoringSession('15:00:30'), true)
  assert.equal(isMonitoringSession('15:01:01'), false)
})

test('仅接受沪深主板A股，排除北交所、科创板、创业板、B股、指数及不匹配的交易所前缀', () => {
  for (const code of ['600000', '601318', '603019', '605499', '000001', '001979', '002415', '003816']) {
    assert.equal(mainBoardCode(code), code)
    assert.equal(mainBoardCode(`${code.startsWith('6') ? 'sh' : 'sz'}${code}`), code)
  }
  for (const code of ['688001', '689009', '300750', '301001', '920000', '430047', '830799', '200002', '900901', '510300', 'sh000001', 'sz600519', 'bj000858', '12345', '6000000']) {
    assert.equal(mainBoardCode(code), null, code)
  }
})

test('市值按亿元直接读取；仅使用请求范围内的主板股票，排除空值和非正有限值', () => {
  const quotes = [
    { code: 'sh600000', totalMarketCap: 50 }, { code: 'sz000001', totalMarketCap: 200 },
    { code: '600001', totalMarketCap: null }, { code: '600002', totalMarketCap: NaN },
    { code: '600003', totalMarketCap: 0 }, { code: '600004', totalMarketCap: -1 },
    { code: '600005', totalMarketCap: Infinity }, { code: '688001', totalMarketCap: 100 },
    { code: '300750', totalMarketCap: 100 }, { code: '600006', totalMarketCap: 100 },
  ]
  assert.deepEqual([...collectMarketCaps(quotes, ['600000', '000001', '600001', '600002', '600003', '600004', '600005', '688001', '300750'])], [
    ['600000', 50], ['000001', 200],
  ])
})

test('默认50–200亿元包含边界；关注列表不能绕过板块、市值或缺失数据限制', () => {
  const caps = new Map([
    ['600000', 50], ['000001', 200], ['600001', 49.99], ['000002', 200.01],
    ['688001', 100], ['300750', 100], ['920000', 100], ['600003', NaN],
  ])
  const codes = [...caps.keys(), '600004']
  const rows = mergeChangeEvents([], codes.map(code => event({ code })), date, true).events
  const filters = {
    keyword: '', direction: 'all' as const, category: '' as const, types: [], minutes: 0,
    onlyWatched: true, watchedCodes: codes, now: 0, marketCaps: caps,
    marketCapMin: DEFAULT_MARKET_CAP_RANGE.min as number | undefined,
    marketCapMax: DEFAULT_MARKET_CAP_RANGE.max as number | undefined,
  }
  const matches = filterChangeEvents(rows, filters)
  assert.deepEqual(matches.map(item => item.code).sort(), ['000001', '600000'])
  assert.equal(summarizeChanges(matches).stocks, 2)
  assert.deepEqual(rankChangedStocks(matches).map(item => item.code).sort(), ['000001', '600000'])
  assert.equal(filterChangeEvents(rows, { ...filters, marketCapMin: undefined }).length, 3)
  assert.equal(filterChangeEvents(rows, { ...filters, marketCapMax: undefined }).length, 3)
  assert.equal(filterChangeEvents(rows, { ...filters, marketCapMin: undefined, marketCapMax: undefined }).length, 4)
  assert.equal(filterChangeEvents(rows, { ...filters, marketCapMin: 201 }).length, 0)
})

test('拒绝反向或非法市值区间，支持单侧不限与零边界', () => {
  assert.equal(validMarketCapRange(200, 50), false)
  assert.equal(validMarketCapRange(NaN, 200), false)
  assert.equal(validMarketCapRange(-1, 200), false)
  assert.equal(validMarketCapRange(50, Infinity), false)
  assert.equal(validMarketCapRange(50, 50), true)
  assert.equal(validMarketCapRange(undefined, 200), true)
  assert.equal(validMarketCapRange(0, undefined), true)
})
