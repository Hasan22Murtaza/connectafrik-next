/**
 * Single source of truth for the public site URL used in canonicals, OG, sitemap, and robots.
 * Do not hardcode the production domain elsewhere.
 */
function stripTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value
}

export const SEO_SITE_NAME = 'CribsTalk'
/** Full slogan. */
export const SEO_SITE_TAGLINE = 'Where Every Voice Finds a Home'
/** Short slogan for tight UI (footer, email sign-off). */
export const SEO_SITE_TAGLINE_SHORT = 'Home for Every Voice'
export const SEO_DEFAULT_TITLE = `${SEO_SITE_NAME} | ${SEO_SITE_TAGLINE}`
export const SEO_DEFAULT_DESCRIPTION =
  'CribsTalk is where every voice finds a home - a social platform for connecting with people, sharing moments, and discovering communities.'

export const SEO_DEFAULT_OG_IMAGE_PATH = '/assets/images/hero.jpg'
export const SEO_LOGO_PATH = '/assets/android-chrome-512x512.png'

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  )
}

/** Google's max URLs per sitemap file. Chunk below this so we can add more files later. */
export const SITEMAP_CHUNK_SIZE = 10_000

export function getSeoSiteUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL?.trim(),
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
  ]

  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      const url = new URL(candidate)
      if (process.env.NODE_ENV === 'production' && isLoopbackHost(url.hostname)) continue
      return stripTrailingSlash(url.origin)
    } catch {
      continue
    }
  }

  return process.env.NODE_ENV === 'production'
    ? 'https://cribstalk.com'
    : 'http://localhost:3000'
}

export function getSeoMetadataBase(): URL {
  return new URL(`${getSeoSiteUrl()}/`)
}

export function getGoogleSiteVerification(): string | undefined {
  const value = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()
  return value || undefined
}

export function getTwitterSiteHandle(): string | undefined {
  const explicit = process.env.NEXT_PUBLIC_TWITTER_SITE?.trim()
  if (explicit) return explicit.startsWith('@') ? explicit : `@${explicit}`
  const xUrl = process.env.NEXT_PUBLIC_SOCIAL_X_URL?.trim()
  if (!xUrl) return undefined
  try {
    const handle = new URL(xUrl).pathname.split('/').filter(Boolean)[0]
    return handle ? `@${handle.replace(/^@/, '')}` : undefined
  } catch {
    return undefined
  }
}
