<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import YbIcon from '../../components/YbIcon.vue'
import { failMessage } from '../../lib/fail'
import { ensureTibetanFont } from '../../lib/font'
import { locale, localeClass, setLocale, t, type AppLocale } from '../../lib/i18n'
import { enableShare } from '../../lib/share'
import {
  cancelAccount,
  claimAdReward,
  doCheckin,
  hospitalLevel,
  logoutAccount,
  profile,
  quota,
  refreshProfile,
  registered,
  sessionBusy,
  sessionError,
  setHospitalLevel,
} from '../../lib/session'
import { formatMemberSince, memberFromCheckin, nextHint, type MemberInfo } from '../../lib/member'
import { levelLabel } from '../../lib/price'
import { applyChrome, themeMode } from '../../lib/theme'
import { syncTabBar } from '../../lib/tabbar'
import type { HospitalLevel } from '../../lib/types'

const levels: HospitalLevel[] = ['L3', 'L2', 'L1']

const adBusy = ref(false)
const checkinBusy = ref(false)
const accountBusy = ref(false)
// 广告实例只建一次：每次点击都新建会在微信里堆出多个监听。
// 广告位 id 随用户资料异步到达，所以第一次点「看广告」时才建。
let rewardedAd: UniNamespace.RewardedVideoAdContext | null = null
let rewardedUnit = ''

const languages: Array<{ value: AppLocale; label: string }> = [
  { value: 'zh', label: '中文' },
  { value: 'bo', label: 'བོད་ཡིག' },
  { value: 'en', label: 'English' },
]

function localizedTier(tier: string) {
  if (tier === 'gold') return t('member.gold')
  if (tier === 'silver') return t('member.silver')
  return t('member.basic')
}

const member = computed<MemberInfo>(() => {
  const raw = profile.value?.member || memberFromCheckin(profile.value?.checkinTotal || 0, profile.value?.checkinStreak || 0)
  return {
    ...raw,
    label: localizedTier(raw.tier),
    next: raw.next ? { ...raw.next, label: localizedTier(raw.next.tier) } : null,
  }
})

const cardClass = computed(() => `is-${member.value.tier}`)
const sinceText = computed(() => formatMemberSince(member.value.since))
const progressPct = computed(() => Math.round(member.value.progress * 100))
const hint = computed(() => nextHint(member.value))
const unlimited = computed(() => quota.value?.limitsEnabled === false)
const remaining = computed(() => unlimited.value ? t('me.unlimited') : quota.value?.remaining ?? 0)
// 只有服务端确实配了广告位才出「看广告」按钮；奖励次数也取服务端配置，不写死默认值
const adUnit = computed(() => profile.value?.ads?.rewarded?.unitId || '')
const adBonus = computed(() => Number(quota.value?.adBonus) || 0)
const showAdButton = computed(() => !unlimited.value && Boolean(adUnit.value) && adBonus.value > 0)
const displayName = computed(() => profile.value?.nickname || member.value.label)

function goLogin() {
  uni.navigateTo({ url: '/pages/register/register' })
}

function goAbout() {
  uni.navigateTo({ url: '/pkg-docs/about/about' })
}

function onLanguage(next: AppLocale) {
  setLocale(next, 'pages/me/me')
  syncTabBar(1)
}

async function onCheckin() {
  if (checkinBusy.value || sessionBusy.value || profile.value?.checkedInToday) return
  checkinBusy.value = true
  // next 声明在 try 外面：块里的 const 降级成 ES5 会提升成 var，见 README
  let next: Awaited<ReturnType<typeof doCheckin>> | null = null
  try {
    next = await doCheckin()
    uni.showToast({ title: next.already ? t('me.checked') : t('me.checkSuccess', { count: next.granted || 0 }), icon: 'success' })
  } catch (err) {
    uni.showToast({ title: failMessage(err, t('me.checkFail')), icon: 'none' })
  } finally {
    checkinBusy.value = false
  }
}

async function onLevel(next: HospitalLevel) {
  await setHospitalLevel(next)
}

async function onLogout() {
  if (accountBusy.value || sessionBusy.value) return
  accountBusy.value = true
  try {
    await logoutAccount()
    uni.showToast({ title: t('me.loggedOut'), icon: 'none' })
  } finally {
    accountBusy.value = false
  }
}

