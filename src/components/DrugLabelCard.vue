<script setup lang="ts">
import type { DrugLabelHit } from '../lib/api'
import { useContentTranslation } from '../lib/content'
import { t } from '../lib/i18n'
defineProps<{product:DrugLabelHit}>()
const { ct, ctSoft }=useContentTranslation()
</script>
<template>
  <view class="result-card label-result" hover-class="is-press">
    <view class="label-result-top"><text class="label-result-name">{{ ctSoft(product.name) }}</text><text class="label-result-kind">{{ t('nav.label') }}</text></view>
    <view v-if="product.brand" class="label-result-meta">{{ product.brand }}</view>
    <view class="label-result-meta">{{ product.company || t('source.unknown') }}</view>
    <view class="label-result-meta">{{ product.approval || t('source.unknown') }} · {{ product.strength || t('source.unknown') }}</view>
    <view class="result-cta">{{ t('library.read') }} ›</view>
  </view>
</template>
<style scoped>
.label-result{padding:24rpx}.label-result-top{display:flex;align-items:flex-start;gap:16rpx;flex-wrap:wrap}.label-result-name{font-size:32rpx;font-weight:650;line-height:1.6;flex:1;min-width:180rpx;overflow-wrap:anywhere}.label-result-kind{font-size:22rpx;color:var(--yb-primary);background:var(--yb-primary-soft);padding:4rpx 12rpx;border-radius:8rpx;line-height:1.8}.label-result-meta{font-size:25rpx;color:var(--yb-text-2);line-height:1.8;margin-top:10rpx;overflow-wrap:anywhere}.label-result .result-cta{padding:18rpx 0 0;margin-top:12rpx;border-top:1rpx solid var(--yb-border);border-radius:0;background:transparent;color:var(--yb-primary);font-size:26rpx;min-height:60rpx;display:flex;align-items:center}
</style>
