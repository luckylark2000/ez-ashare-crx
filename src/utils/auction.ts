import type { AuctionItem, AuctionSymbol } from '../api/auction.types.ts'
import { formatNumber } from './quoteFormat.ts'

export const AUCTION_WATCHLIST_KEY = 'auctionWatchlist'
export const AUCTION_LIMIT = 100
export const AUCTION_STEPS = [
  { time: '09:15', title: '可撤单试算', description: '09:15—09:20，申报可撤销' },
  { time: '09:20', title: '不可撤单', description: '09:20—09:25，关注价格与匹配变化' },
  { time: '09:25', title: '开盘撮合', description: '形成开盘结果，等待上游终态就绪' },
  { time: '09:30', title: '竞价复盘', description: '连续竞价开始，保留开盘竞价口径' },
] as const

export function auctionSession(time: string) {
  if (time < '09:15:00') return { index: -1, label: '等待开盘竞价', stage: 'final' as const, live: false }
  if (time < '09:20:00') return { index: 0, label: '可撤单试算', stage: 'live' as const, live: true }
  if (time < '09:25:00') return { index: 1, label: '不可撤单阶段', stage: 'live' as const, live: true }
  if (time < '09:30:00') return { index: 2, label: '等待终态数据', stage: 'final' as const, live: false }
  return { index: 3, label: '竞价复盘', stage: 'final' as const, live: false }
}

export function auctionPhaseLabel(phase: string) {
  return phase === 'final' ? '终态快照' : phase === 'live' ? '实时试算' : '阶段待确认'
}

export function finiteValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function auctionPct(item: { auction_price?: unknown; auction_pct?: unknown }): number | null {
  return (finiteValue(item.auction_price) ?? 0) > 0 ? finiteValue(item.auction_pct) : null
}

export function auctionBoard(thscode: string) {
  if (/^688\d{3}\.SH$/.test(thscode)) return '科创板'
  if (/^30\d{4}\.SZ$/.test(thscode)) return '创业板'
  if (/^\d{6}\.BJ$/.test(thscode)) return '北交所'
  if (/^60\d{4}\.SH$/.test(thscode) || /^00\d{4}\.SZ$/.test(thscode)) return '主板'
  return '其他'
}

// 同花顺金额为元，与 stock-sdk 的万元口径分开格式化。
export function formatAuctionAmount(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value < 0) return '--'
  if (value >= 100_000_000) return `${formatNumber(value / 100_000_000)} 亿`
  if (value >= 10_000) return `${formatNumber(value / 10_000)} 万`
  return formatNumber(value)
}

export function parseAuctionWatchlist(value: unknown): AuctionSymbol[] {
  if (!Array.isArray(value)) return []
  const symbols = new Map<string, AuctionSymbol>()
  for (const item of value) {
    if (!item || typeof item.thscode !== 'string' || !/^\d{6}\.(SH|SZ|BJ)$/.test(item.thscode)) continue
    if (typeof item.name !== 'string') continue
    symbols.set(item.thscode, { thscode: item.thscode, name: item.name })
    if (symbols.size === AUCTION_LIMIT) break
  }
  return [...symbols.values()]
}

export function collectAuctionRows(items: AuctionItem[], symbols: AuctionSymbol[]) {
  const requested = new Map(symbols.map(item => [item.thscode, item]))
  const result = new Map<string, AuctionItem>()
  for (const item of items) {
    if (!item || !requested.has(item.thscode)) continue
    result.set(item.thscode, { ...item, name: item.name || requested.get(item.thscode)!.name })
  }
  return [...result.values()]
}

export function summarizeAuction(items: AuctionItem[]) {
  const percentages = items.map(auctionPct).filter((value): value is number => value != null).sort((a, b) => a - b)
  const count = percentages.length
  const high = percentages.filter(value => value > 0).length
  const low = percentages.filter(value => value < 0).length
  const amounts = items.filter(item => auctionPct(item) != null).map(item => finiteValue(item.auction_amount))
    .filter((value): value is number => value != null && value >= 0)
  const median = count ? (percentages[Math.floor((count - 1) / 2)]! + percentages[Math.floor(count / 2)]!) / 2 : null
  return {
    count, high, low, flat: count - high - low, median,
    highRate: count ? high / count * 100 : null,
    amount: amounts.length ? amounts.reduce((sum, value) => sum + value, 0) : null,
    amountCount: amounts.length,
    strong: percentages.filter(value => value >= 3).length,
    weak: percentages.filter(value => value <= -3).length,
    expanded: items.filter(item => auctionPct(item) != null && (finiteValue(item.auction_volume_ratio) ?? -1) >= 2).length,
    distribution: [
      { label: '< -5%', count: percentages.filter(v => v < -5).length, color: 'bg-green-600' },
      { label: '[-5%, -3%)', count: percentages.filter(v => v >= -5 && v < -3).length, color: 'bg-green-500' },
      { label: '[-3%, 0%)', count: percentages.filter(v => v >= -3 && v < 0).length, color: 'bg-green-400' },
      { label: '平开', count: percentages.filter(v => v === 0).length, color: 'bg-slate-400' },
      { label: '(0%, 3%)', count: percentages.filter(v => v > 0 && v < 3).length, color: 'bg-red-300' },
      { label: '[3%, 5%)', count: percentages.filter(v => v >= 3 && v < 5).length, color: 'bg-red-400' },
      { label: '≥ 5%', count: percentages.filter(v => v >= 5).length, color: 'bg-red-500' },
    ],
  }
}

export interface AuctionFilters {
  query: string
  board: string
  direction: string
  minAmount: number | null
  minVolumeRatio: number | null
  excludeST: boolean
}

export function filterAuctionRows(items: AuctionItem[], filters: AuctionFilters) {
  const query = filters.query.trim().toLowerCase()
  return items.filter(item => {
    const pct = auctionPct(item)
    if (query && !`${item.name} ${item.thscode}`.toLowerCase().includes(query)) return false
    if (filters.board && auctionBoard(item.thscode) !== filters.board) return false
    if (filters.excludeST && /ST|退/i.test(item.name)) return false
    if (filters.direction === 'high' && !(pct != null && pct > 0)) return false
    if (filters.direction === 'low' && !(pct != null && pct < 0)) return false
    if (filters.direction === 'strong' && !(pct != null && pct >= 3)) return false
    if (filters.direction === 'weak' && !(pct != null && pct <= -3)) return false
    if (filters.direction === 'flat' && pct !== 0) return false
    if (filters.minAmount != null && !((finiteValue(item.auction_amount) ?? -1) >= filters.minAmount * 10_000)) return false
    if (filters.minVolumeRatio != null && !((finiteValue(item.auction_volume_ratio) ?? -1) >= filters.minVolumeRatio)) return false
    return true
  })
}

export function sortAuctionRows(items: AuctionItem[], field: keyof AuctionItem, descending = true) {
  const value = (item: AuctionItem) => field === 'auction_pct' ? auctionPct(item) : finiteValue(item[field])
  return [...items].sort((a, b) => {
    const left = value(a)
    const right = value(b)
    if (left == null) return right == null ? a.thscode.localeCompare(b.thscode) : 1
    if (right == null) return -1
    return (descending ? right - left : left - right) || a.thscode.localeCompare(b.thscode)
  })
}
