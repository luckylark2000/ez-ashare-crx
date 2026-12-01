import { StockSDK, type HistoryKline } from 'stock-sdk'
import { dailyCache } from './dailyCache'
import { createIndexLevelBasis, INDEX_LEVEL_RULES } from './indexLevels'

// 历史请求独立于某个面板的生命周期，避免一个面板卸载取消其他面板共用的请求。
const historySdk = new StockSDK({ timeout: 8_000, retry: { maxRetries: 1, baseDelay: 500 } })
const HISTORY_CACHE_KEY = 'ez-ashare:history:v1:sh000001:daily:unadjusted'

export async function loadIndexLevelBasis(sessionDate: string, prevClose: number, force = false) {
  const history = await dailyCache.get<HistoryKline[]>({
    key: HISTORY_CACHE_KEY,
    date: sessionDate,
    revision: String(prevClose),
    force,
    isValid(value): value is HistoryKline[] {
      if (!Array.isArray(value)) return false
      try {
        createIndexLevelBasis(value, sessionDate, prevClose)
        return true
      } catch {
        return false
      }
    },
    async load() {
      const start = new Date(`${sessionDate}T00:00:00Z`)
      start.setUTCDate(start.getUTCDate() - 370)
      const end = new Date(`${sessionDate}T00:00:00Z`)
      end.setUTCDate(end.getUTCDate() - 1)
      const result = await historySdk.kline.cn('sh000001', {
        period: 'daily', adjust: '',
        startDate: start.toISOString().slice(0, 10).replaceAll('-', ''),
        endDate: end.toISOString().slice(0, 10).replaceAll('-', ''),
      })
      // 仅持久化已完成的窗口，排除部分上游忽略 endDate 返回的当日日线。
      const complete = result.filter(bar => bar.date < sessionDate)
        .sort((a, b) => a.date.localeCompare(b.date)).slice(-INDEX_LEVEL_RULES.lookback)
      createIndexLevelBasis(complete, sessionDate, prevClose)
      return complete
    },
  })
  // 持久化原始日线，算法参数更新后可直接重算，无需重新取数。
  return createIndexLevelBasis(history, sessionDate, prevClose)
}
