'use client'

import React, { forwardRef, useImperativeHandle, useRef } from 'react'
import CdnVideoPlayer from '@/shared/components/ui/CdnVideoPlayer'
import type { CdnVideoPreload, CdnVideoSurface } from '@/shared/lib/cdnVideo'

export type StreamVideoProps = Omit<
  React.VideoHTMLAttributes<HTMLVideoElement>,
  'src' | 'poster' | 'preload'
> & {
  src: string
  poster?: string | null
  surface?: CdnVideoSurface
  preload?: CdnVideoPreload
  /** When true, skip attaching HLS (e.g. local blob: previews). */
  skipHls?: boolean
}

/**
 * CDN video via the shared Video.js media stack.
 * Pass `controls` for the full Video.js skin; omit it for muted thumbs / previews.
 */
const StreamVideo = forwardRef<HTMLVideoElement, StreamVideoProps>(function StreamVideo(
  {
    src,
    poster,
    surface = 'detail',
    preload,
    skipHls = false,
    autoPlay,
    muted,
    loop,
    className,
    controls,
    onPlay,
    onPause,
    onEnded,
    onError,
    onLoadedMetadata,
    'aria-label': ariaLabel,
  },
  ref
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  useImperativeHandle(ref, () => videoRef.current as HTMLVideoElement)

  const showSkin = Boolean(controls)

  return (
    <CdnVideoPlayer
      ref={videoRef}
      src={src}
      poster={poster}
      surface={surface}
      preload={preload}
      skipHls={skipHls}
      autoPlay={Boolean(autoPlay)}
      muted={Boolean(muted)}
      loop={Boolean(loop)}
      controls={showSkin}
      className={showSkin ? className : undefined}
      mediaClassName={showSkin ? undefined : className}
      aria-label={typeof ariaLabel === 'string' ? ariaLabel : undefined}
      onPlay={onPlay}
      onPause={onPause}
      onEnded={onEnded}
      onError={onError}
      onLoadedMetadata={onLoadedMetadata}
    />
  )
})

export default StreamVideo
