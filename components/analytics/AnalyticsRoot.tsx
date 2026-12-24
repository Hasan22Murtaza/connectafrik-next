'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import Script from 'next/script'
import {
  getGaMeasurementId,
  getGtmId,
  isAnalyticsRuntimeEnabled,
  readStoredConsent,
  shouldUseGtm,
} from '@/lib/analytics/config'
import { captureReferralFromUrl, trackPageView } from '@/lib/analytics/events'
import { CookieConsentBanner } from './CookieConsentBanner'

function subscribeConsent(onStoreChange: () => void) {
  window.addEventListener('cribstalk:analytics-consent', onStoreChange)
  window.addEventListener('storage', onStoreChange)
  return () => {
    window.removeEventListener('cribstalk:analytics-consent', onStoreChange)
    window.removeEventListener('storage', onStoreChange)
  }
}

export function AnalyticsRoot() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const lastPath = useRef<string>('')
  const [tagReady, setTagReady] = useState(false)
  const consentGranted = useSyncExternalStore(
    subscribeConsent,
    () => readStoredConsent() === 'granted',
    () => false
  )
  const enabled = isAnalyticsRuntimeEnabled()
  const gtmId = getGtmId()
  const measurementId = getGaMeasurementId()
  const useGtm = shouldUseGtm()

  useEffect(() => {
    captureReferralFromUrl(searchParams?.toString() ? `?${searchParams.toString()}` : window.location.search)
  }, [searchParams])

  useEffect(() => {
    if (!enabled || !consentGranted) {
      setTagReady(false)
      lastPath.current = ''
      return
    }
    // GTM queues events on dataLayer before gtm.js finishes loading.
    if (useGtm) setTagReady(true)
  }, [consentGranted, enabled, useGtm])

  useEffect(() => {
    if (!enabled || !consentGranted || !tagReady || !pathname) return
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    trackPageView(pathname)
  }, [consentGranted, enabled, pathname, tagReady])

  if (!enabled) {
    return <CookieConsentBanner />
  }

  return (
    <>
      <CookieConsentBanner />
      {consentGranted && useGtm && gtmId ? (
        <>
          <Script id="cribstalk-gtm" strategy="afterInteractive">{`
            (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
            new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
            j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
            'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
            })(window,document,'script','dataLayer','${gtmId}');
          `}</Script>
        </>
      ) : null}
      {consentGranted && !useGtm && measurementId ? (
        <>
          <Script id="cribstalk-ga4" strategy="afterInteractive">{`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('consent', 'default', { analytics_storage: 'granted' });
            gtag('config', '${measurementId}', { send_page_view: false, anonymize_ip: true });
          `}</Script>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
            strategy="afterInteractive"
            onLoad={() => setTagReady(true)}
          />
        </>
      ) : null}
    </>
  )
}
