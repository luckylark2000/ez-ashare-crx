<script setup lang="ts">
import { useIntervalFn } from '@vueuse/core';
import { StockSDK } from 'stock-sdk';


const sdk = ref<StockSDK|null>(null)

const res = ref()

const fetchShare=async()=>{

    const timeline = await sdk.value!.kline.cnMinute('600519', { period: '1' });
    // TODO过滤出来今天的
    res.value = timeline.filter(item=>item.time)
}

onMounted(async()=>{
    sdk.value = new StockSDK()

    useIntervalFn(fetchShare,1000)

    await fetchShare()
})

</script>

<template>
    <div>个股监控{{ res }}</div>
</template>

<style scoped>

</style>
