'use client'

import { useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import GooglePlayBadge from '@/features/app/components/GooglePlayBadge'
import { usePwaInstall } from '@/shared/hooks/usePwaInstall'

const PLAY_STORE_QR_SRC = '/assets/images/cribstalk-play-store-qr.png'

export default function GetTheAppView() {
  const { canInstall, isIosGuide, installed, install } = usePwaInstall()
  const [showHelp, setShowHelp] = useState(false)

  const handleInstallClick = async () => {
    const outcome = await install()
    if (outcome === 'accepted') {
      setShowHelp(false)
      return
    }
    if (outcome === 'dismissed') return
    setShowHelp(true)
  }

  return (
    <div className="bg-surface px-4 py-5 text-content sm:py-6">
      <div className="mx-auto flex w-full max-w-lg flex-col items-center text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 ring-1 ring-primary-100 dark:bg-primary-50/10 dark:ring-primary-200/20">
          <Smartphone className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-content">
          Get the CribsTalk app
        </h1>
        <p className="mt-1.5 max-w-sm text-sm leading-5 text-content-secondary">
          Posts, Reels, chats, calls, and communities all in one Android app.
        </p>

        <GooglePlayBadge className="mt-5" />

        <div className="mt-5 w-full max-w-[240px] overflow-hidden rounded-2xl border border-border bg-surface p-3">
          <div className="rounded-xl bg-white p-2">
            <img
              src={PLAY_STORE_QR_SRC}
              alt="QR code for the CribsTalk Google Play download"
              width={200}
              height={200}
              className="mx-auto h-auto w-full"
            />
          </div>
          <p className="mt-2 text-sm font-medium text-content">Scan with your phone camera</p>
          <p className="mt-0.5 text-xs leading-5 text-content-secondary">
            Opens Google Play on Android.
          </p>
        </div>

        {canInstall && !installed ? (
          <div className="mt-8 w-full rounded-2xl border border-border bg-surface px-5 py-6 text-left sm:px-6">
            <div className="flex items-center gap-2.5">
              <Monitor className="h-5 w-5 shrink-0 text-[#F97316]" strokeWidth={1.75} aria-hidden />
              <h2 className="text-lg font-semibold tracking-tight text-content">
                Use CribsTalk on this computer
              </h2>
            </div>
            <p className="mt-2 text-sm leading-6 text-content-secondary">
              Install CribsTalk as an app: it opens in its own window, with no browser tabs.
            </p>
            <button
              type="button"
              onClick={() => {
                void handleInstallClick()
              }}
              className="mt-5 inline-flex min-h-12 items-center justify-center rounded-xl bg-[#F97316] px-7 py-3 text-base font-semibold text-white transition hover:bg-[#EA580C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
            >
              Install CribsTalk
            </button>
            {showHelp ? (
              <p className="mt-3 text-sm leading-6 text-content-secondary">
                {isIosGuide ? (
                  <>
                    Tap the Share button in Safari, then choose{' '}
                    <span className="font-medium text-content">Add to Home Screen</span>.
                  </>
                ) : (
                  <>
                    Use Chrome or Edge, then choose{' '}
                    <span className="font-medium text-content">Install app</span> from the address
                    bar or browser menu.
                  </>
                )}
              </p>
            ) : null}
          </div>
        ) : null}

        <p className="mt-6 max-w-md text-[11px] leading-5 text-content-tertiary">
          Google Play and the Google Play logo are trademarks of Google LLC.
        </p>
      </div>
    </div>
  )
}
