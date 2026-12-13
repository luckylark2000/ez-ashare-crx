import axios from 'axios'
import type { AxiosRequestConfig, AxiosResponse } from 'axios'

type ErrorKind = 'network' | 'timeout' | 'cancelled' | 'http' | 'business' | 'invalid-response' | 'configuration'
type RetryCount = 0 | 1 | 2 | 3

interface HttpErrorDetails {
  kind: ErrorKind
  status?: number
  code?: number
  requestId?: string
  retryable?: boolean
  retryAfterMs?: number
}

// 不保留原始 AxiosError，避免打印错误时连带输出认证头。
export class HttpError extends Error {
  readonly kind: ErrorKind
  readonly status?: number
  readonly code?: number
  readonly requestId?: string
  readonly retryable: boolean
  readonly retryAfterMs?: number

  constructor(message: string, details: HttpErrorDetails) {
    super(message)
    this.name = 'HttpError'
    this.kind = details.kind
    this.status = details.status
    this.code = details.code
    this.requestId = details.requestId
    this.retryable = details.retryable ?? false
    this.retryAfterMs = details.retryAfterMs
  }
}

export type RequestOptions<D = unknown> = AxiosRequestConfig<D> & { retries?: RetryCount }

interface HttpClientOptions {
  retries?: RetryCount
  retryDelayMs?: number
  parseResponse?: (response: AxiosResponse<unknown>) => unknown
}

function cancelledError() {
  return new HttpError('请求已取消', { kind: 'cancelled' })
}

function normalizeError(error: unknown): HttpError {
  if (error instanceof HttpError) return error
  if (axios.isCancel(error)) return cancelledError()
  if (!axios.isAxiosError(error)) {
    return new HttpError('请求处理失败', { kind: 'configuration' })
  }
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return new HttpError('请求超时，请稍后重试', { kind: 'timeout', retryable: true })
  }
  if (error.response) {
    const status = error.response.status
    const retryAfter = error.response.headers['retry-after']
    const seconds = Number(retryAfter)
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(retryAfter)) - Date.now()
    return new HttpError(`请求失败（HTTP ${status}）`, {
      kind: 'http', status,
      retryable: status === 429 || status >= 500 && status <= 599,
      retryAfterMs: Number.isFinite(delay) ? Math.max(0, delay) : undefined,
    })
  }
  if (error.code === 'ERR_NETWORK' || error.request) {
    return new HttpError('网络连接失败，请稍后重试', { kind: 'network', retryable: true })
  }
  return new HttpError('请求配置无效', { kind: 'configuration' })
}

function waitForRetry(ms: number, signal?: AxiosRequestConfig['signal']): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelledError())
    const onAbort = () => {
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', onAbort)
      reject(cancelledError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener?.('abort', onAbort)
  })
}

export function createHttpClient(defaults: AxiosRequestConfig = {}, options: HttpClientOptions = {}) {
  const instance = axios.create({ timeout: 15_000, ...defaults })

  async function request<T, D = unknown>(config: RequestOptions<D>): Promise<T> {
    const { retries = options.retries ?? 0, ...axiosConfig } = config
    const method = (config.method ?? defaults.method ?? 'GET').toUpperCase()
    // 只自动重试读取请求，避免重复提交写操作。
    const retryLimit = method === 'GET' || method === 'HEAD' ? Math.min(retries, 3) : 0
    const signal = config.signal ?? defaults.signal

    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw cancelledError()
      try {
        const response = await instance.request<unknown>({ ...axiosConfig, signal })
        return (options.parseResponse ? options.parseResponse(response) : response.data) as T
      } catch (cause) {
        const error = signal?.aborted ? cancelledError() : normalizeError(cause)
        if (!error.retryable || attempt >= retryLimit) throw error
        const delay = error.retryAfterMs ?? (options.retryDelayMs ?? 500) * 2 ** attempt
        await waitForRetry(Math.min(delay, 30_000), signal)
      }
    }
  }

  return {
    request,
    get: <T>(url: string, config: RequestOptions = {}) => request<T>({ ...config, url, method: 'GET' }),
    post: <T, D = unknown>(url: string, data?: D, config: RequestOptions<D> = {}) =>
      request<T, D>({ ...config, url, method: 'POST', data }),
  }
}
