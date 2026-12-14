'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from '@/shared/icons'
import CdnVideoPlayer from '@/shared/components/ui/CdnVideoPlayer'
import { useFeedVideoAutoplay } from '@/features/social/context/FeedVideoAutoplayContext'
import { resolveVideoPreload, retryVideoLoad } from '@/shared/lib/cdnVideo'
import {
  getStreamMp4FallbackUrl,
  getStreamThumbnailUrl,
  isBunnyStreamVideoUrl,
} from '@/shared/lib/mediaUrl'

type FeedPostVideoLayout = 'single' | 'grid'

interface FeedPostVideoProps {
  id: string
  src: string
  layout: FeedPostVideoLayout
  altIndex: number
}

export const FeedPostVideo: React.FC<FeedPostVideoProps> = ({
  id,
  src,
  layout,
  altIndex,
}) => {
  const autoplay = useFeedVideoAutoplay()
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const retryRef = useRef(0)
  const [isMuted, setIsMuted] = useState(true)
  const [isActive, setIsActive] = useState(false)
  const [mediaEpoch, setMediaEpoch] = useState(0)
  const streamSrc = isBunnyStreamVideoUrl(src) ? src : null
  const [playbackSrc, setPlaybackSrc] = useState(streamSrc || src)
  const [failed, setFailed] = useState(!streamSrc)
  const poster = getStreamThumbnailUrl(streamSrc) || undefined

  useEffect(() => {
    const next = isBunnyStreamVideoUrl(src) ? src : null
    setPlaybackSrc(next || src)
    setFailed(!next)
    retryRef.current = 0
  }, [src])

  useEffect(() => {
    const video = videoRef.current
    const container = containerRef.current
    if (!video || !container || !autoplay) return
    return autoplay.registerVideo(id, video, container)
  }, [autoplay, id, playbackSrc, failed, mediaEpoch])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onPlay = () => setIsActive(true)
    const onPause = () => setIsActive(false)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    return () => {
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
    }
  }, [playbackSrc, failed, mediaEpoch])

  const handleFatalHls = useCallback(() => {
    const mp4 = getStreamMp4FallbackUrl(src)
    if (mp4 && playbackSrc !== mp4) {
      setPlaybackSrc(mp4)
      return
    }
    setFailed(true)
  }, [src, playbackSrc])

  const toggleMute = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      const video = videoRef.current
      if (!video) return
      const nextMuted = !video.muted
      video.muted = nextMuted
      setIsMuted(nextMuted)
      autoplay?.setUserUnmuted(id, !nextMuted)
    },
    [autoplay, id]
  )

  const videoClassName =
    layout === 'grid'
      ? 'absolute inset-0 h-full w-full object-cover pointer-events-none'
      : 'block w-full h-auto max-h-[min(70dvh,560px)] object-contain pointer-events-none'

  const wrapperClassName =
    layout === 'grid'
      ? 'relative h-full w-full min-h-0 cursor-pointer'
      : 'relative w-full cursor-pointer'

  return (
    <div ref={containerRef} className={wrapperClassName}>
      {failed ? (
        <div
          className={`${videoClassName} flex items-center justify-center bg-cover bg-center text-sm text-white/80`}
          style={poster ? { backgroundImage: `url(${poster})` } : undefined}
          aria-label={`Post video ${altIndex + 1} unavailable`}
        >
          <span className="rounded bg-black/60 px-3 py-1.5 backdrop-blur-sm">
            Video is processing…
          </span>
        </div>
      ) : (
        <CdnVideoPlayer
          ref={videoRef}
          src={playbackSrc}
          poster={poster}
          controls={false}
          muted={isMuted}
          loop
          surface="feed"
          preload={resolveVideoPreload('feed', { isActive })}
          mediaClassName={videoClassName}
          aria-label={`Post video ${altIndex + 1}`}
          onLoadedMetadata={() => setMediaEpoch((n) => n + 1)}
          onError={() => {
            const target = videoRef.current
            if (!target) return
            if (retryRef.current < 2) {
              retryRef.current += 1
              window.setTimeout(() => {
                void retryVideoLoad(target, { maxAttempts: 1 })
              }, 800 * retryRef.current)
              return
            }
            handleFatalHls()
          }}
        />
      )}
      <button
        type="button"
        onClick={toggleMute}
        className="absolute bottom-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/70"
        aria-label={isMuted ? 'Unmute video' : 'Mute video'}
      >
        {isMuted ? (
          <VolumeX className="h-4 w-4" aria-hidden />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden />
        )}
      </button>
    </div>
  )
}
