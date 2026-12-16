/**
 * Attach HLS (Bunny Stream playlist.m3u8) playback to an HTMLVideoElement.
 * Safari/iOS play HLS natively; Chromium/Firefox use hls.js.
 */

export function isHlsUrl(url: string | null | undefined): boolean {
  if (!url) return false
  return /\.m3u8(\?|$)/i.test(url.trim())
}

export function canPlayHlsNatively(video?: HTMLVideoElement | null): boolean {
  if (typeof document === 'undefined') return false
  const el = video || document.createElement('video')
  return el.canPlayType('application/vnd.apple.mpegurl') !== ''
}

export type AttachHlsPlaybackOptions = {
  autoPlay?: boolean
  onFatalError?: (error: unknown) => void
  networkRetryLimit?: number
}

/**
 * Bind `src` to `video`. Returns a cleanup function that destroys any hls.js instance.
 */
export function attachHlsPlayback(
  video: HTMLVideoElement,
  src: string,
  options: AttachHlsPlaybackOptions = {}
): () => void {
  let destroyed = false
  let hls: { destroy: () => void } | null = null

  const cleanup = () => {
    if (destroyed) return
    destroyed = true
    try {
      hls?.destroy()
    } catch {
      /* ignore */
    }
    hls = null
  }

  if (!src) {
    video.removeAttribute('src')
    video.load()
    return cleanup
  }

  if (!isHlsUrl(src) || canPlayHlsNatively(video)) {
    if (video.getAttribute('src') !== src) {
      video.src = src
    }
    if (options.autoPlay) {
      void video.play().catch(() => {})
    }
    return cleanup
  }

  void import('hls.js')
    .then((mod) => {
      if (destroyed) return
      const Hls = mod.default
      if (!Hls.isSupported()) {
        // Last resort: let the browser try the m3u8 directly.
        video.src = src
        return
      }

      const instance = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        startLevel: -1, // auto ABR
      })
      hls = instance
      let networkRetries = 0
      instance.attachMedia(video)
      instance.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (destroyed) return
        instance.loadSource(src)
      })
      instance.on(Hls.Events.MANIFEST_PARSED, () => {
        if (destroyed) return
        networkRetries = 0
        if (options.autoPlay) {
          void video.play().catch(() => {})
        }
      })
      instance.on(Hls.Events.ERROR, (_event, data) => {
        if (!data?.fatal || destroyed) return
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          // Bunny Stream playlists may 404 until encoding finishes; reload the manifest on retry.
          if (networkRetries < (options.networkRetryLimit ?? 12)) {
            networkRetries += 1
            window.setTimeout(() => {
              if (destroyed) return
              try {
                instance.stopLoad()
                instance.loadSource(src)
              } catch (error) {
                options.onFatalError?.(error)
              }
            }, Math.min(1000 * networkRetries, 5000))
            return
          }
          options.onFatalError?.(data)
          cleanup()
          return
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          try {
            instance.recoverMediaError()
          } catch (error) {
            options.onFatalError?.(error)
          }
          return
        }
        options.onFatalError?.(data)
        cleanup()
      })
    })
    .catch((error) => {
      options.onFatalError?.(error)
      if (!destroyed) video.src = src
    })

  return cleanup
}
