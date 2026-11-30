<script setup lang="ts">
import { onLoad, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import HomePill from '../../components/HomePill.vue'
import YbIcon from '../../components/YbIcon.vue'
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
      <view class="section-label">
        <YbIcon name="info" :size="28" />
        <text>{{ t('about.function') }}</text>
      </view>
      <view class="p">{{ t('about.function1') }}</view>
      <view class="p">{{ t('about.function2') }}</view>
    </view>

    <view class="surface yb-in yb-in-2 about-privacy">
      <view class="section-label">
        <YbIcon name="shield" :size="28" />
        <text>{{ t('about.privacy') }}</text>
      </view>
      <view class="p">{{ t('about.privacy1') }}</view>
      <view class="p">{{ t('about.privacy2') }}</view>
      <view class="p">{{ t('about.privacy3') }}</view>
      <view class="p">{{ t('about.privacy4') }}</view>
      <view class="about-links">
        <button class="legal-link" hover-class="is-press" @click="openAgreement('service')">
          <text class="legal-link-text">{{ t('consent.service') }}</text>
          <YbIcon name="chevron-right" :size="26" />
        </button>
        <button class="legal-link" hover-class="is-press" @click="openAgreement('privacy')">
          <text class="legal-link-text">{{ t('consent.privacy') }} · {{ t('consent.manage') }}</text>
          <YbIcon name="chevron-right" :size="26" />
        </button>
        <view class="legal-link" hover-class="is-press" :hover-stay-time="80" @click="openPrivacyContract">
          <text class="legal-link-text">{{ t('about.openPrivacy') }}</text>
          <YbIcon name="chevron-right" :size="26" />
        </view>
      </view>
    </view>

    <view class="surface yb-in yb-in-3 about-contact">
      <view class="section-label">
        <YbIcon name="user" :size="28" />
        <text>{{ t('about.contact') }}</text>
      </view>
      <view class="p">{{ t('about.contactBody') }}</view>
    </view>
    <AdNativeCard placement="detail" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.about-links {
  margin-top: 22rpx;
  border-top: 1rpx solid var(--yb-border);
}
.legal-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  margin: 0;
  padding: 20rpx 0;
  min-height: 84rpx;
  border-bottom: 1rpx solid var(--yb-border);
  color: var(--yb-primary);
  background: transparent;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.5;
  white-space: normal;
}
.legal-link:last-child { border-bottom: 0; padding-bottom: 4rpx; }
.legal-link::after { border: 0; }
.legal-link-text { flex: 1; min-width: 0; }
.p {
  margin-top: 12rpx;
  color: var(--yb-text-2);
  font-size: 26rpx;
  line-height: 1.72;
}
</style>
