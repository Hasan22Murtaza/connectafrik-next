export type LinkPreviewData = {
  url: string
  canonicalUrl: string | null
  title: string | null
  description: string | null
  image: string | null
  favicon: string | null
  siteName: string | null
  domain: string
  type: string | null
  platform: string | null
}

export type { StoredLinkPreview } from '@/shared/utils/linkPreview'
