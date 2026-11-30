// Only a deliberate, unchecked-by-default form submission may create this record.
export const CONSENT_VERSION = '2026-10-20'
export const CONSENT_KEY = 'qhyb.agreements.v1'

export function hasAgreementConsent(): boolean {
  let value: { version?: string; explicit?: boolean; acceptedAt?: number } | undefined
  try {
    value = uni.getStorageSync(CONSENT_KEY)
    return value?.version === CONSENT_VERSION && value?.explicit === true && Number(value?.acceptedAt) > 0
  } catch { return false }
}

export function acceptAgreements(checked: boolean) {
  if (checked !== true) return false
  uni.setStorageSync(CONSENT_KEY, { version: CONSENT_VERSION, explicit: true, acceptedAt: Date.now() })
  return hasAgreementConsent()
}

export function clearAgreementConsent() {
  uni.removeStorageSync(CONSENT_KEY)
}

export function openAgreement(kind: 'service' | 'privacy') {
  uni.navigateTo({ url: `/pkg-docs/agreement/agreement?kind=${kind}` })
}
