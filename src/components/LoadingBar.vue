<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { t } from '../lib/i18n'

const props = defineProps<{
  /** 0~1 的真实进度。不传就是不定态：亮条来回扫，用在拿不到总量的分片请求上。 */
  percent?: number
  /** 嵌在正文块里（调价历史那种），窄一点、靠左。 */
  inline?: boolean
  label?: string
}>()

const visible=ref(false)
let timer=0
onMounted(()=>{timer=setTimeout(()=>{visible.value=true},300) as unknown as number})
onUnmounted(()=>clearTimeout(timer))
const progress = computed(() => typeof props.percent==='number' && Number.isFinite(props.percent) ? `${Math.round(Math.min(1,Math.max(0,props.percent))*100)}%` : '')
</script>

<template>
  <view v-if="visible" class="load-status" :class="{ 'is-inline':inline }" role="status" aria-live="polite" :aria-label="label || t('home.loading')">
    <view class="load-spinner" />
    <text>{{ label || t('home.loading') }}</text><text v-if="progress" class="load-percent">{{ progress }}</text>
  </view>
</template>
<style scoped>
.load-status{display:flex;align-items:center;justify-content:center;gap:14rpx;min-height:64rpx;margin:16rpx 0;color:var(--yb-text-3);font-size:24rpx;line-height:1.8}.load-status.is-inline{justify-content:flex-start;margin:8rpx 0;min-height:44rpx}.load-spinner{width:24rpx;height:24rpx;border:3rpx solid var(--yb-border);border-top-color:var(--yb-primary);border-radius:50%;flex:none;animation:load-turn 1s linear infinite}.load-percent{font-size:22rpx;font-variant-numeric:tabular-nums;opacity:.75}@keyframes load-turn{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.load-spinner{animation:none}}
</style>
