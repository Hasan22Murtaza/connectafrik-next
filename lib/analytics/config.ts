const CONSENT_KEY = 'cribstalk:analytics_consent'
const REFERRAL_KEY = 'cribstalk:referral_code'

export type AnalyticsConsent = 'granted' | 'denied'

function trimEnv(value: string | undefined): string {
  return value?.trim() || ''
}

export function getGaMeasurementId(): string {
  return (
    trimEnv(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID) ||
    trimEnv(process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID)
  )
}

export function getGtmId(): string {
  return trimEnv(process.env.NEXT_PUBLIC_GTM_ID)
}

export function isAnalyticsConfigured(): boolean {
  return Boolean(getGaMeasurementId() || getGtmId())
}

export function isAnalyticsRuntimeEnabled(): boolean {
  if (!isAnalyticsConfigured()) return false
  if (process.env.NODE_ENV === 'production') return true
  return process.env.NEXT_PUBLIC_ANALYTICS_IN_DEV === 'true'
}

export function shouldUseGtm(): boolean {
  return Boolean(getGtmId())
}

export function readStoredConsent(): AnalyticsConsent | null {
  if (typeof window === 'undefined') return null
  try {
    const value = window.localStorage.getItem(CONSENT_KEY)
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

export function writeStoredConsent(value: AnalyticsConsent): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CONSENT_KEY, value)
  } catch {
    // Storage may be unavailable.
  }
}

export function readReferralCode(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage.getItem(REFERRAL_KEY)
  } catch {
    return null
  }
}

export function writeReferralCode(code: string): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(REFERRAL_KEY, code)
  } catch {
    // Storage may be unavailable.
  }
}

export { CONSENT_KEY, REFERRAL_KEY }
