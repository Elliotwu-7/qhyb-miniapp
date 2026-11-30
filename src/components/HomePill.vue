<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../lib/i18n'
import { goHome, soloStack } from '../lib/nav'
import YbIcon from './YbIcon.vue'

/**
 * 「返回首页」胶囊：只在页面栈里只有这一页时出现（分享卡或扫码直达）。
 */
const solo = computed(() => soloStack())
</script>

<template>
  <view v-if="solo" class="top-bar">
    <view class="back-home" hover-class="is-press" :hover-stay-time="80" @click="goHome">
      <YbIcon name="chevron-left" :size="28" />
      <text class="back-text">{{ t('home.backHome') }}</text>
    </view>
  </view>
</template>
