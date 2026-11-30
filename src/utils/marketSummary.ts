import type { FullQuote } from 'stock-sdk'

export type MarketQuote = Pick<FullQuote,
  'code' | 'time' | 'timestamp' | 'volume' | 'amount' | 'price' | 'prevClose' | 'limitUp' | 'limitDown'>

export interface MarketSummary {
  volume: number
  amount: number
  count: number
  total: number
  date: string
  time: string
  riseCount: number
  fallCount: number
  flatCount: number
  inactiveCount: number
  limitUpCount: number
  limitDownCount: number
  missingLimitCount: number
}

function normalizeCode(code: string) {
  return code.replace(/^(sh|sz|bj)/i, '')
}

function hasValidTime(quote: MarketQuote) {
  if (!/^\d{14}$/.test(quote.time) || quote.timestamp == null || !Number.isFinite(quote.timestamp)) {
    return false
  }
  // SDK 的时间戳为 UTC 毫秒，time 为北京时间；两者须指向同一时刻。
  const localTime = new Date(quote.timestamp + 8 * 60 * 60 * 1_000)
  if (!Number.isFinite(localTime.getTime())) return false
  return localTime.toISOString().slice(0, 19).replace(/\D/g, '') === quote.time
}

function hasLimitPrice(price: number | null): price is number {
  return price != null && Number.isFinite(price) && price > 0
}

/** 汇总同一交易日的 A 股行情；涨跌家数仅统计当日有成交的股票。 */
export function summarizeMarket(codes: string[], quotes: MarketQuote[]): MarketSummary {
  const expectedCodes = new Set(codes.map(normalizeCode))
  const uniqueQuotes = new Map<string, MarketQuote>()
  for (const quote of quotes) {
    const code = normalizeCode(quote.code)
    if (!expectedCodes.has(code) || !hasValidTime(quote)
      || !Number.isFinite(quote.volume) || quote.volume < 0
      || !Number.isFinite(quote.amount) || quote.amount < 0
      || !Number.isFinite(quote.price) || quote.price < 0
      || !Number.isFinite(quote.prevClose) || quote.prevClose < 0) continue
    const previous = uniqueQuotes.get(code)
    if (!previous || quote.time > previous.time) uniqueQuotes.set(code, quote)
  }

  const latestTime = [...uniqueQuotes.values()].reduce((latest, quote) => (
    quote.time > latest ? quote.time : latest
  ), '')
  if (!latestTime) throw new Error('暂未获取到有效的全市场行情')
  const day = latestTime.slice(0, 8)
  const summary: MarketSummary = {
    volume: 0,
    amount: 0,
    count: 0,
    total: expectedCodes.size,
    date: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`,
    time: `${latestTime.slice(8, 10)}:${latestTime.slice(10, 12)}:${latestTime.slice(12, 14)}`,
    riseCount: 0,
    fallCount: 0,
    flatCount: 0,
    inactiveCount: 0,
    limitUpCount: 0,
    limitDownCount: 0,
    missingLimitCount: 0,
  }

  for (const quote of uniqueQuotes.values()) {
    // 停牌股票可能保留历史行情，不能将其成交量累加到最新交易日。
    if (!quote.time.startsWith(day)) continue
    summary.count++
    summary.volume += quote.volume
    summary.amount += quote.amount
    if (quote.volume === 0 || quote.price <= 0 || quote.prevClose <= 0) {
      summary.inactiveCount++
      continue
    }

    // 统一按分比较价格，避免小数误差；不硬编码 5% / 10% / 20% / 30%。
    const price = Math.round(quote.price * 100)
    const previousClose = Math.round(quote.prevClose * 100)
    if (price > previousClose) summary.riseCount++
    else if (price < previousClose) summary.fallCount++
    else summary.flatCount++

    if (quote.limitUp == null || !Number.isFinite(quote.limitUp)
      || quote.limitDown == null || !Number.isFinite(quote.limitDown)) summary.missingLimitCount++
    if (hasLimitPrice(quote.limitUp) && price === Math.round(quote.limitUp * 100)) summary.limitUpCount++
    if (hasLimitPrice(quote.limitDown) && price === Math.round(quote.limitDown * 100)) summary.limitDownCount++
  }

  return summary
}
