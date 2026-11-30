<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { openPrivacyContract } from '../../lib/privacy'
import { backOrHome } from '../../lib/nav'
import { localeClass, t } from '../../lib/i18n'
import { applyChrome, themeMode } from '../../lib/theme'
import { hasAgreementConsent } from '../../lib/consent'
import { withdrawAgreementConsent } from '../../lib/session'
import HomePill from '../../components/HomePill.vue'

const kind = ref<'service' | 'privacy'>('privacy')
const consenting = ref(false)
const busy = ref(false)
const title = computed(() => t(kind.value === 'service' ? 'consent.service' : 'consent.privacy'))
const sections = computed(() => kind.value === 'service' ? [
  ['服务范围', '青保查提供医保目录、药品说明书、药典及公开参考资料检索。价格、支付政策和医学内容仅供查阅，请核对最新官方文件、原始说明书和适用条件。本服务不提供诊断、处方或医保结算决定。'],
  ['自主选择与账号', '请先阅读本协议及隐私政策，再自主决定是否勾选同意。进入小程序、阅读协议、返回、关闭页面或提交前的填写行为均不视为同意。未同意时不发起微信账号登录；你仍可阅读协议及公开说明，登录、签到及需账号的查询功能暂不可用。昵称由你填写，头像可不选。'],
  ['使用规则', '请合法使用查询结果，不得冒用他人身份、提交违法或侵权内容，或干扰服务正常运行。请勿在搜索、昵称或反馈中填写患者姓名、证件号码、病历等不必要的个人或敏感信息。'],
  ['资料与可用性', '公开资料可能存在更新延迟、扫描识别或关联错误。请通过反馈渠道提出更正；使用结果进行医疗或收费决策前，应核对原始文件并向专业人员或主管部门确认。系统维护或网络异常可能影响访问。'],
  ['退出、撤回与注销', '可在“我的”退出登录，在“关于与声明”的协议设置中撤回同意。撤回后停止账号功能；如需删除服务端账号资料，请使用“我的—注销账号”，或联系反馈渠道申请查询、更正、删除。撤回不影响撤回前基于同意进行的处理。'],
  ['更新与联系', '本协议有实质变化时更新版本，并在再次使用账号功能前重新征求你的选择。账号、资料更正及投诉请联系反馈微信 lynkcolove；运营主体信息可在微信右上角菜单的“小程序信息”中查看。'],
] : [
  ['自主同意', '我们尊重你的选择。登录页的协议选项默认不勾选，不以进入、阅读、返回或关闭页面视为同意。仅在你主动勾选并点击登录后获取微信账号标识。不同意时不会创建或刷新账号会话，仍可阅读协议和公开说明；需账号的功能暂不可用。'],
  ['处理的信息及用途', '同意并登录后，微信登录凭证用于换取账号标识 openid，服务端保存账号和登录会话。你填写的昵称及可选头像用于账号展示，提交内容会发送微信进行内容安全校验。医院等级用于选择相应价格；签到、额度、查询词及时间用于账号功能和查询记录。网络请求会向服务器传输 IP 等连接信息，用于请求响应、安全与运维。请不要提交患者身份或病历等敏感信息。'],
  ['设备本地信息', '设备本地保存你的语言、医院等级、登录凭证、查询历史或资料缓存，以及你主动同意的协议版本和时间。协议同意记录只由主动勾选后的登录操作生成；旧版账号、既有登录凭证或微信隐私授权不代替本次协议选择。可通过微信的小程序管理清理本地数据；这不会自动删除服务端账号。'],
  ['权限和第三方', '头像仅在你主动选择时读取；未选择头像仍可登录。本版本不请求手机号、位置或通讯录。微信提供登录、头像选择、内容安全及可选广告等平台能力，相关处理遵循微信平台规则。具体微信隐私接口及用途可在本页打开《小程序用户隐私保护指引》查看，接口授权仍需由你自主选择，不因勾选本站协议而自动授予。'],
  ['存储和保护', '账号资料由本服务的服务器存储，使用 HTTPS 传输和账号凭证控制访问。仅在提供账号功能、运维安全和履行法定义务所必要的范围内保留信息，不出售你的个人信息。除提供上述微信平台能力、取得你的单独授权或法律要求外，不向其他主体提供个人信息。'],
  ['查阅、更正、撤回和删除', '可在“我的”查阅账号展示信息、退出或注销账号；需要更正、复制、删除资料或提出投诉时，可联系反馈微信 lynkcolove。可在本页撤回同意并退出登录，撤回后不再继续账号功能；撤回同意不等于删除账号。注销将删除账号资料及与账号关联的查询、签到和会话记录。'],
  ['未成年人、更新及联系', '未成年人应在监护人指导下阅读和使用，涉及依法需要监护人同意的处理，应先取得监护人同意。政策有实质变化时更新版本并重新征求选择。运营主体信息见微信“小程序信息”；隐私问题和权利请求请联系反馈微信 lynkcolove。'],
])

