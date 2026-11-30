<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
  registerAccount,
  registered,
  sessionBusy,
  sessionError,
} from '../../lib/session'
import { backOrHome } from '../../lib/nav'
import { openPrivacyContract, setPrivacyPromptActive } from '../../lib/privacy'
import { applyChrome, themeMode } from '../../lib/theme'
import { acceptAgreements, openAgreement } from '../../lib/consent'

const DEFAULT_AVATAR = '/static/logo.png'
const nickname = ref('')
const avatar = ref('')
const submitting = ref(false)
const submitError = ref('')
const agreementChecked = ref(false)
let pageActive = false
let leaving = false

const preview = computed(() => avatar.value || DEFAULT_AVATAR)

function onChooseAvatar(e: { detail?: { avatarUrl?: string } }) {
  if (submitting.value || !agreementChecked.value) return
  const url = e.detail?.avatarUrl || ''
  if (url) avatar.value = url
}

function onNickname(e: { detail?: { value?: string } }) {
  if (!submitting.value) nickname.value = e.detail?.value || ''
}

async function fileToDataUrl(path: string): Promise<string> {
  if (!path) return ''
  if (/^https:\/\//.test(path) && !path.includes('://tmp')) {
    // H5 and some WeChat versions return a temporary HTTPS avatar URL. The
    // server accepts the image bytes, so download it before registration
    // instead of sending a URL that the API correctly rejects.
    const { promise, resolve, reject } = Promise.withResolvers<string>()
    uni.downloadFile({
      url: path,
      success: (res) => {
        if ((res.statusCode && res.statusCode >= 400) || !res.tempFilePath) { reject(new Error(t('login.avatarReadFail'))); return }
        void fileToDataUrl(res.tempFilePath).then(resolve, reject)
      },
      fail: () => reject(new Error(t('login.avatarReadFail'))),
    })
    return promise
  }
  const { promise, resolve, reject } = Promise.withResolvers<string>()
  uni.getFileSystemManager().readFile({
    filePath: path,
    encoding: 'base64',
    success: (res) => resolve(`data:image/jpeg;base64,${res.data}`),
    fail: () => reject(new Error(t('login.avatarReadFail'))),
  })
  return promise
}

function onAgreementChange(e: { detail?: { value?: string[] } }) {
  agreementChecked.value = e.detail?.value?.includes('agree') === true
  submitError.value = ''
}

