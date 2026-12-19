'use client'

import React, { useEffect, useState } from 'react'
import { ExternalLink, X } from '@/shared/icons'
import {
  getUrlDomain,
  isVideoPreview,
  looksLikeUrl,
  platformDisplayName,
  type LinkPreviewData,
} from '@/shared/utils/linkPreview'

type LinkPreviewCardProps = {
  url: string
  preview?: LinkPreviewData | null
  loading?: boolean
  variant?: 'feed' | 'composer' | 'compact' | 'story'
  onDismiss?: () => void
  className?: string
}

const LinkPreviewCard: React.FC<LinkPreviewCardProps> = ({
  url,
  preview,
  loading = false,
  variant = 'feed',
  onDismiss,
  className = '',
}) => {
  const [imageFailed, setImageFailed] = useState(false)
  const [faviconFailed, setFaviconFailed] = useState(false)
  useEffect(() => {
    setImageFailed(false)
    setFaviconFailed(false)
  }, [preview?.image, preview?.favicon, url])

  const domain = preview?.domain || getUrlDomain(url)
  const siteName = platformDisplayName({
    platform: preview?.platform,
    siteName: preview?.siteName ?? null,
    domain,
    url,
  })
  const rawTitle = preview?.title?.trim() || ''
  const title = rawTitle && !looksLikeUrl(rawTitle) ? rawTitle : domain
  const rawDescription = preview?.description?.trim() || ''
  const description = rawDescription && !looksLikeUrl(rawDescription) ? rawDescription : ''
  const image = !imageFailed ? preview?.image : null
  const favicon = !faviconFailed ? preview?.favicon : null
  const href = preview?.canonicalUrl || preview?.url || url
  const compact = variant === 'compact' || variant === 'story'
  const story = variant === 'story'
  const showFallback = !loading && !preview?.title && !preview?.description && !image

  const openLink = (event: React.MouseEvent) => {
    event.stopPropagation()
  }

  return (
    <div
      className={`relative max-w-full overflow-hidden rounded-xl border ${
        story
          ? 'border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md'
          : 'border-border bg-surface-secondary text-content'
      } ${className}`}
    >
      {onDismiss ? (
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onDismiss()
          }}
          className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white shadow-sm transition hover:bg-black/70"
          aria-label="Remove link preview"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}

      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={openLink}
        className={`block min-w-0 no-underline ${story ? 'text-white' : 'text-content'}`}
      >
        {loading && !preview ? (
          <div className={`animate-pulse ${compact ? 'flex gap-3 p-3' : ''}`}>
            <div className={`${compact ? 'h-16 w-16 shrink-0 rounded-lg' : 'aspect-[1.91/1] w-full'} bg-black/10 dark:bg-white/10`} />
            <div className={compact ? 'flex min-w-0 flex-1 flex-col justify-center gap-2' : 'space-y-2 p-3'}>
              <div className="h-3 w-20 rounded bg-black/10 dark:bg-white/10" />
              <div className="h-4 w-4/5 rounded bg-black/10 dark:bg-white/10" />
              {!compact ? <div className="h-3 w-3/5 rounded bg-black/10 dark:bg-white/10" /> : null}
            </div>
          </div>
        ) : compact || (!image && variant !== 'feed' && variant !== 'composer') ? (
          <div className="flex min-w-0 items-stretch gap-3 p-2.5">
            <div className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/10">
              {image ? (
                <img
                  src={image}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                  onError={() => setImageFailed(true)}
                />
              ) : favicon ? (
                <img
                  src={favicon}
                  alt=""
                  loading="lazy"
                  className="h-7 w-7 rounded-sm object-cover"
                  onError={() => setFaviconFailed(true)}
                />
              ) : (
                <div className="text-lg font-semibold opacity-70">{domain.charAt(0).toUpperCase()}</div>
              )}
              {isVideoPreview(preview) && image ? (
                <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">▶</span>
              ) : null}
            </div>
            <div className="min-w-0 flex-1 py-0.5 pr-6">
              <p className={`truncate text-[11px] font-medium uppercase tracking-wide ${story ? 'text-white/70' : 'text-content-secondary'}`}>
                {siteName}
              </p>
              <p className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug">{showFallback ? domain : title}</p>
              {description && !showFallback ? (
                <p className={`mt-1 line-clamp-2 text-xs ${story ? 'text-white/65' : 'text-content-tertiary'}`}>{description}</p>
              ) : (
                <p className={`mt-1 truncate text-xs ${story ? 'text-white/65' : 'text-content-tertiary'}`}>{domain}</p>
              )}
            </div>
          </div>
        ) : (
          <>
            {image ? (
              <div className="relative aspect-[1.91/1] w-full overflow-hidden bg-black/5">
                <img
                  src={image}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                  onError={() => setImageFailed(true)}
                />
                {isVideoPreview(preview) ? (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-lg text-white shadow-lg">
                      ▶
                    </span>
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className="flex min-w-0 items-start gap-3 p-3">
              {!image && favicon ? (
                <img
                  src={favicon}
                  alt=""
                  loading="lazy"
                  className="mt-0.5 h-8 w-8 shrink-0 rounded-md object-cover"
                  onError={() => setFaviconFailed(true)}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex min-w-0 items-center gap-1.5">
                  {image && favicon ? (
                    <img
                      src={favicon}
                      alt=""
                      loading="lazy"
                      className="h-3.5 w-3.5 shrink-0 rounded-sm object-cover"
                      onError={() => setFaviconFailed(true)}
                    />
                  ) : null}
                  <p className="truncate text-[11px] font-medium uppercase tracking-wide text-content-secondary">
                    {siteName}
                    <span className="mx-1 text-content-tertiary">·</span>
                    {domain}
                  </p>
                </div>
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-content">{showFallback ? domain : title}</p>
                {description && !showFallback ? (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-content-secondary">{description}</p>
                ) : null}
              </div>
              <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-content-tertiary" />
            </div>
          </>
        )}
      </a>
    </div>
  )
}

export default LinkPreviewCard
