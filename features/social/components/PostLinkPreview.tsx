'use client'

import React, { useEffect, useMemo, useState } from 'react'
import LinkPreviewCard from '@/shared/components/ui/LinkPreviewCard'
import { useLinkPreview } from '@/shared/hooks/useLinkPreview'
import {
  extractUrls,
  getUrlDomain,
  resolvePreviewUrl,
  urlsMatch,
  type LinkPreviewData,
  type StoredLinkPreview,
} from '@/shared/utils/linkPreview'

export type ComposerLinkPreviewState = StoredLinkPreview | null

type PostLinkPreviewProps = {
  text?: string | null
  url?: string | null
  stored?: StoredLinkPreview | null
  variant?: 'feed' | 'composer' | 'compact' | 'story'
  debounceMs?: number
  dismissible?: boolean
  allowPrimarySelect?: boolean
  className?: string
  onStateChange?: (state: ComposerLinkPreviewState) => void
}

const PostLinkPreview: React.FC<PostLinkPreviewProps> = ({
  text,
  url,
  stored,
  variant = 'feed',
  debounceMs,
  dismissible = false,
  allowPrimarySelect,
  className = '',
  onStateChange,
}) => {
  const detectedUrls = useMemo(() => (url ? [url] : extractUrls(text)), [url, text])
  const initialUrl = useMemo(
    () => url || resolvePreviewUrl(text, stored) || detectedUrls[0] || null,
    [url, text, stored, detectedUrls]
  )
  const [selectedUrl, setSelectedUrl] = useState<string | null>(initialUrl)
  const [dismissed, setDismissed] = useState(Boolean(stored?.dismissed))

  useEffect(() => {
    setSelectedUrl(initialUrl)
    setDismissed(Boolean(stored?.dismissed) && Boolean(initialUrl && stored?.url && urlsMatch(initialUrl, stored.url)))
  }, [initialUrl, stored?.dismissed, stored?.url])

  useEffect(() => {
    if (selectedUrl && detectedUrls.some((item) => urlsMatch(item, selectedUrl))) return
    setSelectedUrl(detectedUrls[0] ?? null)
    setDismissed(false)
  }, [detectedUrls, selectedUrl])

  const resolvedUrl = selectedUrl && detectedUrls.some((item) => urlsMatch(item, selectedUrl)) ? selectedUrl : detectedUrls[0] ?? null
  const visible = Boolean(resolvedUrl) && !dismissed
  const initialPreview =
    stored?.data && resolvedUrl && urlsMatch(stored.url, resolvedUrl) ? stored.data : null
  const { preview, loading } = useLinkPreview(visible ? resolvedUrl : null, {
    debounceMs: debounceMs ?? (variant === 'composer' ? 450 : 0),
    enabled: visible,
    initialPreview,
  })

  useEffect(() => {
    if (!onStateChange) return
    if (!resolvedUrl) {
      onStateChange(null)
      return
    }
    onStateChange({
      url: resolvedUrl,
      dismissed,
      data: dismissed ? null : ((preview as LinkPreviewData | null) ?? initialPreview),
    })
  }, [dismissed, initialPreview, onStateChange, preview, resolvedUrl])

  if (!resolvedUrl) return null

  const composer = variant === 'composer' || dismissible
  const showSelector = (allowPrimarySelect ?? composer) && detectedUrls.length > 1 && !dismissed

  return (
    <div className={className}>
      {visible ? (
        <LinkPreviewCard
          url={resolvedUrl}
          preview={preview}
          loading={loading}
          variant={variant === 'composer' ? 'composer' : variant}
          onDismiss={dismissible ? () => setDismissed(true) : undefined}
        />
      ) : null}
      {showSelector ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {detectedUrls.map((item) => {
            const active = urlsMatch(item, resolvedUrl)
            return (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setSelectedUrl(item)
                  setDismissed(false)
                }}
                className={`max-w-full truncate rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
                    : 'border-border bg-surface text-content-secondary hover:border-orange-300'
                }`}
              >
                {getUrlDomain(item)}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export default PostLinkPreview
