import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AxiosError } from 'axios'
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { createHithinkApi } from '../api/hithink.ts'
import { createHttpClient, HttpError } from './http.ts'

function response(config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse {
  return { config, data, status, statusText: String(status), headers: {} }
}

function envelope(data: unknown, code = 0) {
  return { code, message: code ? '上游错误' : 'success', request_id: 'request-123', data }
}

test('通用客户端返回 data，保留泛型、参数和请求体', async () => {
  const adapter: AxiosAdapter = async config => {
    assert.equal(config.timeout, 15_000)
    assert.equal(config.params?.q, '平安')
    return response(config, { count: 2, body: config.data })
  }
  const http = createHttpClient({ adapter })
  const result = await http.post<{ count: number; body: string }>('/orders', { quantity: 2 }, { params: { q: '平安' } })
  assert.equal(result.count, 2)
  assert.deepEqual(JSON.parse(result.body), { quantity: 2 })
})

test('读取请求有限重试网络故障；错误不携带认证头和 Axios 配置', async () => {
  let calls = 0
  const adapter: AxiosAdapter = async config => {
    calls++
    throw new AxiosError('secret-in-original-message', 'ERR_NETWORK', config)
  }
  const http = createHttpClient({ adapter }, { retries: 3, retryDelayMs: 0 })
  await assert.rejects(http.get('/prices', { headers: { 'X-api-key': 'test-secret' } }), error => {
    assert.ok(error instanceof HttpError)
    assert.equal(error.kind, 'network')
    assert.equal('config' in error, false)
    assert.equal('cause' in error, false)
    assert.doesNotMatch(JSON.stringify(error), /test-secret|secret-in-original-message/)
    return true
  })
  assert.equal(calls, 4)
})

test('POST 即使开启重试也只发送一次', async () => {
  let calls = 0
  const http = createHttpClient({ adapter: async config => {
    calls++
    throw new AxiosError('network error', 'ERR_NETWORK', config)
  } }, { retries: 3, retryDelayMs: 0 })
  await assert.rejects(http.post('/orders', { quantity: 2 }), { kind: 'network' })
  assert.equal(calls, 1)
})

test('HTTP 429/503 可重试，401 和无效配置立即失败', async () => {
  for (const status of [429, 503, 401]) {
    let calls = 0
    const http = createHttpClient({ adapter: async config => {
      calls++
      const result = response(config, null, status)
      result.headers['retry-after'] = '0'
      throw new AxiosError('HTTP error', 'ERR_BAD_RESPONSE', config, undefined, result)
    } }, { retries: 1, retryDelayMs: 0 })
    await assert.rejects(http.get('/prices'), { kind: 'http', status })
    assert.equal(calls, status === 401 ? 1 : 2)
  }
  let calls = 0
  const http = createHttpClient({ adapter: async config => {
    calls++
    throw new AxiosError('bad option', 'ERR_BAD_OPTION_VALUE', config)
  } }, { retries: 3, retryDelayMs: 0 })
  await assert.rejects(http.get('/prices'), { kind: 'configuration' })
  assert.equal(calls, 1)
})

test('超时错误可重试，后续成功后返回数据', async () => {
  let calls = 0
  const http = createHttpClient({ adapter: async config => {
    if (++calls === 1) throw new AxiosError('timeout', 'ETIMEDOUT', config)
    return response(config, [1])
  } }, { retries: 1, retryDelayMs: 0 })
  assert.deepEqual(await http.get('/prices'), [1])
  assert.equal(calls, 2)
})

test('已取消的请求不发送，退避期间取消会立即停止后续重试', async () => {
  let calls = 0
  const controller = new AbortController()
  const http = createHttpClient({ adapter: async config => {
    calls++
    queueMicrotask(() => controller.abort())
    throw new AxiosError('network error', 'ERR_NETWORK', config)
  } }, { retries: 3, retryDelayMs: 1000 })
  await assert.rejects(http.get('/prices', { signal: controller.signal }), { kind: 'cancelled' })
  assert.equal(calls, 1)
  await assert.rejects(http.get('/prices', { signal: controller.signal }), { kind: 'cancelled' })
  assert.equal(calls, 1)

  const duringBackoff = new AbortController()
  const backoffHttp = createHttpClient({ adapter: async config => {
    calls++
    setTimeout(() => duringBackoff.abort(), 10)
    throw new AxiosError('network error', 'ERR_NETWORK', config)
  } }, { retries: 3, retryDelayMs: 30_000 })
  await assert.rejects(backoffHttp.get('/prices', { signal: duringBackoff.signal }), { kind: 'cancelled' })
  assert.equal(calls, 2)
})

test('同花顺每次读取最新 Key，按契约编码参数并保留 null', async () => {
  let key = 'first-key'
  const api = createHithinkApi(() => key, { adapter: async config => {
    assert.equal(config.baseURL, 'https://fuyao.aicubes.cn')
    assert.equal(config.headers.get('X-api-key'), key)
    assert.equal(config.params.thscodes, '600519.SH,000001.SZ')
    return response(config, envelope({ timestamp: null, total: 2, item: [{ last_price: null }] }))
  } })
  const result = await api.getSnapshot(['600519.SH', '000001.SZ'])
  assert.equal(result.timestamp, null)
  assert.equal(result.item[0]?.last_price, null)
  key = 'second-key'
  await api.getSnapshot(['600519.SH', '000001.SZ'])
})

test('搜索限定 A 股，历史日线显式前复权且支持覆盖', async () => {
  const requests: InternalAxiosRequestConfig[] = []
  const api = createHithinkApi(() => 'test-key', { adapter: async config => {
    requests.push(config)
    return response(config, envelope({ timestamp: 1, item: [] }))
  } })
  await api.searchStocks('平安')
  assert.deepEqual(requests[0]?.params, { q: '平安', asset_type: 'a-share', limit: 20 })
  const params = { thscode: '600519.SH', start: 1, end: 2 }
  await api.getHistorical(params)
  assert.deepEqual(requests[1]?.params, { ...params, interval: '1d', adjust: 'forward' })
  await api.getHistorical({ ...params, adjust: 'none' })
  assert.equal(requests[2]?.params.adjust, 'none')
})

test('缺少凭据或快照代码列表为空时不发请求', async () => {
  let calls = 0
  const api = createHithinkApi(() => '', { adapter: async config => {
    calls++
    return response(config, envelope(null))
  } })
  await assert.rejects(api.searchStocks('平安'), { kind: 'configuration' })
  await assert.rejects(api.getSnapshot([]), { kind: 'configuration' })
  await assert.rejects(api.getSnapshot(['']), { kind: 'configuration' })
  assert.equal(calls, 0)
})

test('HTTP 200 的业务失败仍抛错，保留业务码和 request_id，参数/认证/无数据错误不重试', async () => {
  for (const code of [1002, 2001, 2003, 3002]) {
    let calls = 0
    const api = createHithinkApi(() => 'test-key', { adapter: async config => {
      calls++
      return response(config, envelope(null, code))
    } })
    await assert.rejects(api.searchStocks('平安'), {
      kind: 'business', status: 200, code, requestId: 'request-123',
    })
    assert.equal(calls, 1)
  }
})

test('业务限流和上游异常会重试，允许按请求关闭重试', async () => {
  for (const code of [4001, 5002]) {
    let calls = 0
    const api = createHithinkApi(() => 'test-key', { adapter: async config => {
      return response(config, envelope(null, ++calls === 1 ? code : 0))
    } })
    assert.equal(await api.searchStocks('平安'), null)
    assert.equal(calls, 2)
    calls = 0
    await assert.rejects(api.searchStocks('平安', { retries: 0 }), { code })
    assert.equal(calls, 1)
  }
})

test('非 JSON 或缺少信封字段的响应不会被误判为业务成功', async () => {
  for (const body of ['<html>gateway</html>', { data: [] }, { code: 0, message: 'success', request_id: 'id' }]) {
    const api = createHithinkApi(() => 'test-key', { adapter: async config => response(config, body) })
    await assert.rejects(api.searchStocks('平安'), { kind: 'invalid-response' })
  }
})
