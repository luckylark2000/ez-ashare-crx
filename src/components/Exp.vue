<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { StockSDK } from "stock-sdk"

const sh = ref({
    date:'2026-01-01',
    changePercent:0,
})
const sdk = ref<null|StockSDK>(null)

async function getShExp() {
  const [q] = await sdk.value!.quotes.cn(['sh000001']);
    sh.value.changePercent=q.changePercent
}

onMounted(() => {
  sh.value.date = new Date().toISOString().split('T')[0];
  sdk.value = new StockSDK();

  useIntervalFn(() => {
    getShExp()
  }, 1000);
})
</script>

<template>
  <div>
    <div>日期：{{ sh.date }}</div>
    <div >涨跌幅：{{ sh.changePercent }}</div>
  </div>
</template>

<style scoped>

</style>
