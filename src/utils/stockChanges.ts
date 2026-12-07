import type { FullQuote, StockChangeItem, StockChangeType } from 'stock-sdk'

export type ChangeDirection = 'up' | 'down' | 'neutral'
export type ChangeCategory = 'trade' | 'order' | 'price' | 'limit' | 'auction' | 'trend'

export const DEFAULT_MARKET_CAP_RANGE = { min: 50, max: 200 } as const
export const DEFAULT_BULLISH_FILTER = { ratio: 1.5, minCount: 5 } as const
export const CHANGE_TIME_WINDOWS = [0, 5, 15, 30, 60] as const

export type ChangeQuote = Pick<FullQuote, 'code' | 'timestamp' | 'price' | 'high' | 'volume' | 'changePercent' | 'amount' | 'turnoverRate' | 'totalMarketCap'>

export function collectChangeQuotes(quotes: ChangeQuote[], requestedCodes: string[]) {
  const requested = new Set(requestedCodes)
  const result = new Map<string, ChangeQuote>()
  for (const quote of quotes) {
    const code = mainBoardCode(quote.code)
    if (code && requested.has(code)) result.set(code, { ...quote, code })
  }
  return result
}

/** 旧交易日或时间不明的行情不混入当日价格背景；成交额单位为万元。 */
export function changeQuoteContext(quote: ChangeQuote | undefined, date: string) {
  const timestamp = quote?.timestamp != null && Number.isFinite(quote.timestamp) ? quote.timestamp : null
  const current = timestamp != null && chinaClock(timestamp).date === date
  const nonnegative = (value: number | null | undefined) => value != null && Number.isFinite(value) && value >= 0 ? value : null
  const price = current && quote && quote.price > 0 && Number.isFinite(quote.price) ? quote.price : null
  const high = current && quote && quote.high > 0 && Number.isFinite(quote.high) ? quote.high : null
  return {
    timestamp,
    current,
    price,
    changePercent: price != null && Number.isFinite(quote?.changePercent) ? quote!.changePercent : null,
    highDrawdown: price != null && high != null && price <= high && quote!.volume > 0 ? (price / high - 1) * 100 : null,
    amount: current ? nonnegative(quote?.amount) : null,
    turnoverRate: current ? nonnegative(quote?.turnoverRate) : null,
    marketCap: current ? nonnegative(quote?.totalMarketCap) : null,
  }
}

/** 仅沪深主板 A 股；校验前缀，避免将指数、B股及其他板块混入。 */
export function mainBoardCode(value: string): string | null {
  const match = /^(sh|sz|bj)?(\d{6})$/i.exec(value)
  if (!match) return null
  const prefix = match[1]?.toLowerCase()
  const code = match[2]!
  if (/^60[0135]\d{3}$/.test(code) && (!prefix || prefix === 'sh')) return code
  if (/^00[0-3]\d{3}$/.test(code) && (!prefix || prefix === 'sz')) return code
  return null
}

export function validMarketCap(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value > 0
}

/** quotes.cn / batch.byCodes 的 totalMarketCap 已是亿元，不再换算。 */
export function collectMarketCaps(quotes: Pick<FullQuote, 'code' | 'totalMarketCap'>[], requestedCodes: string[]) {
  const requested = new Set(requestedCodes)
  const caps = new Map<string, number>()
  for (const quote of quotes) {
    const code = mainBoardCode(quote.code)
    if (code && requested.has(code) && validMarketCap(quote.totalMarketCap)) caps.set(code, quote.totalMarketCap)
  }
  return caps
}

export function validMarketCapRange(min: number | undefined, max: number | undefined) {
  return (min == null || (Number.isFinite(min) && min >= 0))
    && (max == null || (Number.isFinite(max) && max >= 0))
    && (min == null || max == null || min <= max)
}

export const CHANGE_CATEGORIES: { value: ChangeCategory; label: string }[] = [
  { value: 'trade', label: '大单成交' }, { value: 'order', label: '盘口挂单' },
  { value: 'price', label: '短线价格' }, { value: 'limit', label: '涨跌停' },
  { value: 'auction', label: '集合竞价' }, { value: 'trend', label: '趋势突破' },
]

