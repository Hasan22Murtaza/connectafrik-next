/**
 * Centralized CribsTalk email branding - logos, company info, social URLs,
 * store links, and sister products. Social icons render only when a URL is set.
 */
import { appStoreUrl, playStoreUrl } from '@/lib/deeplink/config'
import { SEO_SITE_TAGLINE } from '@/lib/seo/config'
import { getAppBaseUrl } from './utils'

export type SocialPlatform = 'facebook' | 'instagram' | 'linkedin' | 'x' | 'tiktok' | 'youtube'

export type SocialLink = {
  platform: SocialPlatform
  label: string
  url: string
  /** Single-character mark for table-based icons (email-safe). */
  mark: string
  color: string
}

export type EmailBrandConfig = {
  productName: string
  tagline: string
  productDescription: string
  companyName: string
  companyShortName: string
  companyWebsite: string
  companyAboutUrl: string
  supportEmail: string
  contactEmail: string
  privacyPath: string
  termsPath: string
  notificationPrefsPath: string
  helpPath: string
  /** Relative path under the public site (resolved via getEmailAssetBaseUrl). */
  logoPath: string
  logoAlt: string
  castloom: {
    name: string
    description: string
    url: string
    /** Hosted logo for email clients (PNG preferred over favicon). */
    logoUrl: string
  }
  playStoreUrl: string
  /** Empty when NEXT_PUBLIC_IOS_APP_STORE_ID is unset - badge is hidden. */
  appStoreUrl: string
  social: SocialLink[]
}

function trimEnv(key: string): string {
  return process.env[key]?.trim() || ''
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  )
}

/**
 * Absolute origin for images embedded in emails (logos, badges).
 * Prefer a non-loopback public URL so Gmail/Outlook can fetch assets even when
 * local NEXT_PUBLIC_APP_URL points at localhost.
 */
export function getEmailAssetBaseUrl(): string {
  const candidates = [
    trimEnv('NEXT_PUBLIC_SITE_URL'),
    trimEnv('NEXT_PUBLIC_APP_URL'),
    'https://cribstalk.com',
  ]

  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      const url = new URL(candidate)
      if (isLoopbackHost(url.hostname)) continue
      return url.origin.replace(/\/$/, '')
    } catch {
      continue
    }
  }

  return getAppBaseUrl() || 'https://cribstalk.com'
}

function resolveAppStoreUrl(): string {
  const id = trimEnv('NEXT_PUBLIC_IOS_APP_STORE_ID')
  if (!id) return ''
  const url = appStoreUrl()
  // deeplink helper falls back to https://apps.apple.com/ without an id - treat as unset
  if (!url || url === 'https://apps.apple.com/') return ''
  return url
}

function resolvePlayStoreUrl(): string {
  const fromEnv = trimEnv('NEXT_PUBLIC_PLAY_STORE_URL')
  if (fromEnv) return fromEnv
  return playStoreUrl() || 'https://play.google.com/store/apps/details?id=com.alora.cribsTalk'
}

const SOCIAL_ENV: { platform: SocialPlatform; env: string; label: string; mark: string; color: string }[] = [
  { platform: 'facebook', env: 'NEXT_PUBLIC_SOCIAL_FACEBOOK_URL', label: 'Facebook', mark: 'f', color: '#1877F2' },
  { platform: 'instagram', env: 'NEXT_PUBLIC_SOCIAL_INSTAGRAM_URL', label: 'Instagram', mark: 'ig', color: '#E4405F' },
  { platform: 'linkedin', env: 'NEXT_PUBLIC_SOCIAL_LINKEDIN_URL', label: 'LinkedIn', mark: 'in', color: '#0A66C2' },
  { platform: 'x', env: 'NEXT_PUBLIC_SOCIAL_X_URL', label: 'X', mark: '𝕏', color: '#111111' },
  { platform: 'tiktok', env: 'NEXT_PUBLIC_SOCIAL_TIKTOK_URL', label: 'TikTok', mark: '♪', color: '#111111' },
  { platform: 'youtube', env: 'NEXT_PUBLIC_SOCIAL_YOUTUBE_URL', label: 'YouTube', mark: '▶', color: '#FF0000' },
]

/** Live branding snapshot for the current process env. */
export function getEmailBrandConfig(): EmailBrandConfig {
  const support =
    trimEnv('NEXT_PUBLIC_SUPPORT_EMAIL') || 'support@cribstalk.com'

  const social: SocialLink[] = SOCIAL_ENV.flatMap((entry) => {
    const url = trimEnv(entry.env)
    if (!url) return []
    return [
      {
        platform: entry.platform,
        label: entry.label,
        url,
        mark: entry.mark,
        color: entry.color,
      },
    ]
  })

  return {
    productName: 'CribsTalk',
    tagline: SEO_SITE_TAGLINE,
    productDescription:
      'A global social platform to connect, communicate, share, and discover communities.',
    companyName: 'Allora Digital Group LLC',
    companyShortName: 'Allora Digital Group',
    companyWebsite: 'https://www.alloradigitalgroup.com',
    companyAboutUrl: 'https://www.alloradigitalgroup.com/about',
    supportEmail: support,
    contactEmail: support,
    privacyPath: '/privacy',
    termsPath: '/terms',
    notificationPrefsPath: '/profile?tab=notifications',
    helpPath: '/support',
    logoPath: '/assets/icons/icon-96x96.png',
    logoAlt: 'CribsTalk',
    castloom: {
      name: 'CastLooms',
      description:
        'Watch, stream, and share video — a video and live-streaming platform for creators, educators, and communities.',
      url: 'https://castlooms.com',
      // Official apple-touch icon (PNG); favicon.ico often breaks in Gmail/Outlook.
      logoUrl: 'https://castlooms.com/apple-touch-icon.png',
    },
    playStoreUrl: resolvePlayStoreUrl(),
    appStoreUrl: resolveAppStoreUrl(),
    social,
  }
}

export function emailLogoAbsoluteUrl(): string {
  return `${getEmailAssetBaseUrl()}${getEmailBrandConfig().logoPath}`
}
