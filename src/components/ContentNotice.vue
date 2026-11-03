<script setup lang="ts">
import { useContentTranslation } from '../lib/content'
import { locale, localeClass, t } from '../lib/i18n'
const { original, pending, failed, retry } = useContentTranslation()
</script>

<template>
  <view v-if="locale !== 'zh'" class="content-notice" :class="localeClass">
    <view class="content-note">{{ t('content.note') }}</view>
    <view v-if="pending" class="content-status">{{ t('content.loading') }}</view>
    <view v-if="failed" class="content-status">{{ t('content.failed') }}</view>
    <view class="content-actions">
      <view class="content-action" @click="original = !original">{{ original ? t('content.translated') : t('content.original') }}</view>
      <view v-if="failed" class="content-action" @click="retry">{{ t('content.retry') }}</view>
    </view>
  </view>
</template>

<style scoped>
.content-notice { margin: 16rpx 0; padding: 18rpx 22rpx; border-radius: 16rpx; background: var(--yb-primary-soft); color: var(--yb-text-2); font-size: 23rpx; line-height: 1.75; }
.content-actions { display: flex; flex-wrap: wrap; gap: 16rpx; margin-top: 10rpx; }
.content-action { display: flex; align-items: center; color: var(--yb-primary); padding: 0 8rpx; min-height: 44px; font-weight: 600; }
.content-status { margin-top: 8rpx; color: var(--yb-text-3); }
.lang-bo { font-family: 'QhybTibetan', 'Noto Serif Tibetan', 'Microsoft Himalaya', sans-serif; font-size: 26rpx; line-height: 2; }
@media (min-width: 751px) {
  /* Translation context stays visible without pushing the first result below the fold. */
  .content-notice { display: flex; align-items: center; gap: 18px; margin: 10px 0; padding: 12px 18px; font-size: 15px; line-height: 1.5; }
  .content-note { flex: 1; min-width: 0; }
  .content-status { flex: 1; min-width: 0; margin-top: 0; }
  .content-actions { flex: none; margin-top: 0; gap: 8px; }
  .content-action { min-height: 44px; padding: 0 6px; white-space: nowrap; }
}
</style>
