import {
  absoluteUrl,
  clipText,
  pickAllMeta,
  pickLinkHref,
  pickMeta,
  pickMetaNumber,
  pickTitleTag,
} from './html'
import { pickBestPreviewImage, type PreviewImageCandidate } from './images'
import {
  detectPlatform,
  extractYouTubeVideoId,
  oEmbedEndpoint,
  platformLabel,
  youtubeThumbnail,
} from './platforms'
import {
  clearInflightPreview,
  getCachedPreview,
  getInflightPreview,
  setCachedPreview,
  setInflightPreview,
} from './cache'
import { isPreviewAllowedByRobots } from './robots'
import {
  assertSafePreviewUrl,
  isSafeHttpUrl,
  parsePreviewUrl,
  UnsafeUrlError,
} from './ssrf'
import { previewUrlKey } from '@/shared/utils/linkPreview'
import type { LinkPreviewData } from './types'

const PREVIEW_TIMEOUT_MS = 7_000
const MAX_HTML_BYTES = 512_000
const MAX_JSON_BYTES = 64_000
const MAX_REDIRECTS = 4
const PREVIEW_UA =
  'Mozilla/5.0 (compatible; CribsTalkLinkPreview/1.1; +https://cribstalk.com) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
const CRAWLER_UA = 'facebookexternalhit/1.1 (+https://cribstalk.com)'

type OEmbedPayload = {
  title?: string
  author_name?: string
  provider_name?: string
  thumbnail_url?: string
  thumbnail_width?: number
  thumbnail_height?: number
  type?: string
}

function domainOf(url: URL): string {
  return url.hostname.replace(/^www\./i, '')
}

function fallbackPreview(url: URL, extra?: Partial<LinkPreviewData>): LinkPreviewData {
  const platform = detectPlatform(url)
  return {
    url: url.toString(),
    canonicalUrl: extra?.canonicalUrl ?? url.toString(),
    title: extra?.title ?? null,
    description: extra?.description ?? null,
    image: extra?.image ?? null,
    favicon: extra?.favicon ?? absoluteUrl(url.origin, '/favicon.ico'),
    siteName: extra?.siteName ?? platformLabel(platform, domainOf(url)),
    domain: domainOf(url),
    type: extra?.type ?? null,
    platform: platform === 'website' ? extra?.platform ?? null : platform,
  }
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length') || '')
  if (Number.isFinite(declared) && declared > maxBytes * 4) {
    throw new Error('Response too large')
  }

  if (!response.body) {
    const buf = await response.arrayBuffer()
    const slice = buf.byteLength > maxBytes ? buf.slice(0, maxBytes) : buf
    return new TextDecoder('utf-8', { fatal: false }).decode(slice)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    received += value.byteLength
    if (received > maxBytes) {
      chunks.push(value.slice(0, Math.max(0, maxBytes - (received - value.byteLength))))
      try {
        await reader.cancel()
      } catch {
        /* ignore */
      }
      break
    }
    chunks.push(value)
  }

  const merged = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged)
}

async function fetchWithSafeRedirects(
  startUrl: URL,
  options: { accept: string; userAgent: string; maxBytes: number }
): Promise<{ finalUrl: URL; body: string; contentType: string; ok: boolean; status: number }> {
  let current = startUrl

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertSafePreviewUrl(current)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PREVIEW_TIMEOUT_MS)
    try {
      const response = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': options.userAgent,
          Accept: options.accept,
          'Accept-Language': 'en-US,en;q=0.8',
        },
      })

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (!location) throw new Error('Redirect missing location')
        const next = new URL(location, current)
        current = parsePreviewUrl(next.toString())
        continue
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase()
      const body = await readLimitedBody(response, options.maxBytes)
      return {
        finalUrl: current,
        body,
        contentType,
        ok: response.ok,
        status: response.status,
      }
    } finally {
      clearTimeout(timer)
    }
  }

  throw new Error('Too many redirects')
}

function safeMediaUrl(base: string, value: string | null): string | null {
  const absolute = absoluteUrl(base, value)
  if (!absolute || !isSafeHttpUrl(absolute)) return null
  return absolute
}

