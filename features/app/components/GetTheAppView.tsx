import { Smartphone } from 'lucide-react'

const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() ||
  'https://play.google.com/store/apps/details?id=com.alora.cribsTalk&pcampaignid=web_share'

const GOOGLE_PLAY_BADGE_SRC =
  'https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png'

const PLAY_STORE_QR_SRC = '/assets/images/cribstalk-play-store-qr.png'

export default function GetTheAppView() {
  return (
    <div className="bg-surface px-4 py-5 text-content sm:py-6">
      <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 ring-1 ring-primary-100 dark:bg-primary-50/10 dark:ring-primary-200/20">
          <Smartphone className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-content">
          Get the CribsTalk app
        </h1>
        <p className="mt-1.5 max-w-sm text-sm leading-5 text-content-secondary">
          Posts, Reels, chats, calls, and communities all in one Android app.
        </p>

        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex transition hover:opacity-90"
          aria-label="Get CribsTalk on Google Play"
        >
          <img
            src={GOOGLE_PLAY_BADGE_SRC}
            alt="Get it on Google Play"
            width={155}
            height={60}
            className="h-[52px] w-auto"
          />
        </a>

        <div className="mt-4 w-full max-w-[240px] overflow-hidden rounded-2xl border border-border bg-surface p-3">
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

        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-primary-500 px-5 text-sm font-semibold text-white transition hover:bg-primary-600"
        >
          Download for Android
        </a>

        <p className="mt-4 max-w-sm text-[11px] leading-5 text-content-tertiary">
          Google Play and the Google Play logo are trademarks of Google LLC.
        </p>
      </div>
    </div>
  )
}
