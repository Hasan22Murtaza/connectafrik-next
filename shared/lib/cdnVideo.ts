/**
 * Bunny Pull Zone progressive-MP4 playback helpers.
 *
 * Videos are served as progressive files (not HLS). Browsers already stream via
 * HTTP Range requests against the CDN. These helpers tune preload, retries, and
 * surface-specific defaults so Reels / Stories / Feed / chat start faster and
 * recover from transient network failures.
 */

export type CdnVideoSurface = 'reel' | 'story' | 'feed' | 'chat' | 'detail' | 'preview'

export type CdnVideoPreload = 'none' | 'metadata' | 'auto'

type NetworkInformationLike = {
  effectiveType?: string
  saveData?: boolean
}

function getNetworkInfo(): NetworkInformationLike | null {
  if (typeof navigator === 'undefined') return null
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection
  return conn ?? null
}

/** True when the connection looks constrained (2G/slow-2G or data saver). */
export function isConstrainedNetwork(): boolean {
  const conn = getNetworkInfo()
  if (!conn) return false
  if (conn.saveData) return true
  const type = (conn.effectiveType || '').toLowerCase()
  return type === 'slow-2g' || type === '2g'
}

/**
 * Pick a preload strategy for a given surface + active state.
 * Active / in-view media get more aggressive prefetch; offscreen and slow
 * networks stay on metadata to avoid burning bandwidth.
 */
export function resolveVideoPreload(
  surface: CdnVideoSurface,
  options?: { isActive?: boolean; preferAggressive?: boolean }
): CdnVideoPreload {
  const isActive = options?.isActive ?? false
  const constrained = isConstrainedNetwork()

  if (constrained && !isActive) return 'none'
  if (constrained) return 'metadata'

  switch (surface) {
    case 'reel':
      return isActive || options?.preferAggressive ? 'auto' : 'metadata'
    case 'story':
      return isActive ? 'auto' : 'metadata'
    case 'feed':
      return isActive ? 'auto' : 'metadata'
    case 'chat':
      return isActive ? 'auto' : 'metadata'
    case 'detail':
      return 'metadata'
    case 'preview':
      return 'metadata'
    default:
      return 'metadata'
  }
}

export const CDN_VIDEO_RETRY = {
  maxAttempts: 3,
  baseDelayMs: 400,
} as const

/** Soft-reload a <video> after a transient CDN / network error. */
export async function retryVideoLoad(
  video: HTMLVideoElement,
  options?: { maxAttempts?: number; baseDelayMs?: number }
): Promise<boolean> {
  const maxAttempts = options?.maxAttempts ?? CDN_VIDEO_RETRY.maxAttempts
  const baseDelayMs = options?.baseDelayMs ?? CDN_VIDEO_RETRY.baseDelayMs
  const src = video.currentSrc || video.src
  if (!src) return false

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await new Promise((r) => setTimeout(r, baseDelayMs * attempt))
    try {
      const resumeAt = Number.isFinite(video.currentTime) ? video.currentTime : 0
      video.load()
      if (resumeAt > 0.25) {
        const onMeta = () => {
          try {
            video.currentTime = resumeAt
          } catch {
            /* ignore seek errors */
          }
          video.removeEventListener('loadedmetadata', onMeta)
        }
        video.addEventListener('loadedmetadata', onMeta)
      }
      return true
    } catch {
      /* try again */
    }
  }
  return false
}

/**
 * Warm the browser / CDN cache for an upcoming video without attaching a
 * visible player. Uses a short-lived <link rel="prefetch"> when supported.
 */
export function prefetchCdnVideo(url: string): void {
  if (typeof document === 'undefined' || !url) return
  if (isConstrainedNetwork()) return

  let selectorSafe = url
  try {
    selectorSafe = CSS.escape(url)
  } catch {
    selectorSafe = url.replace(/"/g, '\\"')
  }

  const existing = document.querySelector(`link[data-cdn-prefetch="${selectorSafe}"]`)
  if (existing) return

  const link = document.createElement('link')
  link.rel = 'prefetch'
  link.as = 'video'
  link.href = url
  link.setAttribute('data-cdn-prefetch', url)
  document.head.appendChild(link)
}

/** Shared HTML attributes for progressive CDN MP4 playback. */
export function cdnVideoPlaybackAttrs(surface: CdnVideoSurface, isActive = false) {
  return {
    playsInline: true as const,
    preload: resolveVideoPreload(surface, { isActive }),
  }
}
