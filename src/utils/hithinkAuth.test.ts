import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { clearHithinkApiKey, getHithinkApiKey, setHithinkApiKey } from './hithinkAuth.ts'

const KEY = 'hithinkFinanceApiKey'

function mockStorage(t: TestContext) {
  const original = globalThis.chrome
  const local = new Map<string, unknown>()
  const session = new Map<string, unknown>()
  function area(values: Map<string, unknown>) {
    return {
      async get(key: string) { return { [key]: values.get(key) } },
      async set(entries: Record<string, unknown>) {
        Object.entries(entries).forEach(([key, value]) => values.set(key, value))
      },
      async remove(key: string) { values.delete(key) },
    }
  }
  globalThis.chrome = { storage: { local: area(local), session: area(session) } } as unknown as typeof chrome
  t.after(() => { globalThis.chrome = original })
  return { local, session }
}

test('Key 持久保存，清空会话后仍可读取；更新配置立即生效', async t => {
  const { local, session } = mockStorage(t)
  await setHithinkApiKey('  first-key  ')
  session.clear()
  assert.equal(local.get(KEY), 'first-key')
  assert.equal(await getHithinkApiKey(), 'first-key')
  await setHithinkApiKey('second-key')
  assert.equal(await getHithinkApiKey(), 'second-key')
})

test('旧会话 Key 自动迁移，本地新配置优先', async t => {
  const { local, session } = mockStorage(t)
  session.set(KEY, 'legacy-key')
  assert.equal(await getHithinkApiKey(), 'legacy-key')
  assert.equal(local.get(KEY), 'legacy-key')
  assert.equal(session.has(KEY), false)
  session.set(KEY, 'stale-key')
  assert.equal(await getHithinkApiKey(), 'legacy-key')
})

test('清除配置同时删除旧会话 Key，后续读取不会恢复旧凭据', async t => {
  const { local, session } = mockStorage(t)
  local.set(KEY, 'current-key')
  session.set(KEY, 'legacy-key')
  await clearHithinkApiKey()
  assert.equal(await getHithinkApiKey(), '')
  assert.equal(local.has(KEY), false)
  assert.equal(session.has(KEY), false)
  await assert.rejects(setHithinkApiKey('  '), { kind: 'configuration' })
  assert.equal(await getHithinkApiKey(), '')
})