async function fetchOEmbed(pageUrl: URL): Promise<Partial<LinkPreviewData> | null> {
  const platform = detectPlatform(pageUrl)
  const endpoint = oEmbedEndpoint(platform, pageUrl.toString())
  if (!endpoint) return null

  try {
    const result = await fetchWithSafeRedirects(parsePreviewUrl(endpoint), {
      accept: 'application/json',
      userAgent: PREVIEW_UA,
      maxBytes: MAX_JSON_BYTES,
    })
    if (!result.ok) return null
    const payload = JSON.parse(result.body) as OEmbedPayload
    return {
      title: clipText(payload.title, 200),
      siteName: clipText(payload.provider_name || payload.author_name || platformLabel(platform), 80),
      image: safeMediaUrl(pageUrl.toString(), payload.thumbnail_url || null),
      type: payload.type || (platform === 'youtube' || platform === 'tiktok' || platform === 'vimeo' ? 'video' : null),
      platform,
    }
  } catch {
    return null
  }
}

function collectHtmlImages(pageUrl: URL, html: string): PreviewImageCandidate[] {
  const ogWidth = pickMetaNumber(html, ['og:image:width'])
  const ogHeight = pickMetaNumber(html, ['og:image:height'])
  const candidates: PreviewImageCandidate[] = []
  for (const value of pickAllMeta(html, ['og:image:secure_url', 'og:image:url', 'og:image'])) {
    const url = safeMediaUrl(pageUrl.toString(), value)
    if (url) candidates.push({ url, width: ogWidth, height: ogHeight, source: 'og' })
  }
  for (const value of pickAllMeta(html, ['twitter:image', 'twitter:image:src'])) {
    const url = safeMediaUrl(pageUrl.toString(), value)
    if (url) candidates.push({ url, source: 'twitter' })
  }
  const imageSrc = safeMediaUrl(pageUrl.toString(), pickLinkHref(html, ['image_src']))
  if (imageSrc) candidates.push({ url: imageSrc, source: 'html' })
  return candidates
}

function parseHtmlPreview(pageUrl: URL, html: string): LinkPreviewData {
  const platform = detectPlatform(pageUrl)
  const title =
    pickMeta(html, ['og:title', 'twitter:title', 'title']) ||
    pickTitleTag(html)
  const description = pickMeta(html, ['og:description', 'twitter:description', 'description'])
  const image = pickBestPreviewImage(collectHtmlImages(pageUrl, html))
  const favicon = safeMediaUrl(
    pageUrl.toString(),
    pickLinkHref(html, ['icon', 'shortcut icon', 'apple-touch-icon']) || '/favicon.ico'
  )
  const canonical = safeMediaUrl(
    pageUrl.toString(),
    pickLinkHref(html, ['canonical']) || pickMeta(html, ['og:url'])
  )
  const siteName = pickMeta(html, ['og:site_name', 'application-name', 'twitter:site'])
  const type = pickMeta(html, ['og:type'])

  return fallbackPreview(pageUrl, {
    canonicalUrl: canonical,
    title: clipText(title, 200),
    description: clipText(description, 300),
    image,
    favicon,
    siteName: clipText(siteName, 80) || platformLabel(platform, domainOf(pageUrl)),
    type,
    platform: platform === 'website' ? null : platform,
  })
}

async function fetchHtmlPreview(pageUrl: URL): Promise<LinkPreviewData> {
  const allowed = await isPreviewAllowedByRobots(pageUrl)
  if (!allowed) return fallbackPreview(pageUrl)

  const attempts = [CRAWLER_UA, PREVIEW_UA]
  let lastError: unknown = null

  for (const userAgent of attempts) {
    try {
      const result = await fetchWithSafeRedirects(pageUrl, {
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        userAgent,
        maxBytes: MAX_HTML_BYTES,
      })
      if (!result.ok) continue
      if (result.contentType && !/html|xml|text\/plain/.test(result.contentType) && result.contentType !== '') {
        continue
      }
      const parsed = parseHtmlPreview(result.finalUrl, result.body)
      if (parsed.title || parsed.image || parsed.description) return parsed
      lastError = parsed
    } catch (error) {
      lastError = error
    }
  }

  if (lastError && typeof lastError === 'object' && lastError !== null && 'url' in lastError) {
    return lastError as LinkPreviewData
  }
  return fallbackPreview(pageUrl)
}

