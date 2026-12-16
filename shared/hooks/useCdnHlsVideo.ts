'use client'

import { useEffect, type RefObject } from 'react'
import { attachHlsPlayback, isHlsUrl } from '@/shared/lib/cdnHls'

/**
 * Progressive MP4 uses the normal `src` attribute.
 * Bunny Stream HLS (`.m3u8`) is wired through hls.js where needed.
 */
export function useCdnHlsVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  src: string | null | undefined,
  options?: {
    autoPlay?: boolean
    enabled?: boolean
    onFatalError?: (error: unknown) => void
    networkRetryLimit?: number
  }
) {
  const enabled = options?.enabled !== false
  const autoPlay = options?.autoPlay === true

  useEffect(() => {
    const video = videoRef.current
    if (!video || !enabled || !src) return

    // Non-HLS: leave JSX `src` alone; only manage HLS attachments here.
    if (!isHlsUrl(src)) return

    return attachHlsPlayback(video, src, {
      autoPlay,
      onFatalError: options?.onFatalError,
      networkRetryLimit: options?.networkRetryLimit,
    })
  }, [videoRef, src, enabled, autoPlay, options?.onFatalError, options?.networkRetryLimit])
}
