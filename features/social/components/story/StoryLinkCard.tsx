'use client'

import React, { useState } from 'react'
import { ExternalLink, Link2 } from '@/shared/icons'
import type { LinkPreviewData } from './storyLinkUtils'
import { inferLinkLabel } from './storyLinkUtils'
import { isVideoPreview, looksLikeUrl, platformDisplayName } from '@/shared/utils/linkPreview'

interface StoryLinkCardProps {
  url: string
  domain: string
  fallbackTitle?: string
  fallbackAuthor?: string
  fallbackImage?: string
  preview?: LinkPreviewData | null
  loading?: boolean
  onOpen: () => void
}

const StoryLinkCard: React.FC<StoryLinkCardProps> = ({
  url,
  domain,
  fallbackTitle = '',
  fallbackAuthor = '',
  preview,
  loading = false,
  onOpen,
}) => {
  const [imageFailed, setImageFailed] = useState(false)
  const previewTitle = preview?.title?.trim() || ''
  const safeFallback = fallbackTitle.trim() && !looksLikeUrl(fallbackTitle) ? fallbackTitle.trim() : ''
  const title =
    (previewTitle && !looksLikeUrl(previewTitle) ? previewTitle : '') ||
    safeFallback ||
    domain
  const siteName = platformDisplayName({
    platform: preview?.platform,
    siteName: preview?.siteName ?? null,
    domain,
    url,
  })
  const author = preview?.siteName?.trim() || fallbackAuthor.trim() || siteName
  const image = !imageFailed ? preview?.image || '' : ''
  const description = preview?.description?.trim() || ''
  const label = inferLinkLabel(url, preview?.type)
  const meta = [author, domain].filter(Boolean).join(' · ')

  return (
    <div className="relative z-20 flex w-full max-w-[min(420px,92vw)] flex-col items-center gap-4 px-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onOpen()
        }}
        className="w-full overflow-hidden rounded-[24px] text-left shadow-2xl ring-1 ring-black/20 transition active:scale-[0.99]"
      >
        <div className="relative flex aspect-[1.91/1] min-h-[160px] items-center justify-center bg-[#1f1f1f] sm:min-h-[190px]">
          {loading && !image ? (
            <div className="h-full w-full animate-pulse bg-white/10" />
          ) : image ? (
            <img
              src={image}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white/10 text-3xl font-semibold text-white/80">
              {domain.charAt(0).toUpperCase()}
            </div>
          )}
          {isVideoPreview(preview) && image ? (
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-lg text-white shadow-lg">
                ▶
              </span>
            </span>
          ) : null}
        </div>
        <div className="bg-[#2b2b2b] px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55">
            {label} · {siteName}
          </p>
          <p className="mt-1.5 line-clamp-3 text-[18px] font-bold leading-snug text-white sm:text-[20px]">
            {loading && !preview?.title && !fallbackTitle ? 'Loading…' : title}
          </p>
          {description ? (
            <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-white/70">{description}</p>
          ) : null}
          {meta ? (
            <p className="mt-2 flex items-center gap-1.5 truncate text-[13px] text-white/55">
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              {meta}
            </p>
          ) : null}
        </div>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onOpen()
        }}
        className="inline-flex items-center gap-2 rounded-full bg-black/55 px-5 py-2.5 text-[14px] font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/70 active:scale-[0.98]"
      >
        <Link2 className="h-4 w-4 shrink-0 opacity-90" />
        <span className="max-w-[220px] truncate">{domain}</span>
      </button>
    </div>
  )
}

export default StoryLinkCard
