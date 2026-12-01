import { ref } from 'vue'
import { QYB_ORIGIN } from './origin'

export type RemotePolicyDoc = {
  id: string
  label: string
  docNo: string
  title: string
  issuer: string
  effectiveAt: string
  scope: string
  url: string
  datePatterns?: string[]
}

export type RemoteDrugKindConfig = {
  zh?: string
  en?: string
  bo?: string
  color?: string
  policyId?: string
  strip?: string
  bannerTitle?: string
  bannerSub?: string
}

export type RemoteClientConfig = {
  version?: string
  policyDocs?: RemotePolicyDoc[]
  drugKinds?: Record<string, RemoteDrugKindConfig>
  ads?: {
    rewardedVideo?: string
    searchCustom?: string
    detailCustom?: string
  }
}

const CACHE_KEY = 'qhyb.clientConfig.v1'
const REFRESH_MS = 10 * 60 * 1000

function readCached(): RemoteClientConfig {
  try {
    const raw = uni.getStorageSync(CACHE_KEY)
    if (raw && typeof raw === 'object') return raw as RemoteClientConfig
    if (typeof raw === 'string' && raw) return JSON.parse(raw) as RemoteClientConfig
  } catch {
    /* ignore storage error */
  }
  return {}
}

/** Reactive server-driven client configuration (policies, drug kinds, banners, ad units). */
export const remoteConfig = ref<RemoteClientConfig>(readCached())

let lastFetchedAt = 0
let inflight: Promise<RemoteClientConfig> | null = null

export function loadRemoteConfig(force = false): Promise<RemoteClientConfig> {
  const now = Date.now()
  if (!force && lastFetchedAt && now - lastFetchedAt < REFRESH_MS) {
    return Promise.resolve(remoteConfig.value)
  }
  if (inflight) return inflight
  inflight = new Promise<RemoteClientConfig>((resolve) => {
    uni.request({
      url: `${QYB_ORIGIN}/api/client-config`,
      method: 'GET',
      enableCache: false,
      success: (res) => {
        const body = res.data as (RemoteClientConfig & { ok?: boolean }) | null
        if (res.statusCode === 200 && body && typeof body === 'object' && body.ok !== false) {
          const next: RemoteClientConfig = {
            version: body.version,
            policyDocs: Array.isArray(body.policyDocs) ? body.policyDocs : undefined,
            drugKinds: body.drugKinds && typeof body.drugKinds === 'object' ? body.drugKinds : undefined,
            ads: body.ads && typeof body.ads === 'object' ? body.ads : undefined,
          }
          remoteConfig.value = next
          lastFetchedAt = Date.now()
          try {
            uni.setStorageSync(CACHE_KEY, next)
          } catch {
            /* ignore storage quota */
          }
        }
        resolve(remoteConfig.value)
      },
      fail: () => resolve(remoteConfig.value),
    })
  }).finally(() => {
    inflight = null
  })
  return inflight
}

export function drugKindMeta(kind?: string): RemoteDrugKindConfig | null {
  if (!kind) return null
  return remoteConfig.value.drugKinds?.[kind] || null
}

export function drugUnpaidDisplay(kind?: string): { strip: string; title: string; sub: string } {
  const meta = drugKindMeta(kind)
  if (meta && (meta.strip || meta.bannerTitle || meta.bannerSub)) {
    return {
      strip: meta.strip || meta.bannerTitle || meta.zh || '医保基金不予支付',
      title: meta.bannerTitle || meta.strip || meta.zh || '医保基金不予支付',
      sub: meta.bannerSub || '医保基金不予支付',
    }
  }
  if (kind === 'excluded') {
    return { strip: '不得纳入基金支付', title: '不得纳入基金支付', sub: '医保基金不予支付' }
  }
  if (kind === 'selfpay') {
    return {
      strip: '自费参考 · 目录外',
      title: '自费药品（目录外参考）',
      sub: '2026年11月编码全量库未标示甲/乙类，非青医保〔2025〕45号文目录，不作为报销最终依据',
    }
  }
  return { strip: '商保创新药', title: '商保创新药', sub: '医保基金不予支付' }
}
