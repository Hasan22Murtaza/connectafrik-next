import {
  sanitizeStoredLinkPreview,
  selectPrimaryUrl,
  type StoredLinkPreview,
} from '@/shared/utils/linkPreview'
import { peekLinkPreviewCache } from './fetchPreview'

export async function resolveStoredLinkPreview(
  content: string | null | undefined,
  incoming: unknown,
  options?: { allowOrphanUrl?: boolean }
): Promise<StoredLinkPreview | null> {
  const text = typeof content === 'string' ? content : ''
  const sanitized = sanitizeStoredLinkPreview(incoming, options?.allowOrphanUrl ? text || (incoming as { url?: string })?.url : text)
  const url = selectPrimaryUrl(text, sanitized?.url) || (options?.allowOrphanUrl ? sanitized?.url ?? null : null)
  if (!url) return null

  if (sanitized?.dismissed && (!sanitized.url || selectPrimaryUrl(text, sanitized.url) || options?.allowOrphanUrl)) {
    return { url: sanitized.url || url, dismissed: true, data: null }
  }

  const data = sanitized?.data && sanitized.url === url ? sanitized.data : await peekLinkPreviewCache(url)
  return {
    url,
    dismissed: false,
    data: data ?? null,
  }
}

export function mergeLinkPreviewMetadata(
  metadata: Record<string, unknown> | null | undefined,
  preview: StoredLinkPreview | null
): Record<string, unknown> | null {
  const next = { ...(metadata || {}) }
  if (!preview) {
    delete next.linkPreview
  } else {
    next.linkPreview = preview
  }
  return Object.keys(next).length ? next : null
}
