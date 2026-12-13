<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { hithinkApi } from '@/api/hithink'
import type { AuctionSymbol } from '@/api/auction.types'
import { AUCTION_LIMIT } from '@/utils/auction'
import { HttpError } from '@/utils/http'

const props = defineProps<{ symbols: AuctionSymbol[]; save: (symbols: AuctionSymbol[]) => Promise<void> }>()
const visible = defineModel<boolean>({ required: true })
const selected = ref<string[]>([])
const options = shallowRef<AuctionSymbol[]>([])
const searching = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const searchError = ref('')
const selectedSymbols = computed(() => options.value.filter(item => selected.value.includes(item.thscode)))
let controller: AbortController | null = null
let searchVersion = 0

function open() {
  selected.value = props.symbols.map(item => item.thscode)
  options.value = [...props.symbols]
  errorMessage.value = ''
  searchError.value = ''
}

const search = useDebounceFn(async (query: string, version: number) => {
  if (!query.trim() || version !== searchVersion) return
  controller = new AbortController()
  searching.value = true
  try {
    const result = await hithinkApi.searchStocks(query.trim(), { signal: controller.signal, retries: 0 })
    if (version !== searchVersion) return
    const merged = new Map(selectedSymbols.value.map(item => [item.thscode, item]))
    for (const item of result.item) merged.set(item.thscode, { thscode: item.thscode, name: item.name })
    options.value = [...merged.values()]
  } catch (error) {
    if (version === searchVersion && !(error instanceof HttpError && error.kind === 'cancelled')) searchError.value = '搜索失败，请检查 API Key 后重试。'
  } finally { if (version === searchVersion) searching.value = false }
}, 350)

function searchStocks(query: string) {
  controller?.abort()
  const version = ++searchVersion
  searching.value = false
  searchError.value = ''
  void search(query, version)
}

async function save() {
  if (saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    await props.save(selectedSymbols.value)
    visible.value = false
  } catch { errorMessage.value = '自选池保存失败，请重试。' }
  finally { saving.value = false }
}

function close() {
  controller?.abort()
  searchVersion++
  options.value = []
  selected.value = []
}
onScopeDispose(close)
</script>

<template>
  <el-dialog v-model="visible" title="管理竞价自选池" width="min(600px, 94vw)" :close-on-click-modal="!saving" :close-on-press-escape="!saving" :show-close="!saving" @open="open" @closed="close">
    <p class="mb-4 text-sm leading-6 text-slate-500">按名称或代码搜索添加，最多 {{ AUCTION_LIMIT }} 只。自选池在当前浏览器持久保存。</p>
    <el-select v-model="selected" class="w-full" multiple filterable remote reserve-keyword :remote-method="searchStocks" :loading="searching" :multiple-limit="AUCTION_LIMIT" :disabled="saving" placeholder="输入股票名称或代码" aria-label="竞价自选股票">
      <el-option v-for="item in options" :key="item.thscode" :value="item.thscode" :label="`${item.name} ${item.thscode}`" />
    </el-select>
    <p class="mt-3 text-xs text-slate-400">已选择 {{ selected.length }} / {{ AUCTION_LIMIT }} 只，删除全部后保存可清空自选池。</p>
    <p v-if="searchError || errorMessage" class="mt-3 text-sm text-red-500" role="alert">{{ errorMessage || searchError }}</p>
    <template #footer><el-button :disabled="saving" @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存自选池</el-button></template>
  </el-dialog>
</template>
