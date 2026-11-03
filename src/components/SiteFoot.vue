<script setup lang="ts">
import { copyFeedbackWeChat, FEEDBACK_WECHAT } from '../lib/contact'
import { t } from '../lib/i18n'

// 所有页面共用的页脚：免责声明、署名，加一颗复制反馈微信号的胶囊。
// 以前只有首页和「我的」有页脚，而且两处文案不一致、胶囊样式各写各的。
function copyWeChat() {
  copyFeedbackWeChat(t('contact.copied'), t('common.feedback'))
}
</script>

<template>
  <view class="site-foot">
    <view>{{ t('common.disclaimerShort') }}</view>
    <view>{{ t('common.powered') }}</view>
    <!-- 文案里自带微信号，复制失败（隐私协议未同意会报 errno 104）时也能照着输 -->
    <view class="site-link" hover-class="is-press" :hover-stay-time="80" @click="copyWeChat">
      <text>{{ t('common.feedback') }}</text>
      <text class="site-link-id">{{ FEEDBACK_WECHAT }}</text>
    </view>
  </view>
</template>
