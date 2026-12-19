'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import type { LinkPreviewData } from '@/shared/utils/linkPreview'

type PreviewState = {
  preview: LinkPreviewData | null
  loading: boolean
  error: boolean
}

const EMPTY: PreviewState = { preview: null, loading: false, error: false }

export function useLinkPreview(
  url: string | null,
  options?: { debounceMs?: number; enabled?: boolean; initialPreview?: LinkPreviewData | null }
): PreviewState {
  const debounceMs = options?.debounceMs ?? 0
  const enabled = options?.enabled ?? true
  const initialPreview = options?.initialPreview ?? null
  const [state, setState] = useState<PreviewState>(
    initialPreview ? { preview: initialPreview, loading: false, error: false } : EMPTY
  )

  useEffect(() => {
    if (!enabled || !url) {
      setState(EMPTY)
      return
    }

    if (initialPreview && (initialPreview.url === url || initialPreview.canonicalUrl === url)) {
      setState({ preview: initialPreview, loading: false, error: false })
      return
    }

    let cancelled = false
    const timer = window.setTimeout(() => {
      setState({ preview: initialPreview, loading: true, error: false })
      void apiClient
        .get<LinkPreviewData>('/api/link-preview', { url })
        .then((data) => {
          if (!cancelled) setState({ preview: data, loading: false, error: false })
        })
        .catch(() => {
          if (!cancelled) setState({ preview: initialPreview, loading: false, error: true })
        })
    }, debounceMs)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [url, debounceMs, enabled, initialPreview])

  return state
}
