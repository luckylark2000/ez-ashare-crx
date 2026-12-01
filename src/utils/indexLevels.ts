import type { FullQuote, HistoryKline } from 'stock-sdk'
import { calcATR, calcBOLL, calcMA } from 'stock-sdk/indicators'

export const INDEX_LEVEL_RULES = {
  lookback: 120,
  minBars: 60,
  swingWindow: 3,
  atrPeriod: 14,
  mergeAtrRatio: 0.25,
  levelsPerSide: 2,
} as const

export interface LevelEvidence {
  price: number
  label: string
}

export interface PriceZone {
  low: number
  high: number
  evidence: LevelEvidence[]
  /** 最近边界相对现价的百分比；支撑为负，压力为正。 */
  distancePercent: number
}

export interface IndexLevelBasis {
  sessionDate: string
  baseDate: string
  prevClose: number
  barCount: number
  atr: number
  tolerance: number
  pivot: { p: number; s1: number; s2: number; r1: number; r2: number }
  candidates: LevelEvidence[]
}

export interface IndexLevelAnalysis extends IndexLevelBasis {
  supports: PriceZone[]
  resistances: PriceZone[]
  activeZones: PriceZone[]
}

type IndexQuote = Pick<FullQuote, 'time' | 'price' | 'prevClose' | 'high' | 'low' | 'volume' | 'open'>
type ValidIndexBar = HistoryKline & { open: number; high: number; low: number; close: number }

function hasValidPrices(bar: HistoryKline): bar is ValidIndexBar {
  return [bar.open, bar.high, bar.low, bar.close].every(value => value != null && Number.isFinite(value) && value > 0)
}

export function indexSessionDate(quote: Pick<FullQuote, 'time'> | null) {
  if (!quote || !/^\d{14}$/.test(quote.time)) return ''
  const day = quote.time.slice(0, 8)
  const date = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
  const timestamp = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date ? date : ''
}

/** 所有历史指标仅使用行情日期之前的完整日线，避免混入未收盘数据。 */
export function createIndexLevelBasis(history: HistoryKline[], sessionDate: string, prevClose: number): IndexLevelBasis {
  const unique = new Map<string, ValidIndexBar>()
  for (const bar of history) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bar.date) || bar.date >= sessionDate) continue
    if (!hasValidPrices(bar)
      || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close)) {
      throw new Error('历史日线存在无效价格，暂不计算支撑压力。')
    }
    unique.set(bar.date, bar)
  }
  const bars = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-INDEX_LEVEL_RULES.lookback)
  if (bars.length < INDEX_LEVEL_RULES.minBars) throw new Error('完整日线不足 60 根，暂不计算支撑压力。')
  const previous = bars[bars.length - 1]!
  // 休市期间行情日期仍为最近交易日；以行情日期而非设备日期确定“上一交易日”。
  if (!Number.isFinite(prevClose) || prevClose <= 0 || Math.abs(previous.close - prevClose) > 0.02) {
    throw new Error('历史日线与行情昨收不一致，等待数据更新后重试。')
  }
  const closes = bars.map(bar => bar.close)
  const ma = calcMA(closes, { periods: [20, 60], decimals: 6 }).at(-1)!
  const boll = calcBOLL(closes, { period: 20, stdDev: 2, decimals: 6 }).at(-1)!
  const atr = calcATR(bars, { period: INDEX_LEVEL_RULES.atrPeriod, decimals: 6 }).at(-1)?.atr
  if (atr == null || !Number.isFinite(atr) || atr <= 0) throw new Error('近期波幅不足，暂不生成支撑压力区间。')
  const p = (previous.high + previous.low + previous.close) / 3
  const pivot = {
    p,
    s1: 2 * p - previous.high,
    s2: p - (previous.high - previous.low),
    r1: 2 * p - previous.low,
    r2: p + (previous.high - previous.low),
  }
  const candidates: LevelEvidence[] = []
  const add = (price: number | null | undefined, label: string) => {
    if (price != null && Number.isFinite(price) && price > 0) candidates.push({ price, label })
  }
  add(previous.high, '前一交易日高点')
  add(previous.low, '前一交易日低点')
  add(pivot.p, '枢轴 P')
  add(pivot.s1, '枢轴 S1')
  add(pivot.s2, '枢轴 S2')
  add(pivot.r1, '枢轴 R1')
  add(pivot.r2, '枢轴 R2')
  add(ma.ma20, 'MA20')
  add(ma.ma60, 'MA60')
  add(boll.upper, '布林上轨')
  add(boll.lower, '布林下轨')
  const window = INDEX_LEVEL_RULES.swingWindow
  for (let i = window; i < bars.length - window; i++) {
    const bar = bars[i]!
    const neighbors = bars.slice(i - window, i + window + 1).filter((_, offset) => offset !== window)
    // 严格高于/低于左右各 3 根，右侧已完成才确认；平台等高不重复计点。
    if (neighbors.every(other => bar.high > other.high)) add(bar.high, `${bar.date} 前高`)
    if (neighbors.every(other => bar.low < other.low)) add(bar.low, `${bar.date} 前低`)
  }
  return {
    sessionDate, baseDate: previous.date, prevClose: previous.close, barCount: bars.length, atr,
    tolerance: atr * INDEX_LEVEL_RULES.mergeAtrRatio, pivot, candidates,
  }
}

/** 以整组最大价差约束聚类，避免相邻价位链式连接成过宽区域。 */
export function clusterPriceLevels(candidates: LevelEvidence[], tolerance: number, price: number): PriceZone[] {
  const zones: PriceZone[] = []
  for (const item of [...candidates].sort((a, b) => a.price - b.price)) {
    const previous = zones[zones.length - 1]
    if (previous && item.price - previous.low <= tolerance) {
      previous.high = item.price
      previous.evidence.push(item)
    } else {
      zones.push({ low: item.price, high: item.price, evidence: [item], distancePercent: 0 })
    }
  }
  return zones.map(zone => ({
    ...zone,
    distancePercent: ((zone.high < price ? zone.high : zone.low > price ? zone.low : price) / price - 1) * 100,
  }))
}

export function analyzeIndexLevels(basis: IndexLevelBasis, quote: IndexQuote): IndexLevelAnalysis {
  if (indexSessionDate(quote) !== basis.sessionDate) {
    throw new Error('行情日期已变化，正在更新历史日线。')
  }
  if (!Number.isFinite(quote.prevClose) || Math.abs(quote.prevClose - basis.prevClose) > 0.02) {
    throw new Error('行情昨收已变化，请刷新历史日线后重试。')
  }
  if (!Number.isFinite(quote.price) || quote.price <= 0) throw new Error('暂未获取到有效指数点位。')
  const candidates = [...basis.candidates]
  if (quote.volume > 0 && quote.open > 0 && Number.isFinite(quote.high) && Number.isFinite(quote.low)
    && quote.high > quote.low && quote.low > 0 && quote.price >= quote.low && quote.price <= quote.high) {
    candidates.push({ price: quote.low, label: '当日低点（随行情更新）' })
    candidates.push({ price: quote.high, label: '当日高点（随行情更新）' })
  }
  const zones = clusterPriceLevels(candidates, basis.tolerance, quote.price)
  return {
    ...basis,
    supports: zones.filter(zone => zone.high < quote.price).reverse().slice(0, INDEX_LEVEL_RULES.levelsPerSide),
    resistances: zones.filter(zone => zone.low > quote.price).slice(0, INDEX_LEVEL_RULES.levelsPerSide),
    activeZones: zones.filter(zone => zone.low <= quote.price && zone.high >= quote.price),
  }
}
