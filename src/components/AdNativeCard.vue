<script setup lang="ts">
import { computed, ref } from 'vue'
import { DETAIL_NATIVE_AD_UNIT, SEARCH_NATIVE_AD_UNIT } from '../lib/ads'
import { remoteConfig } from '../lib/remoteConfig'

const props = withDefaults(
  defineProps<{
    /** search: 查询/列表页广告；detail: 详情/阅读页广告 */
    placement: 'search' | 'detail'
    /** 紧凑间距模式（列表流穿插时使用） */
    compact?: boolean
  }>(),
  { compact: false },
)

const unitId = computed(() =>
  props.placement === 'search'
    ? (remoteConfig.value.ads?.searchCustom || SEARCH_NATIVE_AD_UNIT)
    : (remoteConfig.value.ads?.detailCustom || DETAIL_NATIVE_AD_UNIT),
)

// 默认开启渲染；若广告加载失败或被用户主动关闭则立即无痕折叠，不留白框破坏体验
const visible = ref(true)
const loaded = ref(false)

function adLoad() {
  loaded.value = true
}

function adError() {
  visible.value = false
}

function adClose() {
  visible.value = false
}
</script>

<template>
  <!-- #ifdef MP-WEIXIN -->
  <view v-if="visible" class="yb-ad-slot" :class="{ 'is-compact': compact, 'is-loaded': loaded }">
    <view v-if="loaded" class="yb-ad-tag">赞助推广</view>
    <ad-custom
      :unit-id="unitId"
      @load="adLoad"
      @error="adError"
      @close="adClose"
    />
  </view>
  <!-- #endif -->
</template>

<style lang="scss" scoped>
.yb-ad-slot {
  position: relative;
  overflow: hidden;
  margin: 18rpx 0 6rpx;
  border-radius: 26rpx;
  background: transparent;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}

.yb-ad-slot.is-compact {
  margin: 10rpx 0 18rpx;
}

.yb-ad-slot.is-loaded {
  padding: 10rpx 12rpx 12rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}

.yb-ad-tag {
  display: inline-block;
  margin: 0 0 8rpx 6rpx;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-4);
  font-size: 19rpx;
  font-weight: 500;
  line-height: 1.4;
}

@media (min-width: 751px) {
  .yb-ad-slot {
    max-width: 1120px;
    margin: 16px auto 6px;
    border-radius: 18px;
  }
  .yb-ad-slot.is-loaded {
    padding: 8px 10px 10px;
  }
  .yb-ad-tag {
    font-size: 11px;
  }
}
</style>
