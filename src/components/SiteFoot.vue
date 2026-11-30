<script setup lang="ts">
import { ref } from 'vue'
import { copyFeedbackWeChat, FEEDBACK_WECHAT } from '../lib/contact'
import { t } from '../lib/i18n'
import PolicySheet from './PolicySheet.vue'
import YbIcon from './YbIcon.vue'

const policyOpen = ref(false)

function copyWeChat() {
  copyFeedbackWeChat(t('contact.copied'), t('common.feedback'))
}
</script>

<template>
  <view class="site-foot">
    <view class="site-source-link" hover-class="is-press" :hover-stay-time="70" @click="policyOpen = true">
      <YbIcon name="file-text" :size="22" />
      <text>数据来源：青海省医保局历年公开文件（点击查看文号）</text>
      <YbIcon name="chevron-right" :size="20" />
    </view>
    <view>{{ t('common.powered') }}</view>
    <view class="site-link" hover-class="is-press" :hover-stay-time="80" @click="copyWeChat">
      <YbIcon name="copy" :size="24" />
      <text>{{ t('common.feedback') }}</text>
      <text class="site-link-id">{{ FEEDBACK_WECHAT }}</text>
    </view>
    <PolicySheet :open="policyOpen" @close="policyOpen = false" />
  </view>
</template>

<style lang="scss" scoped>
.site-source-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  margin-bottom: 6rpx;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  color: var(--yb-primary);
  font-size: 22rpx;
  font-weight: 600;
}

@media (min-width: 751px) {
  .site-source-link {
    font-size: 12px;
    padding: 4px 12px;
    cursor: pointer;
  }
}
</style>
