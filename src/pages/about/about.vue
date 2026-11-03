<script setup lang="ts">
import { onLoad, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import HomePill from '../../components/HomePill.vue'
import { openPrivacyContract } from '../../lib/privacy'
import { enableShare } from '../../lib/share'
import { localeClass, t } from '../../lib/i18n'
import { applyChrome, themeMode } from '../../lib/theme'
import { openAgreement } from '../../lib/consent'

onLoad(() => {
  enableShare()
})

onShow(() => {
  applyChrome()
})

// 声明页本身没什么可带走的，转发就是把小程序递出去。
onShareAppMessage(() => ({
  title: t('home.share'),
  path: '/pages/index/index',
}))

onShareTimeline(() => ({
  title: t('home.share'),
}))
</script>

<template>
  <view class="yb-page about-page wide-data-page" :class="[{ 'theme-dark': themeMode === 'dark' }, localeClass]">
    <HomePill />
    <LocalApiBadge />
    <view class="surface yb-in about-overview">
      <view class="section-label">{{ t('about.function') }}</view>
      <view class="p">{{ t('about.function1') }}</view>
      <view class="p">{{ t('about.function2') }}</view>
    </view>

    <view class="surface yb-in yb-in-2 about-privacy">
      <view class="section-label">{{ t('about.privacy') }}</view>
      <view class="p">{{ t('about.privacy1') }}</view>
      <view class="p">{{ t('about.privacy2') }}</view>
      <view class="p">{{ t('about.privacy3') }}</view>
      <view class="p">{{ t('about.privacy4') }}</view>
      <button class="legal-link" @click="openAgreement('service')">{{ t('consent.service') }}</button>
      <button class="legal-link" @click="openAgreement('privacy')">{{ t('consent.privacy') }} · {{ t('consent.manage') }}</button>
      <view class="link" hover-class="is-press" :hover-stay-time="80" @click="openPrivacyContract">{{ t('about.openPrivacy') }}</view>
    </view>

    <view class="surface yb-in yb-in-3 about-contact">
      <view class="section-label">{{ t('about.contact') }}</view>
      <view class="p">{{ t('about.contactBody') }}</view>
    </view>
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.legal-link { display:block; width:100%; text-align:left; margin:16rpx 0 0; padding:12rpx 0; min-height:44px; color:var(--yb-primary); background:transparent; font-size:26rpx; line-height:1.8; white-space:normal; }
.legal-link::after { border:0; }
.p {
  margin-top: 12rpx;
  color: var(--yb-text-2);
  font-size: 26rpx;
  line-height: 1.7;
}
.link {
  display: flex;
  align-items: center;
  min-height: 44px;
  margin-top: 20rpx;
  color: var(--yb-primary);
  font-size: 26rpx;
}
</style>
