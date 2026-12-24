'use client'

import { useSyncExternalStore } from 'react'
import Link from 'next/link'
import {
  isAnalyticsConfigured,
  readStoredConsent,
  writeStoredConsent,
  type AnalyticsConsent,
} from '@/lib/analytics/config'
import { denyAnalyticsConsent, grantAnalyticsConsent } from '@/lib/analytics/events'

function subscribe(onStoreChange: () => void) {
  window.addEventListener('cribstalk:analytics-consent', onStoreChange)
  window.addEventListener('storage', onStoreChange)
  return () => {
    window.removeEventListener('cribstalk:analytics-consent', onStoreChange)
    window.removeEventListener('storage', onStoreChange)
  }
}

function getBannerVisible() {
  return isAnalyticsConfigured() && readStoredConsent() === null
}

export function CookieConsentBanner() {
  const visible = useSyncExternalStore(subscribe, getBannerVisible, () => false)

  const choose = (value: AnalyticsConsent) => {
    writeStoredConsent(value)
    if (value === 'granted') grantAnalyticsConsent()
    else denyAnalyticsConsent()
    window.dispatchEvent(new Event('cribstalk:analytics-consent'))
  }

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-[80] border-t border-border bg-surface/95 p-4 shadow-lg backdrop-blur"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-content-secondary">
          CribsTalk uses optional analytics cookies to understand product usage. Essential cookies
          stay on for sign-in. Read the{' '}
          <Link href="/cookie-policy" className="font-medium text-primary-600 hover:underline">
            Cookie Policy
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => choose('denied')}
            className="rounded-full border border-border px-4 py-2 text-sm font-medium text-content"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => choose('granted')}
            className="btn-primary rounded-full px-4 py-2 text-sm"
          >
            Allow analytics
          </button>
        </div>
      </div>
    </div>
  )
}
