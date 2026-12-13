import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import { getHithinkApiKey } from '../utils/hithinkAuth.ts'
import { createHttpClient, HttpError } from '../utils/http.ts'
import type { AuctionBenchmark, AuctionSnapshot, AuctionStage } from './auction.types.ts'

export interface HithinkResult<T> {
  timestamp: number | null
  item: T[]
}

export interface TickerItem {
  thscode: string
  ticker: string
  name: string
  exchange: string | null
  asset_type: string
  currency: string
  list_date: string | null
  end_date: string | null
  last_trade_date: string | null
  last_delivery_date: string | null
}

export interface PriceSnapshot {
  thscode: string
  ticker: string
  last_price: number | null
  price_change: number | null
  /** 百分比数值：1.74 表示 +1.74%。 */
  price_change_ratio_pct: number | null
  open_price: number | null
  high_price: number | null
  low_price: number | null
  prev_price: number | null
  volume: number | null
  turnover: number | null
}

export interface PriceBar {
  date_ms: number
  open_price: number | null
  high_price: number | null
  low_price: number | null
  close_price: number | null
  volume: number | null
  turnover: number | null
}

export interface HistoricalParams {
  thscode: string
  /** 毫秒 Unix 时间戳，日期窗口按 Asia/Shanghai 解释。 */
  start: number
  end: number
  adjust?: 'none' | 'forward' | 'backward'
}

export interface HithinkRequestOptions {
  signal?: AbortSignal
  timeout?: number
  retries?: 0 | 1 | 2 | 3
}

function parseResponse(response: AxiosResponse<unknown>): unknown {
  const body = response.data
  if (response.status !== 200 || !body || typeof body !== 'object'
    || !('code' in body) || typeof body.code !== 'number'
    || !('message' in body) || typeof body.message !== 'string'
    || !('request_id' in body) || typeof body.request_id !== 'string'
    || !('data' in body)) {
    throw new HttpError('同花顺接口响应格式异常', { kind: 'invalid-response', status: response.status })
  }
  if (body.code !== 0) {
    throw new HttpError(body.message || '同花顺接口请求失败', {
      kind: 'business', status: response.status, code: body.code, requestId: body.request_id,
      retryable: body.code === 4001 || body.code >= 5000 && body.code < 6000,
    })
  }
  return body.data
}

// Key 在每次调用时获取，更新凭据无需重建客户端。
export function createHithinkApi(
  getApiKey: () => string | Promise<string> = getHithinkApiKey,
  transport: Pick<AxiosRequestConfig, 'adapter'> = {},
) {
  const http = createHttpClient({ baseURL: 'https://fuyao.aicubes.cn', ...transport }, {
    parseResponse, retries: 2,
  })

  async function get<T>(url: string, params: Record<string, unknown>, options: HithinkRequestOptions): Promise<T> {
    if (options.signal?.aborted) throw new HttpError('请求已取消', { kind: 'cancelled' })
    let apiKey: string
    try {
      apiKey = (await getApiKey()).trim()
    } catch {
      throw new HttpError('读取同花顺 API Key 失败', { kind: 'configuration' })
    }
    if (!apiKey) throw new HttpError('请先配置同花顺 API Key', { kind: 'configuration' })
    return http.get<T>(url, { ...options, params, headers: { 'X-api-key': apiKey } })
  }

  return {
    getTradingDays(options: HithinkRequestOptions = {}) {
      return get<HithinkResult<{ date: string; date_ms: number }>>('/api/a-share/calendar/trading-days', {}, options)
    },
    getAuctionBenchmark(date: string, options: HithinkRequestOptions = {}) {
      return get<AuctionBenchmark>('/api/a-share/auction/short-term-benchmark', { date }, options)
    },
    getAuctionSnapshot(thscodes: string[], stage: AuctionStage = 'final', options: HithinkRequestOptions = {}) {
      if (!thscodes.length || thscodes.length > 100 || thscodes.some(code => !/^\d{6}\.(SH|SZ|BJ)$/.test(code))) {
        return Promise.reject(new HttpError('竞价查询需要 1～100 个完整 A 股 thscode', { kind: 'configuration' }))
      }
      return get<AuctionSnapshot>('/api/a-share/auction/snapshot', { thscodes: thscodes.join(','), stage }, options)
    },
    searchStocks(q: string, options: HithinkRequestOptions = {}) {
      return get<HithinkResult<TickerItem>>('/api/meta/tickers/search', {
        q, asset_type: 'a-share', limit: 20,
      }, options)
    },
    getSnapshot(thscodes: string[], options: HithinkRequestOptions = {}) {
      // 空列表不能退化为全市场分页请求。
      if (!thscodes.length || thscodes.some(code => !code.trim() || code.includes(','))) {
        return Promise.reject(new HttpError('请传入非空的完整 thscode 列表', { kind: 'configuration' }))
      }
      return get<HithinkResult<PriceSnapshot> & { total: number }>('/api/a-share/prices/snapshot', {
        thscodes: thscodes.join(','),
      }, options)
    },
    getHistorical(params: HistoricalParams, options: HithinkRequestOptions = {}) {
      return get<HithinkResult<PriceBar>>('/api/a-share/prices/historical', {
        ...params, interval: '1d', adjust: params.adjust ?? 'forward',
      }, options)
    },
  }
}

export const hithinkApi = createHithinkApi()
