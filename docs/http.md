# HTTP 请求与同花顺 API

优秀的请求封装应统一处理传输细节，保持业务调用简单：返回类型明确，错误可判断，请求可取消，重试有边界。Loading 和 Element Plus 提示由页面决定，避免轮询或批量请求反复弹窗。

本项目分为两层：

- `src/utils/http.ts`：独立 Axios 实例、15 秒超时、泛型返回值、取消、统一错误、有限重试。
- `src/api/hithink.ts`：同花顺认证、响应信封校验、业务错误处理和具体 API。

## 配置凭据

在 https://fuyao.aicubes.cn/admin/ 获取 API Key，点击监视器 header 右侧的「设置」，在「用户设置」弹窗中填写并保存。留空并保存可清除配置，也可以通过代码调用：

```ts
import { setHithinkApiKey, clearHithinkApiKey } from '@/utils/hithinkAuth'

await setHithinkApiKey(apiKeyFromInput)
// 清除凭据时调用
await clearHithinkApiKey()
```

默认客户端每次请求从 `chrome.storage.local` 获取最新 Key，保存后立即生效，浏览器重启、扩展重载后仍然保留。配置仅保存在当前浏览器，不跨设备同步；旧版会话存储中的 Key 会在首次读取时自动迁移。

Key 不应写入源码、`VITE_*` 环境变量或日志；Vite 会把前端环境变量打进安装包。如已有其他凭据来源，可创建独立客户端：

```ts
import { createHithinkApi } from '@/api/hithink'

const api = createHithinkApi(async () => credentialProvider.getApiKey())
```

## 同花顺调用

```ts
import { hithinkApi } from '@/api/hithink'
import { HttpError } from '@/utils/http'

const controller = new AbortController()

try {
  const matches = await hithinkApi.searchStocks('贵州茅台', { signal: controller.signal })
  // 搜索可能返回多个结果，由用户选择；不要根据纯代码猜交易所后缀。
  const selected = matches.item.find(item => item.name === '贵州茅台')
  if (selected) {
    const snapshot = await hithinkApi.getSnapshot([selected.thscode], { signal: controller.signal })
    const history = await hithinkApi.getHistorical({
      thscode: selected.thscode,
      start: Date.parse('2026-12-01T00:00:00+08:00'),
      end: Date.parse('2026-12-10T23:59:59+08:00'),
      adjust: 'forward',
    }, { signal: controller.signal })
    // 在页面使用 snapshot.item、snapshot.timestamp 和 history.item。
  }
} catch (error) {
  if (error instanceof HttpError && error.kind !== 'cancelled') {
    // 页面按需展示 error.message，并用 error.code / error.requestId 排查业务错误。
  }
}

// 组件卸载或切换查询条件时调用；Vue 中可注册 onScopeDispose(() => controller.abort())。
controller.abort()
```

快照与历史接口返回响应信封中的 `data`，保留 `timestamp`、`item`、分页总数和 `null`。行情涨跌幅字段为百分比数值，`1.74` 即 `+1.74%`；成交量单位为股，成交额为元。历史 K 线仅支持单标的日线，时间窗口不超过 10 年，默认显式传入前复权 `forward`。

请求应从 popup、sidepanel、monitor 或 background 等扩展上下文发起，清单已添加服务域名权限。Content script 的请求受所在网页跨域规则约束，应通过 background 消息转发；本次没有添加转发通道。

## 错误与重试

`HttpError` 提供 `kind`、HTTP `status`、业务 `code`、`requestId`。错误对象不保留 Axios 配置或原始异常，防止认证头随异常日志输出。

通用客户端默认不重试；同花顺默认最多重试 2 次，按 500ms、1000ms 指数退避。仅 GET/HEAD 的网络故障、超时、HTTP 429/5xx，以及同花顺 `4001`/`5xxx` 会重试。HTTP `Retry-After` 支持秒数或日期，单次等待最多 30 秒。可传 `{ retries: 0 }` 关闭重试，或设为 1～3；取消请求会同时停止退避等待。

参数、认证和 `3002` 数据未就绪错误立即抛出，由业务决定下一步。HTTP 200 仍必须满足 `code === 0`；响应信封缺失或格式异常也会抛错。TypeScript 类型帮助调用方开发，不代替逐字段运行时校验。

## 其他 HTTP 服务

```ts
import { createHttpClient } from '@/utils/http'

const http = createHttpClient({ baseURL: 'https://your-service.example' })
const result = await http.get<{ total: number }>('/summary', {
  params: { date: '2026-12-11' },
  signal: controller.signal,
})
```

需要 PUT、PATCH、DELETE 等方法时可用 `http.request<T>({ url, method, data })`。各服务创建独立实例，避免认证头串用；新增域名还需配置扩展 `host_permissions`。

运行 `pnpm test` 验证请求和业务契约，运行 `pnpm build` 检查类型并构建扩展。测试使用 Axios adapter 模拟服务响应，不调用真实金融 API。
