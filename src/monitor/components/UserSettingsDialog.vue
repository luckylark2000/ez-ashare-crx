<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import { clearHithinkApiKey, getHithinkApiKey, setHithinkApiKey } from '@/utils/hithinkAuth'

const visible = defineModel<boolean>({ required: true })
const apiKey = ref('')
const loading = ref(false)
const saving = ref(false)
const loadFailed = ref(false)
const errorMessage = ref('')
const busy = computed(() => loading.value || saving.value)

async function loadSettings() {
  loading.value = true
  loadFailed.value = false
  errorMessage.value = ''
  apiKey.value = ''
  try {
    apiKey.value = await getHithinkApiKey()
  } catch {
    loadFailed.value = true
    errorMessage.value = '读取设置失败，请重试。'
  } finally {
    loading.value = false
  }
}

async function saveSettings() {
  if (busy.value || loadFailed.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    if (apiKey.value.trim()) {
      await setHithinkApiKey(apiKey.value)
    } else {
      await clearHithinkApiKey()
    }
    visible.value = false
    ElMessage.success('设置已保存')
  } catch {
    errorMessage.value = '保存设置失败，请重试。'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="用户设置"
    width="min(520px, 92vw)"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
    :show-close="!busy"
    destroy-on-close
    @open="loadSettings"
    @closed="apiKey = ''"
  >
    <p class="mb-5 text-sm leading-6 text-slate-500">设置保存在当前浏览器，重启后仍然有效。</p>
    <el-form label-position="top" :disabled="busy || loadFailed" @submit.prevent="saveSettings">
      <el-form-item label="同花顺 API Key" for="hithink-api-key">
        <el-input
          id="hithink-api-key"
          v-model="apiKey"
          type="password"
          show-password
          clearable
          autocomplete="off"
          :placeholder="loading ? '正在读取设置…' : '请输入同花顺 API Key'"
        />
      </el-form-item>
      <p class="text-xs leading-5 text-slate-400">保存后自动用于同花顺数据请求，留空并保存可清除配置。</p>
      <a class="mt-2 inline-block text-xs text-blue-600 hover:text-blue-500" href="https://fuyao.aicubes.cn/admin/" target="_blank" rel="noopener noreferrer">前往同花顺获取 API Key</a>
    </el-form>
    <p v-if="errorMessage" class="mt-3 text-sm text-red-500" role="alert">
      {{ errorMessage }}
      <el-button v-if="loadFailed" link type="primary" @click="loadSettings">重新读取</el-button>
    </p>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="loading || loadFailed" @click="saveSettings">保存</el-button>
    </template>
  </el-dialog>
</template>
