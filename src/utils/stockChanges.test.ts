import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StockChangeItem } from 'stock-sdk'
import {
  CHANGE_TYPES, DEFAULT_BULLISH_FILTER, DEFAULT_MARKET_CAP_RANGE, aggregateChangedStocks, buildBullishStocks, bullishTransitions,
  changeEventScopes, changeQuoteContext, chinaClock, collectChangeQuotes, collectMarketCaps, filterBullishStocks, filterChangeEvents, isMonitoringSession, mainBoardCode, mergeChangeEvents,
  normalizeStockChangePreferences, parseWatchedCodes, rankChangedStocks, recentChangeEvents, summarizeChanges, validBullishFilter, validMarketCapRange,
  type ChangeQuote,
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

function stockEvents(code: string, up: number, down: number, neutral = 0, time = '10:00:00') {
  const items = [
    ...Array.from({ length: up }, () => ({ changeType: 'large_buy' as const, typeCode: '8193' })),
    ...Array.from({ length: down }, () => ({ changeType: 'large_sell' as const, typeCode: '8194' })),
    ...Array.from({ length: neutral }, () => ({ changeType: 'unknown' as const, typeCode: 'unknown' })),
  ]
  return mergeChangeEvents([], items.map((item, index) => event({ ...item, code, time, info: String(index) })), date, true).events
}

test('偏多优势默认1.5倍且至少5次，包含倍数边界并保留双向计数', () => {
  const rows = [
    ...stockEvents('600001', 9, 6),
    ...stockEvents('600002', 8, 6),
    ...stockEvents('600003', 3, 2),
    ...stockEvents('600004', 1, 0),
  ]
  const stocks = filterBullishStocks(rows, DEFAULT_BULLISH_FILTER.ratio, DEFAULT_BULLISH_FILTER.minCount)
  assert.deepEqual(stocks.map(stock => stock.code), ['600001', '600003'])
  assert.deepEqual(stocks.map(({ count, up, down }) => ({ count, up, down })), [
    { count: 15, up: 9, down: 6 }, { count: 5, up: 3, down: 2 },
  ])
  assert.equal(filterBullishStocks(stockEvents('600001', 110, 100), 1.1, 0).length, 1)
})

test('偏空为零须存在偏多；未分类计入总数但不参与多空比，支持调整样本门槛', () => {
  const rows = [
    ...stockEvents('600001', 5, 0),
    ...stockEvents('600002', 0, 0, 10),
    ...stockEvents('600003', 0, 5),
    ...stockEvents('600004', 3, 2, 4),
    ...stockEvents('600005', 1, 0),
  ]
  const stocks = filterBullishStocks(rows, 1.5, 5)
  assert.deepEqual(stocks.map(stock => stock.code), ['600004', '600001'])
  assert.equal(stocks[0]?.count, 9)
  assert.equal(filterBullishStocks(rows, 1.5, 0).some(stock => stock.code === '600005'), true)
  assert.deepEqual(filterBullishStocks(rows, 2, 5).map(stock => stock.code), ['600001'])
  assert.deepEqual(filterBullishStocks(stockEvents('600006', 1, 0, 20), 1.5, 5), [])
})

test('明细单选买入、偏多和仅新增均不改变范围统计的双向样本，类别和市值仍生效', () => {
  const rows = [
    ...stockEvents('600001', 3, 3),
    ...stockEvents('600002', 5, 0),
    ...mergeChangeEvents([], [event({ code: '600001', time: '10:01:00', changeType: 'big_buy_order', typeCode: '8195' })], date, true).events,
  ]
  const filters = {
    keyword: '', direction: 'up' as const, category: 'trade' as const, types: ['large_buy' as const], minutes: 0,
    onlyWatched: false, watchedCodes: [], now: Date.parse(`${date}T10:00:00+08:00`),
    marketCaps: new Map([['600001', 100], ['600002', 300]]), marketCapMin: 50, marketCapMax: 200,
  }
  const newIds = new Set([rows.find(row => row.direction === 'up')!.id])
  const scopes = changeEventScopes(rows, filters, true, newIds)
  assert.deepEqual(summarizeChanges(scopes.scope), { total: 6, stocks: 1, up: 3, down: 3, neutral: 0 })
  assert.equal(scopes.details.length, 1)
  assert.equal(scopes.details[0]?.direction, 'up')
  assert.deepEqual(filterBullishStocks(scopes.scope, 1.5, 5), [])
})

test('近期窗口包含边界，排除未来及跨日事件；今日优势可与近15分钟偏空并存', () => {
  const now = Date.parse(`${date}T10:15:00+08:00`)
  const rows = [
    ...stockEvents('600001', 20, 0, 0, '09:00:00'),
    ...stockEvents('600001', 1, 5, 0, '10:14:00'),
    ...stockEvents('600002', 3, 2, 0, '10:00:00'),
    ...stockEvents('600003', 1, 0, 10, '10:14:00'),
  ]
  const stocks = buildBullishStocks(rows, rows, now, 1.5, 5)
  assert.deepEqual(stocks.map(row => row.code), ['600001', '600002'])
  assert.equal(stocks[0]?.recentStatus, '偏空占优')
  assert.equal(stocks[0]?.recentQualified, false)
  assert.deepEqual(stocks[0]?.recent5 && { up: stocks[0].recent5.up, down: stocks[0].recent5.down }, { up: 1, down: 5 })
  assert.equal(stocks[1]?.recentStatus, '仍达标')
  assert.deepEqual(buildBullishStocks(rows, rows, now, 1.5, 5, true).map(row => row.code), ['600002'])
  assert.equal(buildBullishStocks(rows, rows, now + 16 * 60_000, 1.5, 5)[0]?.recentStatus, '样本不足')
  const boundary = [
    ...stockEvents('600001', 1, 0, 0, '10:09:59'),
    ...stockEvents('600001', 1, 0, 0, '10:10:00'),
    ...stockEvents('600001', 1, 0, 0, '10:15:00'),
    ...stockEvents('600001', 1, 0, 0, '10:15:01'),
    ...mergeChangeEvents([], [event({ time: '10:14:00' })], '2026-12-03', true).events,
  ]
  assert.deepEqual(recentChangeEvents(boundary, now, 5).map(row => row.time), ['10:10:00', '10:15:00'])
})

test('短范围仍可对照今日统计，分类拆分不把挂单视作成交，最近偏多不被偏空时间覆盖', () => {
  const now = Date.parse(`${date}T10:15:00+08:00`)
  const recent = stockEvents('600001', 3, 2, 0, '10:14:00')
  const order = mergeChangeEvents([], [event({ code: '600001', time: '10:13:00', changeType: 'big_buy_order', typeCode: '8195' })], date, true).events
  const day = [...recent, ...order, ...stockEvents('600001', 5, 0, 0, '09:30:00')]
  const stock = buildBullishStocks(recent, day, now, 1.5, 5)[0]!
  assert.equal(stock.up, 3)
  assert.equal(stock.daily.up, 9)
  assert.equal(stock.daily.categories.order.up, 1)
  assert.equal(stock.categories.trade.up, 3)
  const summary = aggregateChangedStocks([...recent, ...stockEvents('600001', 0, 1, 0, '10:15:00')])[0]!
  assert.equal(summary.latest, '10:15:00')
  assert.equal(summary.latestUp, '10:14:00')
})

test('关注状态变化仅归因于新增事件，不把首次加载、自然过期或未知类型误报为偏多', () => {
  const now = Date.parse(`${date}T10:15:00+08:00`)
  const old = stockEvents('600001', 2, 2, 0, '10:10:00')
  const buy = stockEvents('600001', 1, 0, 0, '10:14:00')
  const rows = [...old, ...buy]
  const entered = bullishTransitions(rows, rows, new Set(buy.map(row => row.id)), now, 1.5, 5)
  assert.equal(entered[0]?.kind, 'entered')
  assert.deepEqual(bullishTransitions(rows, rows, new Set(), now, 1.5, 5), [])
  const morning = stockEvents('600002', 2, 2, 0, '09:30:00')
  const newBuy = stockEvents('600002', 1, 0, 0, '10:14:00')
  assert.deepEqual(bullishTransitions([...morning, ...newBuy], [...morning, ...newBuy], new Set(newBuy.map(row => row.id)), now, 1.5, 5, true), [])
  const sell = stockEvents('600001', 0, 2, 0, '10:15:00')
  const next = [...rows, ...sell]
  assert.deepEqual(bullishTransitions(next, next, new Set(sell.map(row => row.id)), now, 1.5, 5).map(item => item.kind), ['left', 'recent-down'])
  const neutral = stockEvents('600001', 0, 0, 20, '10:15:00')
  assert.deepEqual(bullishTransitions(neutral, neutral, new Set(neutral.map(row => row.id)), now, 1.5, 5), [])
  assert.deepEqual(bullishTransitions(rows, rows, new Set(buy.map(row => row.id)), now, undefined, 5), [])
})

test('行情背景按北京时间核对交易日，保留万元单位，拒绝无效价格与日高回撤', () => {
  const quote: ChangeQuote = {
    code: 'sh600001', timestamp: Date.parse(`${date}T10:00:00+08:00`), price: 9, high: 10,
    volume: 100, amount: 12345, changePercent: -2, turnoverRate: 3, totalMarketCap: 100,
  }
  const quotes = collectChangeQuotes([quote, { ...quote, code: '688001' }, { ...quote, code: '600002' }], ['600001', '688001'])
  assert.deepEqual([...quotes.keys()], ['600001'])
  assert.equal(quotes.get('600001')?.code, '600001')
  const context = changeQuoteContext(quote, date)
  assert.equal(context.current, true)
  assert.equal(context.amount, 12345)
  assert.equal(context.changePercent, -2)
  assert.ok(Math.abs(context.highDrawdown! + 10) < 1e-8)
  assert.equal(changeQuoteContext(quote, '2026-12-07').price, null)
  assert.equal(changeQuoteContext(quote, '2026-12-07').amount, null)
  assert.equal(changeQuoteContext({ ...quote, timestamp: null }, date).price, null)
  assert.equal(changeQuoteContext({ ...quote, price: 0 }, date).changePercent, null)
  assert.equal(changeQuoteContext({ ...quote, volume: 0 }, date).highDrawdown, null)
  assert.equal(changeQuoteContext({ ...quote, high: 0 }, date).highDrawdown, null)
  assert.equal(changeQuoteContext({ ...quote, price: 11 }, date).highDrawdown, null)
  assert.equal(changeQuoteContext({ ...quote, amount: NaN, turnoverRate: -1 }, date).amount, null)
  assert.equal(changeQuoteContext(undefined, date).price, null)
})

test('筛选保存可恢复不限市值和类别，旧值或损坏存储安全回到默认条件', () => {
  const defaults = normalizeStockChangePreferences(null)
  assert.equal(defaults.bullishRatio, 1.5)
  assert.equal(defaults.bullishMinCount, 5)
  const saved = normalizeStockChangePreferences({
    keyword: '茅台', category: 'trade', selectedTypes: ['large_buy', 'large_sell', 'big_buy_order', 'bad'],
    minutes: 15, marketCapMin: null, marketCapMax: null, onlyWatched: true, recentOnly: true, bullishRatio: 2,
  })
  assert.deepEqual(saved.selectedTypes, ['large_buy', 'large_sell'])
  assert.equal(saved.marketCapMin, null)
  assert.deepEqual(normalizeStockChangePreferences(JSON.parse(JSON.stringify(saved))), saved)
  const invalid = normalizeStockChangePreferences({ category: 'bad', minutes: -1, direction: 'bad', selectedTypes: 'large_buy', bullishRatio: 1, bullishMinCount: -1, marketCapMin: 300, marketCapMax: 50 })
  assert.deepEqual(invalid, defaults)
})

test('偏多优势按全部异动次数而非倍数排序，同次数最近优先，展示全部达标股票', () => {
  const rows = [
    ...stockEvents('600001', 9, 6),
    ...stockEvents('600002', 10, 0),
    ...stockEvents('600003', 10, 0, 0, '10:01:00'),
    ...Array.from({ length: 12 }, (_, index) => stockEvents(`601${String(index).padStart(3, '0')}`, 3, 2)).flat(),
  ]
  const stocks = filterBullishStocks(rows, 1.5, 5)
  assert.equal(stocks.length, 15)
  assert.deepEqual(stocks.slice(0, 3).map(stock => stock.code), ['600001', '600003', '600002'])
  assert.equal(rankChangedStocks(rows).length, 10)
  const excludedTop = Array.from({ length: 11 }, (_, index) => stockEvents(`602${String(index).padStart(3, '0')}`, 6, 6)).flat()
  assert.deepEqual(filterBullishStocks([...excludedTop, ...stockEvents('600004', 3, 2)], 1.5, 5).map(stock => stock.code), ['600004'])
})

test('偏多优势拒绝空值、非有限值、非偏多倍数和非法样本门槛', () => {
  const rows = stockEvents('600001', 5, 0)
  for (const ratio of [undefined, NaN, Infinity, 0, 1, -1]) {
    assert.equal(validBullishFilter(ratio, 5), false)
    assert.deepEqual(filterBullishStocks(rows, ratio, 5), [])
  }
  for (const minCount of [undefined, NaN, Infinity, -1, 1.5]) {
    assert.equal(validBullishFilter(1.5, minCount), false)
    assert.deepEqual(filterBullishStocks(rows, 1.5, minCount), [])
  }
  assert.equal(validBullishFilter(1.5, 0), true)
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