// 方向只描述事件本身，不推断交易者身份或后续涨跌。
export const CHANGE_TYPES: { value: StockChangeType; label: string; direction: ChangeDirection; category: ChangeCategory }[] = [
  { value: 'rocket_launch', label: '火箭发射', direction: 'up', category: 'price' },
  { value: 'quick_rebound', label: '快速反弹', direction: 'up', category: 'price' },
  { value: 'large_buy', label: '大笔买入', direction: 'up', category: 'trade' },
  { value: 'limit_up_seal', label: '封涨停板', direction: 'up', category: 'limit' },
  { value: 'limit_down_open', label: '打开跌停板', direction: 'up', category: 'limit' },
  { value: 'big_buy_order', label: '有大买盘', direction: 'up', category: 'order' },
  { value: 'auction_up', label: '竞价上涨', direction: 'up', category: 'auction' },
  { value: 'high_open_5d', label: '高开5日线', direction: 'up', category: 'trend' },
  { value: 'gap_up', label: '向上缺口', direction: 'up', category: 'trend' },
  { value: 'high_60d', label: '60日新高', direction: 'up', category: 'trend' },
  { value: 'surge_60d', label: '60日大幅上涨', direction: 'up', category: 'trend' },
  { value: 'accelerate_down', label: '加速下跌', direction: 'down', category: 'price' },
  { value: 'high_dive', label: '高台跳水', direction: 'down', category: 'price' },
  { value: 'large_sell', label: '大笔卖出', direction: 'down', category: 'trade' },
  { value: 'limit_down_seal', label: '封跌停板', direction: 'down', category: 'limit' },
  { value: 'limit_up_open', label: '打开涨停板', direction: 'down', category: 'limit' },
  { value: 'big_sell_order', label: '有大卖盘', direction: 'down', category: 'order' },
  { value: 'auction_down', label: '竞价下跌', direction: 'down', category: 'auction' },
  { value: 'low_open_5d', label: '低开5日线', direction: 'down', category: 'trend' },
  { value: 'gap_down', label: '向下缺口', direction: 'down', category: 'trend' },
  { value: 'low_60d', label: '60日新低', direction: 'down', category: 'trend' },
  { value: 'drop_60d', label: '60日大幅下跌', direction: 'down', category: 'trend' },
]