onLoad(options => { kind.value = options?.kind === 'service' ? 'service' : 'privacy' })
onShow(() => {
  applyChrome()
  uni.setNavigationBarTitle({ title: title.value })
  consenting.value = hasAgreementConsent()
})
function withdraw() {
  uni.showModal({ title: t('consent.withdraw'), content: t('consent.withdrawBody'), confirmText: t('consent.withdrawConfirm'), cancelText: t('consent.keep'), success: async result => {
    if (!result.confirm || busy.value) return
    busy.value = true
    try {
      await withdrawAgreementConsent()
      consenting.value = false
      uni.showToast({ title: t('consent.withdrawDone'), icon: 'none' })
    } finally { busy.value = false }
  } })
}
</script>

<template>
  <view class="yb-page agreement-page wide-data-page" :class="[{ 'theme-dark': themeMode === 'dark' }, localeClass]">
    <HomePill />
    <view class="agreement-title">{{ title }}</view>
    <view class="agreement-date">{{ t('consent.version') }}</view>
    <view class="reader-note">{{ t('consent.readerNote') }}</view>
    <view v-for="(section, index) in sections" :key="index" class="legal-section">
      <view class="legal-heading">{{ index + 1 }}. {{ section[0] }}</view>
      <view class="legal-body" selectable>{{ section[1] }}</view>
    </view>
    <button v-if="kind === 'privacy'" class="yb-btn is-ghost contract-button" @click="openPrivacyContract">{{ t('login.privacyGuide') }}</button>
    <button v-if="consenting" class="yb-btn is-ghost withdraw-button" :disabled="busy" @click="withdraw">{{ t('consent.withdraw') }}</button>
    <button class="yb-btn return-button" @click="backOrHome">{{ t('consent.back') }}</button>
  </view>
</template>

<style scoped>
.agreement-title { font-size: 38rpx; font-weight: 750; line-height: 1.4; letter-spacing: -0.02em; overflow-wrap: anywhere; }
.agreement-date { color: var(--yb-text-3); margin: 10rpx 0 18rpx; font-size: 23rpx; }
.reader-note { padding: 22rpx 24rpx; background: var(--yb-primary-soft); border: 1rpx solid var(--yb-chip-on-border); color: var(--yb-text-2); border-radius: 22rpx; font-size: 24rpx; line-height: 1.75; margin-bottom: 20rpx; }
.legal-section { margin: 0 0 18rpx; padding: 24rpx 26rpx; border-radius: 26rpx; background: var(--yb-glass); border: 1rpx solid var(--yb-border); box-shadow: var(--yb-card-shadow); }
.legal-heading { font-size: 28rpx; font-weight: 700; color: var(--yb-text); margin-bottom: 10rpx; }
.legal-body { font-size: 26rpx; line-height: 1.85; color: var(--yb-text-2); overflow-wrap: anywhere; }
.agreement-page button { white-space: normal; min-height: 84rpx; height: auto; line-height: 1.5; margin-top: 16rpx; }
.agreement-page button::after { border: 0; }
</style>
