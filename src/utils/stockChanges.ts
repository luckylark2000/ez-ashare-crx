import type { FullQuote, StockChangeItem, StockChangeType } from 'stock-sdk'

export type ChangeDirection = 'up' | 'down' | 'neutral'
export type ChangeCategory = 'trade' | 'order' | 'price' | 'limit' | 'auction' | 'trend'

export const DEFAULT_MARKET_CAP_RANGE = { min: 50, max: 200 } as const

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

export function summarizeChanges(events: ChangeEvent[]) {
  return {
    total: events.length,
    stocks: new Set(events.map(item => item.code)).size,
    up: events.filter(item => item.direction === 'up').length,
    down: events.filter(item => item.direction === 'down').length,
    neutral: events.filter(item => item.direction === 'neutral').length,
  }
}

export function rankChangedStocks(events: ChangeEvent[]) {
  const stocks = new Map<string, { code: string; name: string; count: number; up: number; down: number; latest: string }>()
  for (const event of events) {
    const stock = stocks.get(event.code) ?? { code: event.code, name: event.name, count: 0, up: 0, down: 0, latest: event.time }
    stock.count++
    if (event.direction === 'up') stock.up++
    if (event.direction === 'down') stock.down++
    if (event.time > stock.latest) stock.latest = event.time
    stocks.set(event.code, stock)
  }
  return [...stocks.values()].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest)).slice(0, 10)
}

export function parseWatchedCodes(input: string) {
  const tokens = input.split(/[\s,，;；]+/).filter(Boolean)
  const codes = tokens.map(code => code.toLowerCase().replace(/^(sh|sz|bj)/, ''))
  return { codes: [...new Set(codes.filter(code => /^\d{6}$/.test(code)))], invalid: tokens.filter((_, i) => !/^\d{6}$/.test(codes[i]!)) }
}

export function isMonitoringSession(time: string) {
  return (time >= '09:15:00' && time <= '11:30:30') || (time >= '13:00:00' && time <= '15:01:00')
}
