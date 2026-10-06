<script setup lang="ts">
import { LOCAL_API } from '../lib/origin'

/**
 * 本地联调角标。
 *
 * 放在 App.vue 里出不来：mp-weixin 编译时把 app 组件的 render 换成了空函数
 * （vendor.js 里 "app"===t.mpType&&(n.render=i)），App.vue 的模板根本不会被渲染。
 * 所以角标必须跟着某个真正会挂载的组件走。
 *
 * 正式构建里 LOCAL_API 恒为假，这个 view 连同文案都不会出现。
 */
const localApi = LOCAL_API
</script>

<template>
  <view v-if="localApi" class="local-api-badge">本地API</view>
</template>

<style lang="scss">
.local-api-badge {
  position: fixed;
  top: 8rpx;
  right: 8rpx;
  z-index: 9999;
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #c2410c;
  color: #fff;
  font-size: 18rpx;
  line-height: 1.6;
  pointer-events: none;
}
</style>