const typeMap = new Map(CHANGE_TYPES.map(item => [item.value as string, item]))
const chinaFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function chinaClock(now = Date.now()) {
  const parts = chinaFormatter.formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}:${part('second')}` }
}

export function changeMeta(type: string) { return typeMap.get(type) }
export function changeDescription(type: string) {
  const descriptions: Record<StockChangeType, string> = {
    rocket_launch: '价格短时间快速向上拉升', quick_rebound: '价格从低位快速回升',
    large_buy: '出现符合数据源规则的大额主动买入成交', large_sell: '出现符合数据源规则的大额主动卖出成交',
    big_buy_order: '买方出现大额委托，挂单可能撤销或尚未成交', big_sell_order: '卖方出现大额委托，挂单可能撤销或尚未成交',
    limit_up_seal: '价格触及涨停并出现封板', limit_down_seal: '价格触及跌停并出现封板',
    limit_down_open: '跌停板被打开', limit_up_open: '涨停板被打开，留意封板稳定性',
    auction_up: '集合竞价阶段价格向上异动', auction_down: '集合竞价阶段价格向下异动',
    high_open_5d: '开盘价高于5日均线', low_open_5d: '开盘价低于5日均线',
    gap_up: '价格出现向上跳空缺口', gap_down: '价格出现向下跳空缺口',
    high_60d: '价格创60日新高', low_60d: '价格创60日新低',
    surge_60d: '触发数据源的60日大幅上涨条件', drop_60d: '触发数据源的60日大幅下跌条件',
    accelerate_down: '价格短时间加速下行', high_dive: '价格从日内高位快速回落',
  }
  return descriptions[type as StockChangeType] ?? '数据源新增的异动类型，暂未归类'
}
export function directionLabel(direction: ChangeDirection) {
  return direction === 'up' ? '偏多' : direction === 'down' ? '偏空' : '未分类'
}
export function directionClass(direction: ChangeDirection) {
  return direction === 'up' ? 'text-red-500' : direction === 'down' ? 'text-green-600' : 'text-slate-500'
}

export interface ChangeEvent extends StockChangeItem {
  id: string
  date: string
  timestamp: number
  direction: ChangeDirection
  category: ChangeCategory | 'unknown'
}

export function mergeChangeEvents(previous: ChangeEvent[], incoming: StockChangeItem[], date: string, baseline: boolean) {
  const events = new Map(previous.filter(item => item.date === date).map(item => [item.id, item]))
  const newIds = new Set<string>()
  for (const item of incoming) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(item.time)) continue
    const timestamp = Date.parse(`${date}T${item.time}+08:00`)
    if (!Number.isFinite(timestamp)) continue
    const id = JSON.stringify([date, item.time, item.code, item.typeCode, item.info])
    if (!baseline && !events.has(id)) newIds.add(id)
    const meta = changeMeta(item.changeType)
    events.set(id, { ...item, id, date, timestamp, direction: meta?.direction ?? 'neutral', category: meta?.category ?? 'unknown' })
  }
  return { events: [...events.values()].sort((a, b) => b.timestamp - a.timestamp || a.id.localeCompare(b.id)), newIds }
}

export interface ChangeFilters {
  keyword: string
  direction: ChangeDirection | 'all'
  category: ChangeCategory | ''
  types: StockChangeType[]
  minutes: number
  onlyWatched: boolean
  watchedCodes: string[]
  now: number
  marketCaps: ReadonlyMap<string, number>
  marketCapMin: number | undefined
  marketCapMax: number | undefined
}

export function filterChangeEvents(events: ChangeEvent[], filters: ChangeFilters) {
  if (!validMarketCapRange(filters.marketCapMin, filters.marketCapMax)) return []
  const query = filters.keyword.trim().toLowerCase()
  const watched = new Set(filters.watchedCodes)
  const types = new Set<string>(filters.types)
  return events.filter(item => {
    const code = mainBoardCode(item.code)
    const cap = code ? filters.marketCaps.get(code) : undefined
    return code != null && validMarketCap(cap)
    && (filters.marketCapMin == null || cap >= filters.marketCapMin)
    && (filters.marketCapMax == null || cap <= filters.marketCapMax)
    && (!query || `${item.code} ${item.name}`.toLowerCase().includes(query))
    && (filters.direction === 'all' || item.direction === filters.direction)
    && (!filters.category || item.category === filters.category)
    && (!types.size || types.has(item.changeType))
    && (!filters.onlyWatched || watched.has(item.code))
    && (!filters.minutes || (item.timestamp >= filters.now - filters.minutes * 60_000 && item.timestamp <= filters.now))
  })
}

/** 类型、方向及本轮新增仅筛选事件明细，统计始终保留完整双向类别。 */
export function changeEventScopes(events: ChangeEvent[], filters: ChangeFilters, onlyNew: boolean, newIds: ReadonlySet<string>) {
  const daily = filterChangeEvents(events, { ...filters, minutes: 0, direction: 'all', types: [] })
  const scope = filters.minutes ? recentChangeEvents(daily, filters.now, filters.minutes) : daily
  const types = new Set<string>(filters.types)
  const details = scope.filter(event => (!types.size || types.has(event.changeType)) && (!onlyNew || newIds.has(event.id)))
  return { daily, scope, details }
}

export function summarizeChanges(events: ChangeEvent[]) {
  return {
    total: events.length,
    stocks: new Set(events.map(item => item.code)).size,
    up: events.filter(item => item.direction === 'up').length,
    down: events.filter(item => item.direction === 'down').length,
    neutral: events.filter(item => item.direction === 'neutral').length,
  }
}

export interface StockChangeSummary {
  code: string
  name: string
  count: number
  up: number
  down: number
  latest: string
  latestUp: string
  categories: Record<ChangeCategory | 'unknown', { up: number; down: number }>
}

export function aggregateChangedStocks(events: ChangeEvent[]): StockChangeSummary[] {
  const stocks = new Map<string, StockChangeSummary>()
  for (const event of events) {
    const stock = stocks.get(event.code) ?? {
      code: event.code, name: event.name, count: 0, up: 0, down: 0, latest: event.time, latestUp: '',
      categories: {
        trade: { up: 0, down: 0 }, order: { up: 0, down: 0 }, price: { up: 0, down: 0 },
        limit: { up: 0, down: 0 }, auction: { up: 0, down: 0 }, trend: { up: 0, down: 0 }, unknown: { up: 0, down: 0 },
      },
    }
    stock.count++
    if (event.direction === 'up') {
      stock.up++
      stock.categories[event.category].up++
      if (event.time > stock.latestUp) stock.latestUp = event.time
    }
    if (event.direction === 'down') {
      stock.down++
      stock.categories[event.category].down++
    }
    if (event.time > stock.latest) stock.latest = event.time
    stocks.set(event.code, stock)
  }
  return [...stocks.values()].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest) || a.code.localeCompare(b.code))
}

export function rankChangedStocks(events: ChangeEvent[]) {
  return aggregateChangedStocks(events).slice(0, 10)
}

export function validBullishFilter(ratio: number | undefined, minCount: number | undefined) {
  return ratio != null && Number.isFinite(ratio) && ratio > 1
    && minCount != null && Number.isSafeInteger(minCount) && minCount >= 0
}

export function meetsBullishFilter(stock: Pick<StockChangeSummary, 'up' | 'down'>, ratio: number, minCount: number) {
  return stock.up + stock.down >= minCount && stock.up > 0
    && (stock.down === 0 || stock.up / stock.down >= ratio)
}

/** 先汇总双向事件，再筛选；未分类事件仅计入展示总数，不参与样本门槛或多空比。 */
export function filterBullishStocks(events: ChangeEvent[], ratio: number | undefined, minCount: number | undefined) {
  if (!validBullishFilter(ratio, minCount)) return []
  return aggregateChangedStocks(events).filter(stock => meetsBullishFilter(stock, ratio!, minCount!))
}

export function recentChangeEvents(events: ChangeEvent[], now: number, minutes: number) {
  const date = chinaClock(now).date
  return events.filter(event => event.date === date && event.timestamp <= now && event.timestamp >= now - minutes * 60_000)
}

/** 股票及类别范围一致；今日/近期均取完整方向数据，不受明细类型、新增开关影响。 */
export function buildBullishStocks(scopeEvents: ChangeEvent[], dayEvents: ChangeEvent[], now: number, ratio: number | undefined, minCount: number | undefined, recentOnly = false) {
  if (!validBullishFilter(ratio, minCount)) return []
  const daily = new Map(aggregateChangedStocks(dayEvents).map(stock => [stock.code, stock]))
  const recent5 = new Map(aggregateChangedStocks(recentChangeEvents(dayEvents, now, 5)).map(stock => [stock.code, stock]))
  const recent15 = new Map(aggregateChangedStocks(recentChangeEvents(dayEvents, now, 15)).map(stock => [stock.code, stock]))
  return filterBullishStocks(scopeEvents, ratio, minCount).map(stock => {
    const five = recent5.get(stock.code) ?? { up: 0, down: 0 }
    const fifteen = recent15.get(stock.code) ?? { up: 0, down: 0 }
    const recentQualified = meetsBullishFilter(fifteen, ratio!, minCount!)
    const recentStatus = fifteen.up + fifteen.down < minCount! || fifteen.up + fifteen.down === 0
      ? '样本不足' : recentQualified ? '仍达标' : fifteen.down > fifteen.up ? '偏空占优' : '未达标'
    return { ...stock, daily: daily.get(stock.code) ?? stock, recent5: five, recent15: fifteen, recentQualified, recentStatus }
  }).filter(stock => !recentOnly || stock.recentQualified)
}

/** 在相同时间边界比较有/无本轮新事件的结果，避免把窗口过期误报为事件触发。 */
export function bullishTransitions(scopeEvents: ChangeEvent[], dayEvents: ChangeEvent[], newIds: ReadonlySet<string>, now: number, ratio: number | undefined, minCount: number | undefined, recentOnly = false) {
  if (!newIds.size || !validBullishFilter(ratio, minCount)) return []
  const before = new Map(aggregateChangedStocks(scopeEvents.filter(event => !newIds.has(event.id))).map(stock => [stock.code, stock]))
  const after = aggregateChangedStocks(scopeEvents)
  const recent = recentChangeEvents(dayEvents, now, 15)
  const recentBefore = new Map(aggregateChangedStocks(recent.filter(event => !newIds.has(event.id))).map(stock => [stock.code, stock]))
  const recentAfter = new Map(aggregateChangedStocks(recent).map(stock => [stock.code, stock]))
  const changed = new Set(dayEvents.filter(event => newIds.has(event.id)).map(event => event.code))
  const result: { code: string; name: string; kind: 'entered' | 'left' | 'recent-down'; reason: string }[] = []
  for (const stock of after) {
    if (!changed.has(stock.code)) continue
    const previous = before.get(stock.code) ?? { up: 0, down: 0 }
    const oldRecent = recentBefore.get(stock.code)
    const newRecent = recentAfter.get(stock.code)
    const qualified = meetsBullishFilter(stock, ratio!, minCount!) && (!recentOnly || !!newRecent && meetsBullishFilter(newRecent, ratio!, minCount!))
    const wasQualified = meetsBullishFilter(previous, ratio!, minCount!) && (!recentOnly || !!oldRecent && meetsBullishFilter(oldRecent, ratio!, minCount!))
    if (qualified !== wasQualified) result.push({
      code: stock.code, name: stock.name, kind: qualified ? 'entered' : 'left',
      reason: `${qualified ? '进入偏多优势' : '不再满足偏多条件'}：范围内偏多 ${stock.up}、偏空 ${stock.down}${recentOnly ? `；近15分钟偏多 ${newRecent?.up ?? 0}、偏空 ${newRecent?.down ?? 0}` : ''}`,
    })
    if (oldRecent && newRecent && oldRecent.up > oldRecent.down && newRecent.down > newRecent.up && newRecent.up + newRecent.down >= minCount!) {
      result.push({ code: stock.code, name: stock.name, kind: 'recent-down', reason: `近15分钟转为偏空占优：偏多 ${newRecent.up}、偏空 ${newRecent.down}` })
    }
  }
  return result
}

export interface StockChangePreferences {
  keyword: string
  direction: ChangeDirection | 'all'
  category: ChangeCategory | ''
  selectedTypes: StockChangeType[]
  minutes: number
  marketCapMin: number | null
  marketCapMax: number | null
  onlyWatched: boolean
  bullishRatio: number
  bullishMinCount: number
  recentOnly: boolean
}

export function normalizeStockChangePreferences(value: unknown): StockChangePreferences {
  const saved = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const category = CHANGE_CATEGORIES.some(item => item.value === saved.category) ? saved.category as ChangeCategory : ''
  const cap = (value: unknown, fallback: number) => value === null ? null : typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
  let min = cap(saved.marketCapMin, DEFAULT_MARKET_CAP_RANGE.min)
  let max = cap(saved.marketCapMax, DEFAULT_MARKET_CAP_RANGE.max)
  if (!validMarketCapRange(min ?? undefined, max ?? undefined)) { min = DEFAULT_MARKET_CAP_RANGE.min; max = DEFAULT_MARKET_CAP_RANGE.max }
  const savedTypes = Array.isArray(saved.selectedTypes) ? new Set(saved.selectedTypes) : new Set()
  return {
    keyword: typeof saved.keyword === 'string' ? saved.keyword : '',
    direction: ['all', 'up', 'down', 'neutral'].includes(saved.direction as string) ? saved.direction as StockChangePreferences['direction'] : 'all',
    category,
    selectedTypes: CHANGE_TYPES.filter(item => savedTypes.has(item.value) && (!category || item.category === category)).map(item => item.value),
    minutes: CHANGE_TIME_WINDOWS.includes(saved.minutes as typeof CHANGE_TIME_WINDOWS[number]) ? saved.minutes as number : 0,
    marketCapMin: min, marketCapMax: max,
    onlyWatched: saved.onlyWatched === true,
    bullishRatio: typeof saved.bullishRatio === 'number' && validBullishFilter(saved.bullishRatio, 0) ? saved.bullishRatio : DEFAULT_BULLISH_FILTER.ratio,
    bullishMinCount: typeof saved.bullishMinCount === 'number' && validBullishFilter(1.5, saved.bullishMinCount) ? saved.bullishMinCount : DEFAULT_BULLISH_FILTER.minCount,
    recentOnly: saved.recentOnly === true,
  }
}

export function parseWatchedCodes(input: string) {
  const tokens = input.split(/[\s,，;；]+/).filter(Boolean)
  const codes = tokens.map(code => code.toLowerCase().replace(/^(sh|sz|bj)/, ''))
  return { codes: [...new Set(codes.filter(code => /^\d{6}$/.test(code)))], invalid: tokens.filter((_, i) => !/^\d{6}$/.test(codes[i]!)) }
}

export function isMonitoringSession(time: string) {
  return (time >= '09:15:00' && time <= '11:30:30') || (time >= '13:00:00' && time <= '15:01:00')
}
