export interface CacheStorage {
  read(key: string): Promise<unknown>
  write(key: string, value: unknown): Promise<void>
}

type Exclusive = <T>(key: string, task: () => Promise<T>) => Promise<T>

interface CacheEntry {
  version: 1
  date: string
  revision: string
  value: unknown
}

interface DailyCacheOptions<T> {
  key: string
  date: string
  /** 同日数据修订的校验标识，例如行情昨收。 */
  revision: string
  load(): Promise<T>
  isValid(value: unknown): value is T
  force?: boolean
}

function isEntry(value: unknown): value is CacheEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Partial<CacheEntry>
  return entry.version === 1 && typeof entry.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.date)
    && typeof entry.revision === 'string' && 'value' in entry
}

/** 缓存按业务交易日失效；每个 key 只保留一份最新数据，避免逐日增长。 */
export function createDailyCache(storage: CacheStorage, exclusive: Exclusive = (_key, task) => task()) {
  const memory = new Map<string, CacheEntry>()
  const pending = new Map<string, Promise<unknown>>()

  async function get<T>(options: DailyCacheOptions<T>): Promise<T> {
    const { key, date, revision, load, isValid, force = false } = options
    const matches = (entry: CacheEntry | undefined): entry is CacheEntry & { value: T } => {
      if (!entry || entry.date !== date || entry.revision !== revision) return false
      try { return isValid(entry.value) } catch { return false }
    }
    const cached = memory.get(key)
    if (!force && matches(cached)) return cached.value

    const requestKey = JSON.stringify([key, date, revision])
    const existing = pending.get(requestKey)
    if (existing) return existing as Promise<T>

    const request = exclusive(key, async () => {
      // 不同扩展页面共用 Web Lock，拿到锁后再读持久缓存，避免同时发起历史请求。
      let stored: CacheEntry | undefined
      try {
        const value = await storage.read(key)
        if (isEntry(value)) stored = value
      } catch { /* 存储不可用时仍可查询行情并使用内存缓存。 */ }
      if (!force && matches(stored)) {
        memory.set(key, stored)
        return stored.value
      }

      const value = await load()
      if (!isValid(value)) throw new Error('查询结果未通过缓存数据校验。')
      const entry: CacheEntry = { version: 1, date, revision, value }
      const latest = memory.get(key)
      if (!latest || latest.date <= date) memory.set(key, entry)
      // 较旧交易日的迟到请求不能覆盖已保存的新交易日。
      if (!stored || stored.date <= date) {
        try { await storage.write(key, entry) } catch { /* 写入失败不影响本次展示。 */ }
      }
      return value
    })
    pending.set(requestKey, request)
    try {
      return await request
    } finally {
      pending.delete(requestKey)
    }
  }

  return { get }
}

const browserStorage: CacheStorage = {
  async read(key) {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      return (await chrome.storage.local.get(key))[key]
    }
    const raw = globalThis.localStorage?.getItem(key)
    return raw ? JSON.parse(raw) : undefined
  },
  async write(key, value) {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [key]: value })
    } else {
      globalThis.localStorage?.setItem(key, JSON.stringify(value))
    }
  },
}

const browserExclusive: Exclusive = async (key, task) => {
  if (globalThis.navigator?.locks) return await navigator.locks.request(`daily-cache:${key}`, task)
  return await task()
}

export const dailyCache = createDailyCache(browserStorage, browserExclusive)