async function onCancel() {
  if (accountBusy.value || sessionBusy.value) return
  accountBusy.value = true
  try {
  const { confirm } = await uni.showModal({
    title: t('me.cancelTitle'),
    content: t('me.cancelBody'),
    confirmText: t('me.cancelConfirm'),
    confirmColor: '#c45c26',
  })
  if (!confirm) return
  try {
    await cancelAccount()
    uni.showToast({ title: t('me.cancelled'), icon: 'none' })
  } catch (err) {
    uni.showToast({ title: failMessage(err, t('me.cancelFail')), icon: 'none' })
  }
  } finally {
    accountBusy.value = false
  }
}

function showRewarded(): Promise<void> {
  const unitId = adUnit.value
  if (!unitId) return Promise.reject(new Error(t('me.adMissing')))
  if (!rewardedAd || rewardedUnit !== unitId) {
    rewardedAd = uni.createRewardedVideoAd({ adUnitId: unitId })
    rewardedUnit = unitId
  }
  const ad = rewardedAd
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  let settled = false
  const finish = (ok: boolean, message: string) => {
    if (settled) return
    settled = true
    ad.offClose(onClose)
    ad.offError(onError)
    if (ok) resolve()
    else reject(new Error(message))
  }
  const onClose = (res: { isEnded?: boolean }) => {
    finish(Boolean(res?.isEnded), t('me.adMustFinish'))
  }
  const onError = (err: { errMsg?: string }) => {
    finish(false, err?.errMsg || t('me.adLoadFail'))
  }
  ad.onClose(onClose)
  ad.onError(onError)
  // 先直接展示缓存好的广告；没缓存时再拉取一次重试。
  ad.show().catch(() => {
    ad.load()
      .then(() => ad.show())
      .catch((err: { errMsg?: string }) => {
        finish(false, err?.errMsg || t('me.adPlayFail'))
      })
  })
  return promise
}

async function onWatchAd() {
  if (adBusy.value || sessionBusy.value) return
  if (!adUnit.value) return
  adBusy.value = true
  // next 声明在 try 外面：块里的 const 降级成 ES5 会提升成 var，见 README
  let next: Awaited<ReturnType<typeof claimAdReward>> | null = null
  try {
    await showRewarded()
    next = await claimAdReward()
    uni.showToast({ title: t('me.adAdded', { count: next.granted || next.quota?.adBonus || 0 }), icon: 'success' })
  } catch (err) {
    uni.showToast({ title: failMessage(err, t('me.adFail')), icon: 'none' })
  } finally {
    adBusy.value = false
  }
}

// 只在 onLoad 里开一次：onShow 每次切回这个 tab 都会再触发一遍，
// 重复调 showShareMenu 没有意义。
onLoad(() => {
  enableShare()
  ensureTibetanFont()
})

onShow(() => {
  applyChrome()
  syncTabBar(1)
  // Refresh when returning to this tab: check-ins roll over at midnight and
  // administrators can change quota settings while the app remains open.
  if (registered.value && !sessionBusy.value) {
    void refreshProfile().catch((err) => {
      sessionError.value = failMessage(err, t('error.request', { target: 'profile' }))
    })
  }
})

// 「我的」是 tabBar 页，没有可分享的具体内容，转发出去的就是小程序本身。
onShareAppMessage(() => ({
  title: t('home.share'),
  path: '/pages/index/index',
}))

onShareTimeline(() => ({
  title: t('home.share'),
}))
</script>