async function onRegister() {
  if (submitting.value || sessionBusy.value) return
  if (!agreementChecked.value) {
    submitError.value = t('consent.required')
    return
  }
  if (!nickname.value.trim()) {
    uni.showToast({ title: t('login.needNickname'), icon: 'none' })
    return
  }
  // encoded 声明在 try 外面：留在块里的话，压缩后可能和模块级引用撞名，
  // 微信开发者工具降级 ES5 提升成 var，会把 catch 里的 failMessage 顶成 undefined。
  let encoded = ''
  submitting.value = true
  submitError.value = ''
  try {
    if (!acceptAgreements(agreementChecked.value)) throw Error(t('consent.saveFailed'))
    if (!loggedIn.value) await loginWithWeChat()
    encoded = avatar.value ? await fileToDataUrl(avatar.value) : ''
    await registerAccount({
      nickname: nickname.value.trim(),
      avatar: encoded,
    })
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

/**
 * 已经登录过的人再点进来（比如从「我的」连点两次）就别停在登录表单上，
 * 直接退回去。有上一页就退回上一页；从分享/扫码直接进这一页时栈里只有这一页，
 * 那就回首页 —— 单页栈上不能靠 navigateBack 的 fail 兜底（实测它不 fail，只是
 * 什么都不做），也不能留着不管，留着就是让用户困在登录表单上。
 */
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
        <view class="login-title">{{ t('login.title') }}</view>
        <view class="login-sub">{{ t('login.sub') }}</view>
      </view>
      <view v-if="sessionError" class="warn" role="alert">{{ sessionError }}</view>
      <view class="login-form">
        <view class="profile-row">
          <button class="avatar-pick" :open-type="agreementChecked ? 'chooseAvatar' : undefined" :disabled="submitting || !agreementChecked" :aria-label="t('login.avatarOptional')" @chooseavatar="onChooseAvatar">
            <image class="avatar-preview" :src="preview" mode="aspectFill" />
          </button>
          <view class="nickname-field">
            <label class="nick-label" for="register-nickname">{{ t('login.nickname') }}</label>
            <input
              id="register-nickname"
              class="nick-input"
              :type="agreementChecked ? 'nickname' : 'text'"
              :maxlength="40"
              :aria-label="t('login.nickname')"
              :disabled="submitting"
              :placeholder="t('login.nicknamePlaceholder')"
              :value="nickname"
              confirm-type="done"
              @blur="onNickname"
              @input="onNickname"
              @confirm="onRegister"
            />
          </view>
        </view>
        <button
          class="yb-btn"
          :disabled="sessionBusy || submitting"
          :aria-busy="sessionBusy || submitting"
          hover-class="is-press"
          :hover-stay-time="80"
          @click="onRegister"
        >{{ submitting || sessionBusy ? t('common.loading') : t('login.button') }}</button>
        <view class="agreement-row" :class="{ 'needs-choice': submitError && !agreementChecked }">
          <checkbox-group class="agreement-choice" @change="onAgreementChange">
            <label class="agreement-label" :aria-label="t('consent.choice')">
              <checkbox value="agree" color="#2660ff" :checked="agreementChecked" :disabled="submitting" :aria-label="t('consent.choice')" />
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
.login-content { width: 100%; max-width: 440px; margin: 0 auto; padding-top: 24rpx; }
.login-hero { padding: 8rpx 4rpx 28rpx; }
.login-title { color: var(--yb-text); font-size: 40rpx; line-height: 1.35; font-weight: 750; letter-spacing: -0.02em; }
.login-sub { margin-top: 10rpx; color: var(--yb-text-3); font-size: 25rpx; line-height: 1.6; }
.login-form {
  display: flex;
  flex-direction: column;
  padding: 32rpx 28rpx;
  border-radius: 32rpx;
  background: var(--yb-glass);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}
.profile-row { display: flex; align-items: center; gap: 22rpx; margin-bottom: 30rpx; }
.avatar-pick { flex: 0 0 100rpx; width: 100rpx; height: 100rpx; min-width: 48px; min-height: 48px; padding: 0; margin: 0; border-radius: 28rpx; overflow: hidden; background: var(--yb-surface); line-height: 0; box-shadow: 0 4rpx 14rpx rgba(15, 23, 42, 0.08); }
.avatar-pick::after { border: 1rpx solid var(--yb-border); border-radius: 28rpx; }
.avatar-preview { width: 100%; height: 100%; }
.nickname-field { flex: 1; min-width: 0; }
.nick-label { display: block; color: var(--yb-text-3); font-size: 23rpx; font-weight: 600; line-height: 1.4; margin-bottom: 6rpx; }
.nick-input { box-sizing: border-box; height: 78rpx; min-height: 42px; padding: 0 20rpx; border-radius: 18rpx; border: 1rpx solid var(--yb-border); background: var(--yb-surface-subtle); color: var(--yb-text); font-size: 28rpx; }
.login-form > .yb-btn { width: 100%; min-height: 88rpx; margin: 0; padding: 18rpx 24rpx; border-radius: 999rpx; font-size: 28rpx; font-weight: 700; line-height: 1.4; }
.login-form > .yb-btn::after { border: 0; }
.agreement-row { display: flex; align-items: flex-start; gap: 6rpx; margin-top: 18rpx; border-radius: 14rpx; }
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
.login-options { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 16rpx; margin-top: 16rpx; padding-top: 12rpx; border-top: 1rpx solid var(--yb-border); }
.login-options button { display: inline-flex; align-items: center; min-height: 40px; max-width: 100%; margin: 0; padding: 0; font-size: 23rpx; line-height: 1.5; color: var(--yb-text-3); background: transparent; white-space: normal; text-align: left; }
.login-page :deep(.site-foot) { max-width: 440px; margin-left: auto; margin-right: auto; }
button:focus-visible, .agreement-label:focus-within, .nick-input:focus-within { outline: 2px solid var(--yb-primary); outline-offset: 3px; }

@media (min-width: 1024px) {
  .login-content { max-width: 900px; padding-top: 44px; }
  .login-main .login-hero { padding: 18px 8px 0; }
  .login-main .login-form { padding: 28px 32px; border-radius: 28px; }
  .login-page :deep(.site-foot) { max-width: 900px; }
}
</style>
