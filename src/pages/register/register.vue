<script setup lang="ts">
import { ref, watch } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import PrivacyPrompt from '../../components/PrivacyPrompt.vue'
import HomePill from '../../components/HomePill.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import { failMessage } from '../../lib/fail'
import { localeClass, t } from '../../lib/i18n'
import {
  loggedIn,
  loginWithWeChat,
  profile,
  registerAccount,
  registered,
  sessionBusy,
  sessionError,
} from '../../lib/session'
import { backOrHome } from '../../lib/nav'
import { openPrivacyContract, setPrivacyPromptActive } from '../../lib/privacy'
import { applyChrome, themeMode } from '../../lib/theme'
import { acceptAgreements, openAgreement } from '../../lib/consent'

const submitting = ref(false)
const submitError = ref('')
const agreementChecked = ref(false)
let pageActive = false
let leaving = false

function onAgreementChange(e: { detail?: { value?: string[] } }) {
  agreementChecked.value = e.detail?.value?.includes('agree') === true
  submitError.value = ''
}

function autoNickname(): string {
  const oid = (profile.value?.openid || '').replace(/[^a-zA-Z0-9]/g, '')
  const tail = oid ? oid.slice(-4).toUpperCase() : ''
  return tail ? `青保用户${tail}` : '青保用户'
}

async function onDirectLogin() {
  if (submitting.value || sessionBusy.value) return
  if (!agreementChecked.value) {
    submitError.value = t('consent.required')
    return
  }
  // 声明留在 try 外面，避免微信 ES5 降级提升 var 遮蔽模块绑定
  let nick = ''
  submitting.value = true
  submitError.value = ''
  try {
    if (!acceptAgreements(agreementChecked.value)) throw Error(t('consent.saveFailed'))
    if (!loggedIn.value) await loginWithWeChat()
    if (!registered.value) {
      nick = autoNickname()
      await registerAccount({ nickname: nick, avatar: '' })
    }
    if (pageActive) {
      uni.showToast({ title: t('login.success'), icon: 'success' })
      leaveIfRegistered()
    }
  } catch (err) {
    submitError.value = failMessage(err, t('login.fail'))
    if (pageActive) uni.showToast({ title: submitError.value, icon: 'none' })
  } finally {
    submitting.value = false
  }
}

function leaveIfRegistered() {
  if (!registered.value) return
  if (pageActive && leaving) return
  if (pageActive) leaving = true
  backOrHome()
}

onShow(() => {
  pageActive = true
  leaving = false
  setPrivacyPromptActive(true)
  applyChrome()
  leaveIfRegistered()
})
watch(registered, (value) => {
  if (value && pageActive && !submitting.value) leaveIfRegistered()
})
onHide(() => { pageActive = false; setPrivacyPromptActive(false) })
onUnload(() => { pageActive = false; setPrivacyPromptActive(false) })
</script>

<template>
  <view class="yb-page login-page wide-data-page" :class="[{ 'theme-dark': themeMode === 'dark' }, localeClass]">
    <HomePill />
    <LocalApiBadge />
    <view class="login-content login-main">
      <view class="login-hero">
        <image class="login-brand-logo" src="/static/logo.png" mode="aspectFit" />
        <view class="login-title">{{ t('login.title') }}</view>
        <view class="login-sub">{{ t('login.sub') }}</view>
      </view>
      <view v-if="sessionError" class="warn" role="alert">{{ sessionError }}</view>
      <view class="login-form">
        <button
          class="yb-btn"
          :disabled="sessionBusy || submitting"
          :aria-busy="sessionBusy || submitting"
          hover-class="is-press"
          :hover-stay-time="80"
          @click="onDirectLogin"
        >{{ submitting || sessionBusy ? t('common.loading') : t('login.button') }}</button>
        <view class="agreement-row" :class="{ 'needs-choice': submitError && !agreementChecked }">
          <checkbox-group class="agreement-choice" @change="onAgreementChange">
            <label class="agreement-label" :aria-label="t('consent.choice')">
              <checkbox value="agree" color="#2563eb" :checked="agreementChecked" :disabled="submitting" :aria-label="t('consent.choice')" />
            </label>
          </checkbox-group>
          <view class="agreement-text">
            <text class="agreement-prefix">{{ t('consent.choicePrefix') }}</text>
            <button class="agreement-link" @click.stop="openAgreement('service')">{{ t('consent.service') }}</button>
            <button class="agreement-link" @click.stop="openAgreement('privacy')">{{ t('consent.privacy') }}</button>
          </view>
        </view>
        <view v-if="submitError" class="warn submit-error" role="alert">{{ submitError }}</view>
        <view class="login-options">
          <button class="agreement-decline" :disabled="submitting" @click="backOrHome">{{ t('consent.decline') }}</button>
          <button class="privacy-link" @click="openPrivacyContract">{{ t('login.privacyGuide') }}</button>
        </view>
      </view>
    </view>
    <PrivacyPrompt />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.login-content { width: 100%; max-width: 440px; margin: 0 auto; padding-top: 6vh; }
