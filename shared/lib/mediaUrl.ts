/**
 * Detect image vs video media URLs for posts/feed.
 * New videos are Bunny Stream HLS (`.m3u8`); older Storage MP4s still detect as video.
 */

const IMAGE_EXT_RE =
  /\.(jpg|jpeg|png|gif|webp|bmp|svg|jfif|avif|heic|heif)(\?|#|$)/i

const VIDEO_EXT_RE =
  /\.(mp4|webm|ogg|avi|mov|wmv|flv|mkv|m4v|m3u8)(\?|#|$)/i

const STREAM_VIDEO_PATH_RE =
  /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(playlist\.m3u8|play_\d+p\.mp4|original)(\?|#|$)/i

const STREAM_THUMB_PATH_RE =
  /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(thumbnail\.jpg|preview\.webp)(\?|#|$)/i

function getHostname(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

function getPathname(url: string): string {
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}

export function getBunnyStreamCdnHostname(): string {
  return (
    process.env.NEXT_PUBLIC_BUNNY_STREAM_CDN_URL ||
    'https://vz-7faea0db-ddc.b-cdn.net'
  )
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .toLowerCase()
}

export function isBunnyStreamHost(url: string): boolean {
  const host = getHostname(url)
  if (!host) return false
  if (host.includes('mediadelivery.net')) return true
  if (host === getBunnyStreamCdnHostname()) return true
  // Bunny Stream pull zones are typically vz-<id>.b-cdn.net (not Storage zones)
  return /^vz-[a-z0-9-]+\.b-cdn\.net$/i.test(host)
}

/** True when the URL is a Bunny Stream playback asset (not Storage Pull Zone). */
export function isBunnyStreamVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false
  const trimmed = url.trim()
  if (!trimmed) return false
  if (!isBunnyStreamHost(trimmed)) return false
  const path = getPathname(trimmed)
  if (STREAM_THUMB_PATH_RE.test(path)) return false
  if (/\.m3u8(\?|#|$)/i.test(trimmed)) return true
  return (
    STREAM_VIDEO_PATH_RE.test(path) ||
    /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i.test(path)
  )
}

export function isImageMediaUrl(url: string | null | undefined): boolean {
  if (!url) return false
  const trimmed = url.trim()
  if (!trimmed) return false
  if (STREAM_THUMB_PATH_RE.test(getPathname(trimmed))) return true
  if (IMAGE_EXT_RE.test(trimmed)) return true
  return false
}

export function isVideoMediaUrl(url: string | null | undefined): boolean {
  if (!url) return false
  const trimmed = url.trim()
  if (!trimmed) return false
  if (isImageMediaUrl(trimmed)) return false
  if (VIDEO_EXT_RE.test(trimmed)) return true
  if (STREAM_VIDEO_PATH_RE.test(getPathname(trimmed))) return true
  if (isBunnyStreamHost(trimmed) && /\/[0-9a-f-]{36}\//i.test(getPathname(trimmed))) {
    // Stream asset that isn't a known image thumb → treat as video
    return !STREAM_THUMB_PATH_RE.test(getPathname(trimmed))
  }
  return false
}

/** Derive Bunny Stream thumbnail URL from a playlist / play_*.mp4 URL. */
export function getStreamThumbnailUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed) return null
  const match = getPathname(trimmed).match(
    /\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i
  )
  if (!match) return null
  try {
    const parsed = new URL(trimmed)
    return `${parsed.origin}/${match[1]}/thumbnail.jpg`
  } catch {
    return null
  }
}

/** Optional progressive MP4 fallback for a Stream HLS URL (after encoding). */
export function getStreamMp4FallbackUrl(
  url: string | null | undefined,
  resolution: '720p' | '480p' | '360p' = '720p'
): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!/\.m3u8(\?|#|$)/i.test(trimmed)) return null
  const match = getPathname(trimmed).match(
    /\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i
  )
  if (!match) return null
  try {
    const parsed = new URL(trimmed)
    return `${parsed.origin}/${match[1]}/play_${resolution}.mp4`
  } catch {
    return null
  }
}
