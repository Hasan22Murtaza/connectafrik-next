'use client'

import { useEffect, useRef, type RefObject } from 'react'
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
  const networkRetryLimit = options?.networkRetryLimit
  const onFatalErrorRef = useRef(options?.onFatalError)
  onFatalErrorRef.current = options?.onFatalError

  useEffect(() => {
    const video = videoRef.current
    if (!video || !enabled || !src) return

    // Non-HLS: leave JSX `src` alone; only manage HLS attachments here.
    if (!isHlsUrl(src)) return

    return attachHlsPlayback(video, src, {
      autoPlay,
      onFatalError: (error) => onFatalErrorRef.current?.(error),
      networkRetryLimit,
    })
  }, [videoRef, src, enabled, autoPlay, networkRetryLimit])
}