<template>
  <view class="yb-page me-page wide-data-page" :class="[{ 'theme-dark': themeMode === 'dark' }, localeClass]">
    <LocalApiBadge />
    <view class="me-grid">
      <view class="me-col-left">
        <view v-if="!registered" class="member-card yb-in is-guest">
          <view class="member-head">
            <view class="member-meta">
              <view class="member-name">{{ t('me.guest') }}</view>
              <view class="member-sub">{{ t('me.guestSub') }}</view>
            </view>
          </view>
          <view
            class="yb-btn"
            role="button"
            hover-class="is-press"
            :hover-stay-time="80"
            @click="goLogin"
          >{{ t('me.freeLogin') }}</view>
        </view>

        <view v-if="registered" class="member-card yb-in" :class="cardClass">
          <view class="member-head">
            <view class="member-meta">
              <view class="member-name">{{ displayName }}</view>
              <view class="member-sub">{{ member.label }}<text v-if="sinceText"> · {{ sinceText }}</text></view>
            </view>
          </view>
          <view class="member-stats">
            <view class="stat">
              <view class="n">{{ remaining }}</view>
              <view class="k">{{ t('me.remaining') }}</view>
            </view>
            <view class="stat">
              <view class="n">{{ profile?.checkinStreak || 0 }}</view>
              <view class="k">{{ t('me.streak') }}</view>
            </view>
            <view class="stat">
              <view class="n">{{ profile?.checkinTotal || 0 }}</view>
              <view class="k">{{ t('me.days') }}</view>
            </view>
          </view>
          <view class="member-bar">
            <view class="fill" :style="{ width: progressPct + '%' }" />
          </view>
          <view class="member-hint">{{ hint }}<text v-if="quota && !unlimited"> · {{ t('me.todayQuota', { used: quota.dailyUsed, limit: quota.dailyLimit }) }}<text v-if="showAdButton"> · {{ t('me.adExtra', { count: quota.extra }) }}</text></text></view>
        </view>

        <view v-if="sessionError" class="warn">{{ sessionError }}</view>

        <view v-if="registered" class="surface yb-in yb-in-2 me-actions">
          <view
            class="yb-btn"
            role="button"
            :aria-disabled="sessionBusy || checkinBusy || Boolean(profile?.checkedInToday)"
            :aria-busy="checkinBusy"
            :class="{ 'is-off': sessionBusy || checkinBusy || Boolean(profile?.checkedInToday) }"
            hover-class="is-press"
            :hover-stay-time="80"
            @click="onCheckin"
          >{{ checkinBusy ? t('common.loading') : profile?.checkedInToday ? t('me.checked') : t('me.checkNow') }}</view>
          <view
            v-if="showAdButton"
            class="yb-btn is-ghost"
            :class="{ 'is-off': adBusy || sessionBusy }"
            hover-class="is-press"
            :hover-stay-time="80"
            @click="onWatchAd"
          >{{ t('me.watchAd', { count: adBonus }) }}</view>
        </view>

        <view class="surface me-menu-card account-row yb-in yb-in-4">
          <view class="menu-row" hover-class="is-press" :hover-stay-time="80" @click="goAbout">
            <view class="menu-ico"><YbIcon name="info" :size="28" /></view>
            <text class="menu-text">{{ t('me.about') }}</text>
            <view class="menu-arrow"><YbIcon name="chevron-right" :size="26" /></view>
          </view>
          <view v-if="registered" class="menu-row" hover-class="is-press" :hover-stay-time="80" @click="onLogout">
            <view class="menu-ico"><YbIcon name="user" :size="28" /></view>
            <text class="menu-text">{{ t('me.logout') }}</text>
            <view class="menu-arrow"><YbIcon name="chevron-right" :size="26" /></view>
          </view>
          <view v-if="registered" class="menu-row is-danger" hover-class="is-press" :hover-stay-time="80" @click="onCancel">
            <view class="menu-ico is-danger"><YbIcon name="shield" :size="28" /></view>
            <text class="menu-text">{{ t('me.cancel') }}</text>
            <view class="menu-arrow"><YbIcon name="chevron-right" :size="26" /></view>
          </view>
        </view>
      </view>

      <view class="me-col-right">
        <view class="surface yb-in yb-in-3 me-settings">
          <view class="section-label">
            <YbIcon name="building" :size="28" />
            <text>{{ t('me.priceLevel') }}</text>
          </view>
          <view class="muted setting-note">{{ t('me.priceLevelNote') }}</view>
          <view class="level-switch">
            <view
              v-for="lv in levels"
              :key="lv"
              class="opt"
              role="button"
              :aria-pressed="hospitalLevel === lv"
              :class="{ 'is-on': hospitalLevel === lv }"
              hover-class="is-press"
              :hover-stay-time="80"
              @click="onLevel(lv)"
            >{{ levelLabel(lv) }}</view>
          </view>
          <view class="row">{{ t('me.currentLevel', { level: levelLabel(hospitalLevel) }) }}</view>
        </view>

        <view class="surface language-card yb-in yb-in-3 me-settings">
          <view class="section-label">
            <YbIcon name="sparkles" :size="28" />
            <text>{{ t('language.title') }}</text>
          </view>
          <view class="muted setting-note">{{ t('language.note') }}</view>
          <view class="language-switch">
            <view
              v-for="lang in languages"
              :key="lang.value"
              class="language-opt"
              role="button"
              :aria-pressed="locale === lang.value"
              :class="{ 'is-on': locale === lang.value, 'is-tibetan': lang.value === 'bo' }"
              hover-class="is-press"
              :hover-stay-time="80"
              @click="onLanguage(lang.value)"
            >{{ lang.label }}</view>
          </view>
        </view>
      </view>
    </view>

    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.row {
  margin: 12rpx 0 0;
  color: var(--yb-text-2);
  font-size: 24rpx;
}
.setting-note {
  font-size: 24rpx;
  line-height: 1.5;
}
.warn {
  color: var(--yb-soon-fg);
  margin: 0 0 20rpx;
  padding: 16rpx 22rpx;
  border-radius: 20rpx;
  background: var(--yb-soon-bg);
  font-size: 24rpx;
}
.member-card .yb-btn {
  margin-top: 26rpx;
}
.yb-btn + .yb-btn {
  margin-top: 14rpx;
}
.level-switch {
  margin: 18rpx 0 8rpx;
}
.language-switch {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 12rpx;
  margin-top: 18rpx;
}
.language-opt {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 76rpx;
  padding: 10rpx 10rpx;
  border: 1.5rpx solid var(--yb-border);
  border-radius: 20rpx;
  background: var(--yb-surface-subtle);
  color: var(--yb-text-2);
  font-size: 25rpx;
  font-weight: 500;
  line-height: 1.35;
  text-align: center;
  transition: border-color 0.16s ease, background 0.16s ease, color 0.16s ease;
}
.language-opt.is-on {
  border-color: var(--yb-chip-on-border);
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-weight: 700;
}
.lang-bo .language-opt { min-height: 82rpx; line-height: 1.6; }
.language-opt.is-tibetan { font-family: 'QhybTibetan', 'Noto Serif Tibetan', 'Microsoft Himalaya', sans-serif; line-height: 1.6; }

