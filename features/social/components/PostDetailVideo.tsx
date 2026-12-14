'use client'

import React, { useRef, useState } from 'react'
import CdnVideoPlayer from '@/shared/components/ui/CdnVideoPlayer'
import { retryVideoLoad } from '@/shared/lib/cdnVideo'
import {
  getStreamMp4FallbackUrl,
  getStreamThumbnailUrl,
  isBunnyStreamVideoUrl,
} from '@/shared/lib/mediaUrl'

interface PostDetailVideoProps {
  src: string
  altIndex: number
  /** Fill the parent pane (theater / split view). */
  fill?: boolean
}

/** Post-detail / theater video powered by the shared Video.js player. */
export const PostDetailVideo: React.FC<PostDetailVideoProps> = ({ src, altIndex, fill = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const retryRef = useRef(0)
  const streamSrc = isBunnyStreamVideoUrl(src) ? src : null
  const [playbackSrc, setPlaybackSrc] = useState(streamSrc || src)
  const poster = getStreamThumbnailUrl(streamSrc) || undefined

  if (!streamSrc) {
    return (
      <div
        className={
          fill
            ? 'flex h-full w-full items-center justify-center text-sm text-neutral-500'
            : 'flex min-h-[200px] w-full items-center justify-center rounded-lg text-sm text-neutral-500'
        }
        aria-label={`Post video ${altIndex + 1} unavailable`}
      >
        Video unavailable
      </div>
    )
  }

  return (
    <CdnVideoPlayer
      ref={videoRef}
      src={playbackSrc}
      poster={poster}
      fill={fill}
      controls
      surface="detail"
      aria-label={`Post video ${altIndex + 1}`}
      onError={() => {
        const target = videoRef.current
        if (!target) return
        if (retryRef.current < 2) {
          retryRef.current += 1
          void retryVideoLoad(target, { maxAttempts: 1 })
          return
        }
        const mp4 = getStreamMp4FallbackUrl(src)
        if (mp4 && playbackSrc !== mp4) {
          setPlaybackSrc(mp4)
        }
      }}
    />
  )
}
