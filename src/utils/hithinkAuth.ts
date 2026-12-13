import { HttpError } from './http.ts'

export const API_KEY_STORAGE_KEY = 'hithinkFinanceApiKey'

// 使用扩展本地存储，浏览器重启后仍保留配置。
export async function setHithinkApiKey(apiKey: string): Promise<void> {
  const value = apiKey.trim()
  if (!value) throw new HttpError('API Key 不能为空', { kind: 'configuration' })
  await chrome.storage.local.set({ [API_KEY_STORAGE_KEY]: value })
  await chrome.storage.session.remove(API_KEY_STORAGE_KEY)
}

export async function clearHithinkApiKey(): Promise<void> {
  await chrome.storage.local.remove(API_KEY_STORAGE_KEY)
  await chrome.storage.session.remove(API_KEY_STORAGE_KEY)
}

export async function getHithinkApiKey(): Promise<string> {
  const values = await chrome.storage.local.get(API_KEY_STORAGE_KEY)
  const value: unknown = values[API_KEY_STORAGE_KEY]
  if (typeof value === 'string') return value

  // 兼容旧版会话存储，首次读取时迁移到本地。
  const sessionValues = await chrome.storage.session.get(API_KEY_STORAGE_KEY)
  const sessionValue: unknown = sessionValues[API_KEY_STORAGE_KEY]
  if (typeof sessionValue !== 'string' || !sessionValue.trim()) return ''
  await setHithinkApiKey(sessionValue)
  return sessionValue.trim()
}
