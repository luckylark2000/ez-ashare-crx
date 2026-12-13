const numberFormatter = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

export function formatNumber(value: number | null | undefined) {
  return value != null && Number.isFinite(value) ? numberFormatter.format(value) : '--'
}

export function formatSigned(value: number | null | undefined, suffix = '') {
  if (value == null || !Number.isFinite(value)) return '--'
  return `${value > 0 ? '+' : ''}${formatNumber(value)}${suffix}`
}

export function formatPercent(value: number | null | undefined) {
  return value != null && Number.isFinite(value) ? `${formatNumber(value)}%` : '--'
}

export function trendClass(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return 'text-slate-400'
  return value >= 0 ? 'text-red-500' : 'text-green-600'
}

export function formatVolume(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '--'
  if (value >= 100_000_000) return `${formatNumber(value / 100_000_000)} 亿手`
  if (value >= 10_000) return `${formatNumber(value / 10_000)} 万手`
  return `${formatNumber(value)} 手`
}

// quotes.cn / batch.byCodes 的成交额单位均为万元。
export function formatAmount(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '--'
  return value >= 10_000
    ? `${formatNumber(value / 10_000)} 亿元`
    : `${formatNumber(value)} 万元`
}

export function formatQuoteTime(timestamp: number | null | undefined) {
  return timestamp != null && Number.isFinite(timestamp)
    ? dateFormatter.format(timestamp)
    : '--'
}
