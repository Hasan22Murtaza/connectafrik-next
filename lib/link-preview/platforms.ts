export type PreviewPlatform =
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'linkedin'
  | 'vimeo'
  | 'website'

const PLATFORM_LABELS: Record<PreviewPlatform, string> = {
  youtube: 'YouTube',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  x: 'X',
  linkedin: 'LinkedIn',
  vimeo: 'Vimeo',
  website: 'Website',
}

function hostOf(url: URL): string {
  return url.hostname.replace(/^www\./i, '').toLowerCase()
}

export function detectPlatform(url: URL): PreviewPlatform {
  const host = hostOf(url)
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
    return 'youtube'
  }
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch' || host === 'fb.com') {
    return 'facebook'
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram'
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com') || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    return 'tiktok'
  }
  if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com') || host === 't.co') {
    return 'x'
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com') || host === 'lnkd.in') return 'linkedin'
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return 'vimeo'
  return 'website'
}

export function platformLabel(platform: PreviewPlatform, fallback?: string | null): string {
  if (platform === 'website') return fallback?.trim() || PLATFORM_LABELS.website
  return PLATFORM_LABELS[platform]
}

export function extractYouTubeVideoId(url: URL): string | null {
  const host = hostOf(url)
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0]
    return id && /^[\w-]{11}$/.test(id) ? id : null
  }
  if (!(host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com')) {
    return null
  }
  const v = url.searchParams.get('v')
  if (v && /^[\w-]{11}$/.test(v)) return v
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] && ['embed', 'shorts', 'live', 'v'].includes(parts[0]) && parts[1] && /^[\w-]{11}$/.test(parts[1])) {
    return parts[1]
  }
  return null
}

export function youtubeThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

export function oEmbedEndpoint(platform: PreviewPlatform, pageUrl: string): string | null {
  const encoded = encodeURIComponent(pageUrl)
  if (platform === 'youtube') return `https://www.youtube.com/oembed?url=${encoded}&format=json`
  if (platform === 'tiktok') return `https://www.tiktok.com/oembed?url=${encoded}`
  if (platform === 'vimeo') return `https://vimeo.com/api/oembed.json?url=${encoded}`
  return null
}