.login-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 8rpx 4rpx 36rpx;
}
.login-brand-logo {
  width: 124rpx;
  height: 124rpx;
  padding: 10rpx;
  box-sizing: border-box;
  border-radius: 34rpx;
  background: var(--yb-glass-strong);
  border: 1.5rpx solid var(--yb-border);
  box-shadow: 0 12rpx 32rpx rgba(37, 99, 235, 0.12);
  margin-bottom: 22rpx;
}
.login-title { color: var(--yb-text); font-size: 42rpx; line-height: 1.32; font-weight: 750; letter-spacing: -0.02em; }
.login-sub { margin-top: 12rpx; color: var(--yb-text-3); font-size: 25rpx; line-height: 1.6; }
.login-form {
  display: flex;
  flex-direction: column;
  padding: 34rpx 28rpx 26rpx;
  border-radius: 32rpx;
  background: var(--yb-glass);
  backdrop-filter: saturate(185%) blur(24px);
  -webkit-backdrop-filter: saturate(185%) blur(24px);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}
.login-form > .yb-btn { width: 100%; min-height: 92rpx; margin: 0; padding: 18rpx 24rpx; border-radius: 999rpx; font-size: 29rpx; font-weight: 700; line-height: 1.4; }
.login-form > .yb-btn::after { border: 0; }
.agreement-row { display: flex; align-items: flex-start; gap: 6rpx; margin-top: 22rpx; border-radius: 14rpx; }
.agreement-choice { flex: 0 0 40px; }
.agreement-label { display: flex; align-items: center; justify-content: center; width: 40px; min-height: 40px; }
.agreement-label checkbox { transform: scale(.72); transform-origin: center; }
.agreement-text { flex: 1; min-width: 0; display: flex; align-items: center; flex-wrap: wrap; column-gap: 4rpx; font-size: 23rpx; line-height: 1.5; color: var(--yb-text-3); }
.agreement-prefix { display: inline-flex; align-items: center; min-height: 40px; }
.agreement-link { display: inline-flex; align-items: center; min-height: 40px; padding: 0; margin: 0; font-size: 23rpx; font-weight: 600; line-height: 1.5; color: var(--yb-primary); background: transparent; white-space: normal; text-align: left; }
.agreement-link::after, .login-options button::after { border: 0; }
.warn { color: var(--yb-soon-fg); font-size: 24rpx; line-height: 1.55; margin: 0 0 18rpx; padding: 14rpx 20rpx; border-radius: 18rpx; background: var(--yb-soon-bg); }
.submit-error { margin: 12rpx 0 0; }
.needs-choice { outline: 1px solid var(--yb-soon-fg); outline-offset: 2px; }
.login-options { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 16rpx; margin-top: 16rpx; padding-top: 14rpx; border-top: 1rpx solid var(--yb-border); }
.login-options button { display: inline-flex; align-items: center; min-height: 40px; max-width: 100%; margin: 0; padding: 0; font-size: 23rpx; line-height: 1.5; color: var(--yb-text-3); background: transparent; white-space: normal; text-align: left; }
.login-page :deep(.site-foot) { max-width: 440px; margin-left: auto; margin-right: auto; }
button:focus-visible, .agreement-label:focus-within { outline: 2px solid var(--yb-primary); outline-offset: 3px; }

@media (min-width: 1024px) {
  .login-content { max-width: 900px; padding-top: 44px; }
  .login-main .login-hero { align-items: flex-start; text-align: left; padding: 18px 8px 0; }
  .login-main .login-form { padding: 28px 32px; border-radius: 28px; }
  .login-page :deep(.site-foot) { max-width: 900px; }
}
</style>
