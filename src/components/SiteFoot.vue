<script setup lang="ts">
import { copyFeedbackWeChat, FEEDBACK_WECHAT } from '../lib/contact'
import { t } from '../lib/i18n'
import YbIcon from './YbIcon.vue'

function copyWeChat() {
  copyFeedbackWeChat(t('contact.copied'), t('common.feedback'))
}
</script>

<template>
  <view class="site-foot">
    <view>{{ t('common.disclaimerShort') }}</view>
    <view>{{ t('common.powered') }}</view>
    <view class="site-link" hover-class="is-press" :hover-stay-time="80" @click="copyWeChat">
      <YbIcon name="copy" :size="24" />
      <text>{{ t('common.feedback') }}</text>
      <text class="site-link-id">{{ FEEDBACK_WECHAT }}</text>
    </view>
  </view>
</template>
