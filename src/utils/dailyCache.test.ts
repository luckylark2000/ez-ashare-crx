import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDailyCache, type CacheStorage } from './dailyCache.ts'

function storageFixture() {
  const entries = new Map<string, unknown>()
  let reads = 0
  let writes = 0
  const storage: CacheStorage = {
    async read(key) { reads++; return structuredClone(entries.get(key)) },
    async write(key, value) { writes++; entries.set(key, structuredClone(value)) },
  }
  return { storage, entries, get reads() { return reads }, get writes() { return writes } }
}

function requestOptions(load: () => Promise<number[]>) {
  return {
    key: 'history:sh000001:daily:unadjusted:v1',
    date: '2026-12-01',
    revision: '3674.49',
    load,
    isValid: (value: unknown): value is number[] => Array.isArray(value) && value.length > 0
      && value.every(item => typeof item === 'number' && Number.isFinite(item)),
  }
}

test('同交易日优先内存，重建实例后从持久化恢复，不重复请求', async () => {
  const fixture = storageFixture()
  let requests = 0
  const options = requestOptions(async () => { requests++; return [100, 101] })
  const firstPanel = createDailyCache(fixture.storage)
  assert.deepEqual(await firstPanel.get(options), [100, 101])
  assert.deepEqual(await firstPanel.get(options), [100, 101])
  assert.equal(fixture.reads, 1)
  const reopenedPanel = createDailyCache(fixture.storage)
  assert.deepEqual(await reopenedPanel.get(options), [100, 101])
  assert.equal(requests, 1)
  assert.equal(fixture.writes, 1)
})

test('行情交易日或昨收修订时更新缓存，每个标的只保存一份最新记录', async () => {
  const fixture = storageFixture()
  const cache = createDailyCache(fixture.storage)
  let requests = 0
  const options = requestOptions(async () => [++requests])
  await cache.get(options)
  await cache.get({ ...options, date: '2026-12-02' })
  await cache.get({ ...options, date: '2026-12-02', revision: '3650' })
  assert.equal(requests, 3)
  assert.equal(fixture.entries.size, 1)
  assert.deepEqual(await cache.get({ ...options, date: '2026-12-02', revision: '3650' }), [3])
})

test('标的、周期、复权和缓存版本通过 key 隔离', async () => {
  const fixture = storageFixture()
  const cache = createDailyCache(fixture.storage)
  let requests = 0
  const options = requestOptions(async () => [++requests])
  const keys = [options.key, 'history:sh600519:daily:qfq:v1', 'history:sh000001:weekly:unadjusted:v1', `${options.key}:v2`]
  await Promise.all(keys.map(key => cache.get({ ...options, key })))
  assert.equal(requests, keys.length)
  assert.equal(fixture.entries.size, keys.length)
})

test('同一上下文的并发读取合并为一个请求', async () => {
  const fixture = storageFixture()
  const cache = createDailyCache(fixture.storage)
  let requests = 0
  const options = requestOptions(async () => { requests++; return [100] })
  const values = await Promise.all(Array.from({ length: 10 }, () => cache.get(options)))
  assert.ok(values.every(value => value[0] === 100))
  assert.equal(requests, 1)
  assert.equal(fixture.writes, 1)
})

test('不同页面通过共用锁串行检查持久缓存，避免并发重复取数', async () => {
  const fixture = storageFixture()
  let tail: Promise<unknown> = Promise.resolve()
  const exclusive = <T>(_key: string, task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task, task)
    tail = result.catch(() => {})
    return result
  }
  const firstPanel = createDailyCache(fixture.storage, exclusive)
  const secondPanel = createDailyCache(fixture.storage, exclusive)
  let requests = 0
  const options = requestOptions(async () => { requests++; return [100] })
  await Promise.all([firstPanel.get(options), secondPanel.get(options)])
  assert.equal(requests, 1)
})

test('损坏、版本不兼容或业务校验失败的持久缓存自动重新取数', async () => {
  for (const badValue of [
    'broken json',
    { version: 0, date: '2026-12-01', revision: '3674.49', value: [1] },
    { version: 1, date: '2026-12-01', revision: '3674.49', value: [null] },
  ]) {
    const fixture = storageFixture()
    let requests = 0
    const options = requestOptions(async () => { requests++; return [100] })
    fixture.entries.set(options.key, badValue)
    const cache = createDailyCache(fixture.storage)
    assert.deepEqual(await cache.get(options), [100])
    assert.equal(requests, 1)
  }
})

test('网络失败和无效响应不写缓存，后续可以重试', async () => {
  const fixture = storageFixture()
  const cache = createDailyCache(fixture.storage)
  const options = requestOptions(async () => { throw new Error('network failed') })
  await assert.rejects(cache.get(options), /network failed/)
  await assert.rejects(cache.get({ ...options, load: async () => [] }), /未通过/)
  assert.equal(fixture.writes, 0)
  assert.deepEqual(await cache.get({ ...options, load: async () => [100] }), [100])
})

test('存储读写失败时降级到内存，同日仍不重复请求', async () => {
  const storage: CacheStorage = {
    async read() { throw new Error('storage blocked') },
    async write() { throw new Error('quota exceeded') },
  }
  const cache = createDailyCache(storage)
  let requests = 0
  const options = requestOptions(async () => { requests++; return [100] })
  await cache.get(options)
  await cache.get(options)
  assert.equal(requests, 1)
})

test('显式重试可绕过有效缓存；较旧交易日不覆盖新交易日的持久记录', async () => {
  const fixture = storageFixture()
  const cache = createDailyCache(fixture.storage)
  let requests = 0
  const options = requestOptions(async () => [++requests])
  await cache.get(options)
  assert.deepEqual(await cache.get({ ...options, force: true }), [2])
  await cache.get({ ...options, date: '2026-12-02' })
  await cache.get(options)
  const reopened = createDailyCache(fixture.storage)
  assert.deepEqual(await reopened.get({ ...options, date: '2026-12-02' }), [3])
  assert.equal(requests, 4)
})
