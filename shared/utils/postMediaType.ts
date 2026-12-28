import { isVideoMediaUrl } from '@/shared/lib/mediaUrl'
import { extractFirstUrl } from '@/shared/utils/linkPreview'

export const POST_MEDIA_TYPES = ['none', 'image', 'video', 'link'] as const
export type PostMediaType = (typeof POST_MEDIA_TYPES)[number]

export function isPostMediaType(value: unknown): value is PostMediaType {
  return typeof value === 'string' && (POST_MEDIA_TYPES as readonly string[]).includes(value)
}

export function isTextLikeMediaType(value: string | null | undefined): boolean {
  return !value || value === 'none' || value === 'link'
}

/** Resolve stored media_type from attached media and post text. */
export function resolvePostMediaType(input: {
  mediaUrls?: string[] | null
  content?: string | null
  extraText?: string | null
  previousType?: string | null
}): PostMediaType {
  const urls = Array.isArray(input.mediaUrls)
    ? input.mediaUrls.filter((url): url is string => typeof url === 'string' && url.trim().length > 0)
    : []

  if (urls.some((url) => isVideoMediaUrl(url))) return 'video'
  if (urls.length > 0) return 'image'

  const text = `${input.extraText || ''} ${input.content || ''}`.trim()
  if (extractFirstUrl(text)) return 'link'
  if (!text && input.previousType === 'link') return 'link'
  return 'none'
}

export function savedMediaTypeLabel(mediaType: string | null | undefined): string {
  if (mediaType === 'image') return 'Saved Photo'
  if (mediaType === 'video') return 'Saved Video'
  if (mediaType === 'link') return 'Saved Link'
  return 'Saved Post'
}
