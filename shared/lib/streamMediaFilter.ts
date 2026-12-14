/**
 * Server/client-safe helpers to keep Storage images + Bunny Stream videos only.
 * Kept separate from mediaUrl.ts to avoid Turbopack partial-eval / circular import issues.
 */

import {
  isBunnyStreamVideoUrl,
  isVideoMediaUrl,
} from '@/shared/lib/mediaUrl'

/**
 * Keep images (Storage) and Bunny Stream videos; drop Storage progressive video URLs.
 */
export function filterToStreamVideosOnly(
  urls: (string | null | undefined)[] | null | undefined
): string[] {
  if (!urls?.length) return []
  const out: string[] = []
  for (const raw of urls) {
    if (typeof raw !== 'string') continue
    const url = raw.trim()
    if (!url) continue
    if (isVideoMediaUrl(url) && !isBunnyStreamVideoUrl(url)) continue
    out.push(url)
  }
  return out
}

/** True for non-video media, or for Bunny Stream video URLs. */
export function isAllowedMediaUrl(url: string | null | undefined): boolean {
  if (!url) return false
  const trimmed = url.trim()
  if (!trimmed) return false
  if (isVideoMediaUrl(trimmed)) return isBunnyStreamVideoUrl(trimmed)
  return true
}
