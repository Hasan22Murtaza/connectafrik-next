'use client'

import { useCallback, useEffect, useRef, useState, type Ref } from 'react'
import Link from 'next/link'
import { Eye, Heart, Video } from '@/shared/icons'
import { Reel } from '@/shared/types/reels'
import { isHlsUrl } from '@/shared/lib/cdnHls'
import { useCdnHlsVideo } from '@/shared/hooks/useCdnHlsVideo'
import {
  getStreamThumbnailUrl,
  isBunnyStreamVideoUrl,
} from '@/shared/lib/mediaUrl'

/** Preview speed on explore/list grids (faster than real-time). */
const PREVIEW_PLAYBACK_RATE = 1.75

function formatShortCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(num)
}

const TILE_ASPECTS = [
  'aspect-[9/16]',
  'aspect-[4/5]',
  'aspect-square',
  'aspect-[3/4]',
  'aspect-[9/14]',
  'aspect-[5/6]',
] as const

type Props = {
  reel: Reel
  index?: number
  href?: string
  onClick?: () => void
  className?: string
}

export function ReelCard({ reel, index = 0, href, onClick, className = '' }: Props) {
  const aspect = TILE_ASPECTS[index % TILE_ASPECTS.length]
  const cardRef = useRef<HTMLElement | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [loadVideo, setLoadVideo] = useState(false)
  const [hovering, setHovering] = useState(false)
  const streamUrl = isBunnyStreamVideoUrl(reel.video_url) ? reel.video_url : null
  const hasVideo = Boolean(streamUrl)
  const poster =
    reel.thumbnail_url ||
    (streamUrl ? getStreamThumbnailUrl(streamUrl) : null) ||
    undefined

  useCdnHlsVideo(videoRef, loadVideo ? streamUrl : null, {
    enabled: loadVideo && Boolean(streamUrl),
    autoPlay: hovering,
  })


  // Prefetch video element when near viewport so hover can start quickly
  useEffect(() => {
    const el = cardRef.current
    if (!el || !hasVideo) return

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry?.isIntersecting) setLoadVideo(true)
      },
      { threshold: 0.2, rootMargin: '160px 0px' }
    )

    io.observe(el)
    return () => io.disconnect()
  }, [hasVideo, reel.id])

  useEffect(() => {
    const v = videoRef.current
    if (!v || !loadVideo) return

    v.muted = true
    v.defaultMuted = true
    v.playsInline = true
    v.loop = true
    v.playbackRate = PREVIEW_PLAYBACK_RATE
    v.defaultPlaybackRate = PREVIEW_PLAYBACK_RATE

    const applyRate = () => {
      if (v.playbackRate !== PREVIEW_PLAYBACK_RATE) {
        v.playbackRate = PREVIEW_PLAYBACK_RATE
      }
    }

    const tryPlay = () => {
      applyRate()
      void v.play().catch(() => {})
    }

    if (hovering) {
      if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) tryPlay()
      else v.addEventListener('canplay', tryPlay, { once: true })
      v.addEventListener('playing', applyRate)
      v.addEventListener('ratechange', applyRate)
    } else {
      v.pause()
      try {
        v.currentTime = 0
      } catch {
        /* ignore seek errors before metadata */
      }
    }

    return () => {
      v.removeEventListener('canplay', tryPlay)
      v.removeEventListener('playing', applyRate)
      v.removeEventListener('ratechange', applyRate)
    }
  }, [hovering, loadVideo, streamUrl])

  const onEnter = useCallback(() => {
    if (!hasVideo) return
    setLoadVideo(true)
    setHovering(true)
  }, [hasVideo])

  const onLeave = useCallback(() => {
    setHovering(false)
  }, [])

  const media = hasVideo && loadVideo && streamUrl ? (
    <video
      ref={videoRef}
      src={isHlsUrl(streamUrl) ? undefined : streamUrl}
      poster={poster}
      className="h-full w-full object-cover transition duration-300"
      muted
      loop
      playsInline
      preload="metadata"
      disablePictureInPicture
      disableRemotePlayback
    />
  ) : poster ? (
    // eslint-disable-next-line @next/next/no-img-element -- Stream / CDN thumbs
    <img
      src={poster}
      alt=""
      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
      loading="lazy"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-neutral-800 to-neutral-950 text-white/35">
      <Video className="h-10 w-10" />
    </div>
  )

  const inner = (
    <>
      {media}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
      <div className="absolute bottom-2 left-2 flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow-sm sm:text-xs">
        <Eye className="h-3 w-3" strokeWidth={2} aria-hidden />
        <span className="tabular-nums">{formatShortCount(reel.views_count ?? 0)}</span>
      </div>
      <div className="absolute bottom-2 right-2 flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow-sm sm:text-xs">
        <Heart className="h-3 w-3" strokeWidth={2} aria-hidden />
        <span className="tabular-nums">{formatShortCount(reel.likes_count)}</span>
      </div>
    </>
  )

  const baseClass = `group relative isolate ${aspect} w-full overflow-hidden rounded-xl bg-neutral-900 text-left shadow-sm ring-1 ring-white/5 transition hover:ring-[color-mix(in_srgb,var(--african-orange)_55%,transparent)] ${className}`

  if (href) {
    return (
      <Link
        ref={cardRef as Ref<HTMLAnchorElement>}
        href={href}
        scroll={false}
        className={baseClass}
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
        onFocus={onEnter}
        onBlur={onLeave}
      >
        {inner}
      </Link>
    )
  }

  return (
    <button
      ref={cardRef as Ref<HTMLButtonElement>}
      type="button"
      onClick={onClick}
      className={baseClass}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
    >
      {inner}
    </button>
  )
}