.me-menu-card {
  padding: 6rpx 24rpx;
}
.menu-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-height: 92rpx;
  border-bottom: 1rpx solid var(--yb-border);
  color: var(--yb-text);
  font-size: 27rpx;
  font-weight: 500;
}
.menu-row:last-child {
  border-bottom: 0;
}
.menu-ico {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52rpx;
  height: 52rpx;
  border-radius: 14rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  flex: none;
}
.menu-ico.is-danger {
  background: var(--yb-rose-soft);
  color: var(--yb-rose);
}
.menu-text {
  flex: 1;
  min-width: 0;
}
.menu-row.is-danger .menu-text {
  color: var(--yb-danger);
}
.menu-arrow {
  flex: none;
  color: var(--yb-text-4);
  display: inline-flex;
  align-items: center;
}

@media (min-width: 751px) {
  .me-grid {
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .me-col-left,
  .me-col-right {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .me-grid .member-card,
  .me-grid .surface {
    margin: 0;
    width: 100%;
    box-sizing: border-box;
    border-radius: 22px;
  }
  .row,
  .setting-note {
    font-size: 13px;
  }
  .language-opt {
    min-height: 44px;
    border-radius: 12px;
    font-size: 14px;
  }
  .me-menu-card {
    padding: 4px 18px;
  }
  .menu-row {
    min-height: 54px;
    gap: 12px;
    font-size: 15px;
  }
  .menu-ico {
    width: 34px;
    height: 34px;
    border-radius: 10px;
  }
}

@media (min-width: 1024px) {
  .me-grid {
    max-width: 1080px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
    gap: 24px;
  }
}

@media (hover: hover) and (pointer: fine) {
  .language-opt:not(.is-on):hover {
    border-color: var(--yb-chip-on-border);
    color: var(--yb-primary);
  }
  .menu-row:hover {
    color: var(--yb-primary);
  }
  .menu-row.is-danger:hover {
    opacity: 0.85;
  }
}
</style>
