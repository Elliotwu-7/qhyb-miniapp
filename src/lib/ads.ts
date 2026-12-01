import type { MpProfile, QuotaInfo } from './api'
import { t } from './i18n'
import { remoteConfig } from './remoteConfig'

/** 激励视频广告位（看视频加查询次数） */
export const REWARDED_AD_UNIT = 'adunit-cf3def0a6208c346'
/** 查询/列表页原生模板广告位 */
export const SEARCH_NATIVE_AD_UNIT = 'adunit-314a4fe81719b04c'
/** 详情/阅读页原生模板广告位 */
export const DETAIL_NATIVE_AD_UNIT = 'adunit-1575274b180eb604'

export const DEFAULT_DAILY_LIMIT = 10
export const DEFAULT_AD_BONUS = 5

const LOCAL_QUOTA_KEY = 'qhyb.localQuota.v1'

type LocalQuotaState = {
  date: string
  used: number
  extra: number
}

function todayKey(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function readLocalQuota(): LocalQuotaState {
  const today = todayKey()
  try {
    const raw = uni.getStorageSync(LOCAL_QUOTA_KEY)
    if (raw && typeof raw === 'object' && (raw as LocalQuotaState).date === today) {
      return {
        date: today,
        used: Math.max(0, Number((raw as LocalQuotaState).used) || 0),
        extra: Math.max(0, Number((raw as LocalQuotaState).extra) || 0),
      }
    }
  } catch {
    /* ignore */
  }
  return { date: today, used: 0, extra: 0 }
}

function writeLocalQuota(state: LocalQuotaState) {
  try {
    uni.setStorageSync(LOCAL_QUOTA_KEY, state)
  } catch {
    /* ignore */
  }
}

/** 服务端已明确配置不限次数的用户，一律豁免不做任何限制。 */
export function isUnlimitedProfile(profile: MpProfile | null | undefined): boolean {
  return profile?.quota?.limitsEnabled === false
}

export function resolveRewardedUnit(profile?: MpProfile | null): string {
  return profile?.ads?.rewarded?.unitId || REWARDED_AD_UNIT
}

export type EffectiveQuota = {
  unlimited: boolean
  dailyLimit: number
  dailyUsed: number
  extra: number
  remaining: number
  adBonus: number
}

/**
 * 计算当前账号的生效查询配额：
 * - 已配置不限次数（limitsEnabled === false）直接放行；
 * - 其他用户按服务端配额生效；若服务端未返回配额详情，则按本地每日限额兜底限制，确保普通用户均有明确次数管控。
 */
export function effectiveQuotaOf(profile: MpProfile | null | undefined): EffectiveQuota {
  if (isUnlimitedProfile(profile)) {
    return {
      unlimited: true,
      dailyLimit: 0,
      dailyUsed: 0,
      extra: 0,
      remaining: 999999,
      adBonus: 0,
    }
  }
  const q: QuotaInfo | undefined = profile?.quota
  if (q && typeof q.remaining === 'number' && q.limitsEnabled === true) {
    return {
      unlimited: false,
      dailyLimit: Math.max(1, Number(q.dailyLimit) || DEFAULT_DAILY_LIMIT),
      dailyUsed: Math.max(0, Number(q.dailyUsed) || 0),
      extra: Math.max(0, Number(q.extra) || 0),
      remaining: Math.max(0, Number(q.remaining) || 0),
      adBonus: Math.max(1, Number(q.adBonus) || DEFAULT_AD_BONUS),
    }
  }
  const local = readLocalQuota()
  const dailyLimit = Math.max(1, Number(q?.dailyLimit) || DEFAULT_DAILY_LIMIT)
  const adBonus = Math.max(1, Number(q?.adBonus) || DEFAULT_AD_BONUS)
  const totalBudget = dailyLimit + local.extra
  return {
    unlimited: false,
    dailyLimit,
    dailyUsed: local.used,
    extra: local.extra,
    remaining: Math.max(0, totalBudget - local.used),
    adBonus,
  }
}

export function recordLocalQueryUse() {
  const cur = readLocalQuota()
  writeLocalQuota({ ...cur, used: cur.used + 1 })
}

export function grantLocalAdBonus(bonus = DEFAULT_AD_BONUS) {
  const cur = readLocalQuota()
  writeLocalQuota({ ...cur, extra: cur.extra + Math.max(1, bonus) })
}

let cachedVideoAd: UniNamespace.RewardedVideoAdContext | null = null
let cachedUnitId = ''

/**
 * 播放微信小程序激励视频广告（单例复用，失败自动 load 重试）。
 * 仅在用户完整观看结束（res.isEnded === true）时 resolve。
 */
export function playRewardedVideo(unitId?: string): Promise<void> {
  const targetUnit = unitId || remoteConfig.value.ads?.rewardedVideo || REWARDED_AD_UNIT
  const createFn = (typeof wx !== 'undefined' && typeof wx.createRewardedVideoAd === 'function')
    ? wx.createRewardedVideoAd
    : (typeof uni !== 'undefined' && typeof uni.createRewardedVideoAd === 'function' ? uni.createRewardedVideoAd : null)
  if (!createFn) {
    return Promise.reject(new Error('当前环境暂不支持激励视频广告，请在微信客户端打开'))
  }
  if (!cachedVideoAd || cachedUnitId !== targetUnit) {
    cachedVideoAd = createFn({ adUnitId: targetUnit })
    cachedUnitId = targetUnit
  }
  const videoAd = cachedVideoAd
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  let settled = false
  const finish = (ok: boolean, message: string) => {
    if (settled) return
    settled = true
    videoAd.offLoad?.(onLoad)
    videoAd.offClose(onClose)
    videoAd.offError(onError)
    if (ok) resolve()
    else reject(new Error(message))
  }
  const onLoad = () => {
    /* 激励视频加载完成 */
  }
  const onClose = (res: { isEnded?: boolean }) => {
    if (res && res.isEnded) finish(true, '')
    else finish(false, t('me.adMustFinish'))
  }
  const onError = (err: { errMsg?: string }) => {
    console.error('激励视频广告加载失败', err)
    finish(false, err?.errMsg || t('me.adLoadFail'))
  }
  videoAd.onLoad?.(onLoad)
  videoAd.onClose(onClose)
  videoAd.onError(onError)
  videoAd.show().catch(() => {
    videoAd.load()
      .then(() => videoAd.show())
      .catch((err: { errMsg?: string }) => {
        console.error('激励视频广告显示失败', err)
        finish(false, err?.errMsg || t('me.adPlayFail'))
      })
  })
  return promise
}
