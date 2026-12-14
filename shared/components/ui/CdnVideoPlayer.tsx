'use client'

import React, {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
} from 'react'
import { VideoPlayer, VideoSkin, Video } from '@videojs/react/video'
import { HlsJsVideo } from '@videojs/react/media/hlsjs-video'
import '@videojs/react/video/skin.css'
import { isHlsUrl } from '@/shared/lib/cdnHls'
import { getStreamThumbnailUrl } from '@/shared/lib/mediaUrl'
import {
  resolveVideoPreload,
  type CdnVideoPreload,
  type CdnVideoSurface,
} from '@/shared/lib/cdnVideo'

type MediaEventHandler = (event: SyntheticEvent<HTMLVideoElement>) => void

export type CdnVideoPlayerProps = {
  src: string
  poster?: string | null
  className?: string
  /** Classes applied to the underlying media element. */
  mediaClassName?: string
  style?: CSSProperties
  autoPlay?: boolean
  muted?: boolean
  loop?: boolean
  playsInline?: boolean
  preload?: CdnVideoPreload
  surface?: CdnVideoSurface
  /**
   * When true, renders the Video.js default skin (post detail, chat, groups).
   * When false, renders media only (feed autoplay, muted thumbs).
   */
  controls?: boolean
  /** Stretch to fill the parent (theater / lightbox). */
  fill?: boolean
  /** Skip HLS adapter (local blob/data previews). */
  skipHls?: boolean
  /** Hide download / PiP affordances where the host UI restricts actions. */
  restrictActions?: boolean
  fallback?: ReactNode
  'aria-label'?: string
  onPlay?: MediaEventHandler
  onPause?: MediaEventHandler
  onEnded?: MediaEventHandler
  onError?: MediaEventHandler
  onLoadedMetadata?: MediaEventHandler
}

function resolvePoster(src: string, poster: string | null | undefined, isBlob: boolean) {
  if (poster) return poster
  if (isBlob) return undefined
  return getStreamThumbnailUrl(src) || undefined
}

type MediaElementProps = {
  videoRef: React.RefObject<HTMLVideoElement | null>
  src: string
  useHls: boolean
  poster?: string
  autoPlay: boolean
  muted: boolean
  loop: boolean
  playsInline: boolean
  preload: CdnVideoPreload
  className?: string
  ariaLabel?: string
  fallback?: ReactNode
  restrictActions: boolean
  onPlay?: MediaEventHandler
  onPause?: MediaEventHandler
  onEnded?: MediaEventHandler
  onError?: MediaEventHandler
  onLoadedMetadata?: MediaEventHandler
}

function MediaElement({
  videoRef,
  src,
  useHls,
  poster,
  autoPlay,
  muted,
  loop,
  playsInline,
  preload,
  className,
  ariaLabel,
  fallback,
  restrictActions,
  onPlay,
  onPause,
  onEnded,
  onError,
  onLoadedMetadata,
}: MediaElementProps) {
  const shared = {
    ref: videoRef,
    src,
    poster,
    autoPlay,
    muted,
    loop,
    playsInline,
    preload,
    className,
    'aria-label': ariaLabel,
    fallback,
    onPlay,
    onPause,
    onEnded,
    onError,
    onLoadedMetadata,
    controlsList: restrictActions ? ('nodownload noplaybackrate noremoteplayback' as const) : undefined,
    disablePictureInPicture: restrictActions || undefined,
    onContextMenu: restrictActions
      ? (event: SyntheticEvent) => {
          event.preventDefault()
        }
      : undefined,
  }

  if (useHls) {
    return <HlsJsVideo key={`hls-${src}`} {...shared} />
  }
  return <Video key={`file-${src}`} {...shared} />
}

/**
 * Shared Video.js player for Bunny Stream HLS / progressive MP4.
 * Use on post view, feed, chat, groups, and galleries — not reels.
 */
const CdnVideoPlayer = forwardRef<HTMLVideoElement, CdnVideoPlayerProps>(
  function CdnVideoPlayer(
    {
      src,
      poster,
      className,
      mediaClassName,
      style,
      autoPlay = false,
      muted = false,
      loop = false,
      playsInline = true,
      preload,
      surface = 'detail',
      controls = true,
      fill = false,
      skipHls = false,
      restrictActions = false,
      fallback = null,
      'aria-label': ariaLabel,
      onPlay,
      onPause,
      onEnded,
      onError,
      onLoadedMetadata,
    },
    ref
  ) {
    const videoRef = useRef<HTMLVideoElement>(null)
    useImperativeHandle(ref, () => videoRef.current as HTMLVideoElement)

    const isBlob = src.startsWith('blob:') || src.startsWith('data:')
    const useHls = !skipHls && !isBlob && isHlsUrl(src)
    const resolvedPoster = resolvePoster(src, poster, isBlob)
    const resolvedPreload =
      preload ?? resolveVideoPreload(surface, { isActive: Boolean(autoPlay) })
    const resolvedMediaClassName =
      mediaClassName ?? 'h-full w-full object-contain'

    const media = (
      <MediaElement
        videoRef={videoRef}
        src={src}
        useHls={useHls}
        poster={resolvedPoster}
        autoPlay={autoPlay}
        muted={muted}
        loop={loop}
        playsInline={playsInline}
        preload={resolvedPreload}
        className={resolvedMediaClassName}
        ariaLabel={ariaLabel}
        fallback={fallback}
        restrictActions={restrictActions}
        onPlay={onPlay}
        onPause={onPause}
        onEnded={onEnded}
        onError={onError}
        onLoadedMetadata={onLoadedMetadata}
      />
    )

    const skinStyle = useMemo<CSSProperties>(() => {
      if (fill) {
        return {
          width: '100%',
          height: '100%',
          '--media-object-fit': 'contain',
          ...style,
        } as CSSProperties
      }
      return {
        width: '100%',
        aspectRatio: '16 / 9',
        maxHeight: 'min(80dvh, 720px)',
        '--media-object-fit': 'contain',
        ...style,
      } as CSSProperties
    }, [fill, style])

    if (!controls) {
      if (!className && !style) return media
      return (
        <div className={className} style={style}>
          {media}
        </div>
      )
    }

    return (
      <div
        className={
          fill
            ? `relative h-full w-full ${className ?? ''}`
            : `relative w-full overflow-hidden rounded-lg ${className ?? ''}`
        }
        onClick={(event) => event.stopPropagation()}
      >
        <VideoPlayer>
          <VideoSkin style={skinStyle}>{media}</VideoSkin>
        </VideoPlayer>
      </div>
    )
  }
)

export default CdnVideoPlayer
