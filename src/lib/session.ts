import { computed, ref } from 'vue'
import {
  mpAdReward,
  mpCancel,
  mpCheckin,
  mpLogin,
  mpLogout,
  mpMe,
  mpQuery,
  mpRegister,
  mpSettings,
  type MpProfile,
  type QuotaInfo,
} from './api'
import { failError, failMessage } from './fail'
import { t } from './i18n'
import type { HospitalLevel } from './types'
import { hasAgreementConsent, clearAgreementConsent } from './consent'

const TOKEN_KEY = 'qhyb.mpToken'
const LEVEL_KEY = 'qhyb.hospitalLevel'
let pendingLevelWrites = 0
let levelQueue: Promise<void> = Promise.resolve()
let loginRequest: Promise<MpProfile> | null = null
let levelChosenLocally = false
let sessionGeneration = 0
let busyOperations = 0
let profileRequest: Promise<MpProfile> | null = null

export const hospitalLevel = ref<HospitalLevel>('L3')
export const token = ref('')
export const profile = ref<MpProfile | null>(null)
export const sessionError = ref('')
export const sessionBusy = ref(false)

export const loggedIn = computed(() => Boolean(token.value && profile.value?.openid))
export const registered = computed(() => Boolean(loggedIn.value && profile.value?.registered))
export const quota = computed<QuotaInfo | null>(() => profile.value?.quota || null)

function isLevel(value: unknown): value is HospitalLevel {
  return value === 'L3' || value === 'L2' || value === 'L1'
}

export function applyProfile(next: MpProfile, nextToken?: string) {
  if (nextToken) {
    token.value = nextToken
    uni.setStorageSync(TOKEN_KEY, nextToken)
  }
  profile.value = next
  if (!pendingLevelWrites && !levelChosenLocally && isLevel(next.hospitalLevel)) {
    hospitalLevel.value = next.hospitalLevel
    uni.setStorageSync(LEVEL_KEY, next.hospitalLevel)
  }
}

function clearSession() {
  sessionGeneration += 1
  loginRequest = null
  profileRequest = null
  token.value = ''
  profile.value = null
  sessionError.value = ''
  uni.removeStorageSync(TOKEN_KEY)
}

function assertCurrent(generation: number) {
  if (generation !== sessionGeneration) throw new Error(t('error.loginFirst'))
  assertConsent()
}

function assertConsent() {
  if (!hasAgreementConsent()) throw new Error(t('consent.required'))
}

function setBusy(start: boolean) {
  busyOperations = Math.max(0, busyOperations + (start ? 1 : -1))
  sessionBusy.value = busyOperations > 0
}

function expireToken(attemptedToken: string) {
  if (token.value !== attemptedToken) return
  token.value = ''
  profile.value = null
  uni.removeStorageSync(TOKEN_KEY)
}

function unauthorized(err: unknown) {
  const status = (err as { statusCode?: number })?.statusCode
  return status === 401 || (status === undefined && failMessage(err, '').includes('未登录'))
}

export function loadLocalSettings() {
  const storedLevel = uni.getStorageSync(LEVEL_KEY)
  if (isLevel(storedLevel)) hospitalLevel.value = storedLevel
  const storedToken = uni.getStorageSync(TOKEN_KEY)
  if (hasAgreementConsent() && typeof storedToken === 'string' && storedToken) token.value = storedToken
}

export async function setHospitalLevel(level: HospitalLevel) {
  levelChosenLocally = true
  hospitalLevel.value = level
  uni.setStorageSync(LEVEL_KEY, level)
  sessionError.value = ''
  if (!token.value || !hasAgreementConsent()) return
  const generation = sessionGeneration
  pendingLevelWrites += 1
  // Serialize writes so the server also ends with the user's last selection.
  levelQueue = levelQueue.then(async () => {
    let next: MpProfile
    try {
      assertCurrent(generation)
      next = await withAuth((tok) => mpSettings(tok, level))
      assertCurrent(generation)
      applyProfile(next)
      if (pendingLevelWrites === 1) sessionError.value = ''
    } catch (err) {
      if (generation === sessionGeneration && pendingLevelWrites === 1) sessionError.value = failMessage(err, t('error.saveLevel'))
    } finally {
      pendingLevelWrites -= 1
    }
  })
  return levelQueue
}

function wxLoginCode(): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>()
  uni.login({
    provider: 'weixin',
    success: (res) => {
      if (res.code) resolve(res.code)
      else reject(new Error(t('error.loginCode')))
    },
    fail: (err) => reject(failError(err, t('error.loginCode'))),
  })
  return promise
}

export async function loginWithWeChat() {
  const generation = sessionGeneration
  setBusy(true)
  sessionError.value = ''
  try {
    await refreshLogin()
  } catch (err) {
    if (generation === sessionGeneration) sessionError.value = failMessage(err, t('error.login'))
    throw err
  } finally {
    setBusy(false)
  }
}

