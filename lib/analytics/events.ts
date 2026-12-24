import {
  getGaMeasurementId,
  isAnalyticsRuntimeEnabled,
  readReferralCode,
  readStoredConsent,
  shouldUseGtm,
  writeReferralCode,
} from './config'

export type AnalyticsEventName =
  | 'sign_up'
  | 'login'
  | 'create_post'
  | 'share_post'
  | 'comment'
  | 'join_group'
  | 'view_profile'
  | 'marketplace_view'
  | 'referral_click'
  | 'referral_signup'
  | 'app_download_click'
  | 'page_view'

type AnalyticsParams = Record<string, string | number | boolean | undefined>

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

const recentEvents = new Map<string, number>()
const DEDUPE_MS = 1500

function canSend(): boolean {
  return (
    typeof window !== 'undefined' &&
    isAnalyticsRuntimeEnabled() &&
    readStoredConsent() === 'granted'
  )
}

function sanitizeParams(params?: AnalyticsParams): Record<string, string | number | boolean> {
  const next: Record<string, string | number | boolean> = {}
  if (!params) return next
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    if (/email|phone|password|token|name/i.test(key)) continue
    next[key] = value
  }
  return next
}

function dedupeKey(name: string, params?: AnalyticsParams): string {
  return `${name}:${JSON.stringify(sanitizeParams(params))}`
}

export function trackEvent(name: AnalyticsEventName, params?: AnalyticsParams): void {
  if (!canSend()) return

  const key = dedupeKey(name, params)
  const now = Date.now()
  const previous = recentEvents.get(key)
  if (previous && now - previous < DEDUPE_MS) return
  recentEvents.set(key, now)

  const payload = sanitizeParams(params)

  if (shouldUseGtm()) {
    window.dataLayer = window.dataLayer || []
    window.dataLayer.push({ event: name, ...payload })
    return
  }

  if (typeof window.gtag === 'function') {
    window.gtag('event', name, payload)
  }
}

export function trackPageView(path: string): void {
  if (!canSend()) return
  const pagePath = path.split('?')[0] || '/'
  const measurementId = getGaMeasurementId()

  if (shouldUseGtm()) {
    window.dataLayer = window.dataLayer || []
    window.dataLayer.push({
      event: 'page_view',
      page_path: pagePath,
    })
    return
  }

  if (typeof window.gtag === 'function' && measurementId) {
    window.gtag('event', 'page_view', {
      page_path: pagePath,
      send_to: measurementId,
    })
  }
}

export function captureReferralFromUrl(search: string): void {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const code = (params.get('ref') || params.get('referral') || '').trim()
  if (!code) return
  const existing = readReferralCode()
  writeReferralCode(code.slice(0, 64))
  if (existing !== code) {
    trackEvent('referral_click', { method: 'link' })
  }
}

export function trackReferralSignupIfPresent(): void {
  if (!readReferralCode()) return
  trackEvent('referral_signup', { method: 'link' })
}

export function grantAnalyticsConsent(): void {
  if (typeof window === 'undefined') return
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: 'granted',
    })
  }
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push({ event: 'analytics_consent_granted' })
}

export function denyAnalyticsConsent(): void {
  if (typeof window === 'undefined') return
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: 'denied',
    })
  }
}