function mergePreview(base: LinkPreviewData, extra: Partial<LinkPreviewData> | null): LinkPreviewData {
  if (!extra) return base
  return {
    ...base,
    title: extra.title || base.title,
    description: extra.description || base.description,
    image: extra.image || base.image,
    siteName: extra.siteName || base.siteName,
    type: extra.type || base.type,
    platform: extra.platform || base.platform,
  }
}

async function resolvePreview(rawUrl: string): Promise<LinkPreviewData> {
  const parsed = await assertSafePreviewUrl(rawUrl)
  const platform = detectPlatform(parsed)
  const youtubeId = platform === 'youtube' ? extractYouTubeVideoId(parsed) : null

  const [oembed, html] = await Promise.all([
    fetchOEmbed(parsed),
    fetchHtmlPreview(parsed).catch(() => fallbackPreview(parsed)),
  ])

  let preview = mergePreview(html, oembed)
  if (oembed?.image) {
    preview.image = pickBestPreviewImage([
      { url: oembed.image, source: 'oembed' },
      ...(preview.image && preview.image !== oembed.image ? [{ url: preview.image, source: 'og' as const }] : []),
    ]) || preview.image
  }
  if (youtubeId) {
    preview = {
      ...preview,
      image:
        pickBestPreviewImage([
          { url: `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`, width: 1280, height: 720, source: 'platform' },
          { url: youtubeThumbnail(youtubeId), width: 480, height: 360, source: 'platform' },
          ...(preview.image ? [{ url: preview.image, source: 'og' as const }] : []),
        ]) || youtubeThumbnail(youtubeId),
      siteName: preview.siteName || 'YouTube',
      type: preview.type || 'video',
      platform: 'youtube',
    }
  }
  if (!preview.favicon) {
    preview.favicon = absoluteUrl(parsed.origin, '/favicon.ico')
  }
  preview.url = parsed.toString()
  preview.domain = domainOf(parsed)
  return preview
}

function cacheKeysFor(url: string, preview?: LinkPreviewData | null): string[] {
  const keys = [previewUrlKey(url), url]
  if (preview?.canonicalUrl) keys.push(previewUrlKey(preview.canonicalUrl), preview.canonicalUrl)
  return [...new Set(keys.filter(Boolean))]
}

export async function peekLinkPreviewCache(rawUrl: string): Promise<LinkPreviewData | null> {
  try {
    const parsed = parsePreviewUrl(rawUrl)
    for (const key of cacheKeysFor(parsed.toString())) {
      const memory = getCachedPreview(key)
      if (memory) return memory
    }
    return null
  } catch {
    return null
  }
}

export async function getLinkPreview(rawUrl: string): Promise<LinkPreviewData> {
  const parsed = parsePreviewUrl(rawUrl)
  const cacheKey = previewUrlKey(parsed.toString())

  const cached = getCachedPreview(cacheKey) || getCachedPreview(parsed.toString())
  if (cached) return cached

  const pending = getInflightPreview(cacheKey)
  if (pending) return pending

  const promise = (async () => {
    try {
      const preview = await resolvePreview(parsed.toString())
      const failed = !preview.title && !preview.image && !preview.description
      for (const key of cacheKeysFor(parsed.toString(), preview)) setCachedPreview(key, preview, failed)
      return preview
    } catch (error) {
      if (error instanceof UnsafeUrlError && error.message !== 'Could not resolve host') {
        throw error
      }
      const fallback = fallbackPreview(parsed)
      for (const key of cacheKeysFor(parsed.toString(), fallback)) setCachedPreview(key, fallback, true)
      return fallback
    }
  })().finally(() => {
    clearInflightPreview(cacheKey)
  })

  setInflightPreview(cacheKey, promise)
  return promise
}

export { UnsafeUrlError }