async function refreshLogin() {
  assertConsent()
  const generation = sessionGeneration
  let request: Promise<MpProfile>
  if (!loginRequest) {
    request = wxLoginCode().then((code) => {
      assertCurrent(generation)
      return mpLogin(code)
    }).then((next) => {
      assertCurrent(generation)
      if (!next.token || !next.openid) throw new Error(t('error.login'))
      applyProfile(next, next.token)
      // A guest selection applies immediately and must also reach the account.
      if (levelChosenLocally && !pendingLevelWrites) void setHospitalLevel(hospitalLevel.value)
      return next
    }).finally(() => { if (loginRequest === request) loginRequest = null })
    loginRequest = request
  }
  return loginRequest
}

export async function withAuth<T>(fn: (token: string) => Promise<T>): Promise<T> {
  assertConsent()
  const generation = sessionGeneration
  if (!token.value) await refreshLogin()
  assertCurrent(generation)
  if (!token.value) throw new Error(sessionError.value || t('error.loginFirst'))
  let attemptedToken = token.value
  let result: T
  try {
    result = await fn(attemptedToken)
    assertCurrent(generation)
    return result
  } catch (err) {
    assertCurrent(generation)
    if (!unauthorized(err)) throw err
    // Another request may already have renewed this token. Reuse it rather
    // than invalidating that new session when the old 401 arrives late.
    expireToken(attemptedToken)
    if (!token.value) await refreshLogin()
    assertCurrent(generation)
    if (!token.value) throw new Error(sessionError.value || t('error.loginFirst'))
    attemptedToken = token.value
    try {
      result = await fn(attemptedToken)
      assertCurrent(generation)
      return result
    } catch (retryError) {
      assertCurrent(generation)
      if (unauthorized(retryError)) expireToken(attemptedToken)
      throw retryError
    }
  }
}

export async function refreshProfile() {
  const generation = sessionGeneration
  let request: Promise<MpProfile>
  if (!profileRequest) {
    setBusy(true)
    request = withAuth((tok) => mpMe(tok)).then((next) => {
      assertCurrent(generation)
      applyProfile(next)
      return next
    }).finally(() => {
      if (profileRequest === request) profileRequest = null
      setBusy(false)
    })
    profileRequest = request
  }
  return profileRequest
}

export async function restoreSession() {
  loadLocalSettings()
  // Old tokens and registrations are not evidence of an affirmative choice.
  if (!hasAgreementConsent()) { clearSession(); return }
  if (!token.value) return
  const generation = sessionGeneration
  setBusy(true)
  sessionError.value = ''
  try {
    await refreshProfile()
  } catch (err) {
    if (generation === sessionGeneration) sessionError.value = failMessage(err, t('error.login'))
  } finally {
    setBusy(false)
  }
}

export async function doCheckin() {
  const generation = sessionGeneration
  const next = await withAuth((tok) => mpCheckin(tok))
  assertCurrent(generation)
  applyProfile(next)
  return next
}

export async function registerAccount(body: { nickname: string; avatar?: string; phoneCode?: string }) {
  const generation = sessionGeneration
  setBusy(true)
  sessionError.value = ''
  // next 声明在 try 外面：留在块里的话，压缩后可能和模块级的 fail 引用撞名，
  // 微信降级 ES5 时提升成函数作用域的 var，catch 里的 failMessage 就没了。
  let next: MpProfile | null = null
  try {
    next = await withAuth((tok) => mpRegister(tok, body))
    assertCurrent(generation)
    applyProfile(next)
    return next
  } catch (err) {
    if (generation === sessionGeneration) sessionError.value = failMessage(err, t('login.fail'))
    throw err
  } finally {
    setBusy(false)
  }
}

export async function logoutAccount() {
  const previousToken = token.value
  clearSession()
  try {
    if (previousToken) await mpLogout(previousToken)
  } catch {
    /* still clear local */
  }
}

export async function cancelAccount() {
  const generation = sessionGeneration
  await withAuth((tok) => mpCancel(tok))
  assertCurrent(generation)
  clearSession()
  clearAgreementConsent()
}

export async function withdrawAgreementConsent() {
  const previousToken = token.value
  clearAgreementConsent()
  clearSession()
  // Revoke the existing session only; do not refresh or create a new login.
  if (previousToken) await mpLogout(previousToken).catch(() => undefined)
}

export async function consumeQuery(q: string) {
  const generation = sessionGeneration
  const next = await withAuth((tok) => mpQuery(tok, q))
  assertCurrent(generation)
  applyProfile(next)
  return next
}

export async function claimAdReward() {
  const generation = sessionGeneration
  const next = await withAuth((tok) => mpAdReward(tok))
  assertCurrent(generation)
  applyProfile(next)
  return next
}
