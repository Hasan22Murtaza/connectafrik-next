const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi
const TRAILING_PUNCT_RE = /[),.;!?]+$/g
const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
])

export type LinkPreviewData = {
  url: string
  canonicalUrl?: string | null
  title: string | null
  description: string | null
  image: string | null
  favicon?: string | null
  siteName: string | null
  domain?: string | null
  type: string | null
  platform?: string | null
}

export type StoredLinkPreview = {
  url: string
  dismissed: boolean
  data: LinkPreviewData | null
}

const BLOCKED_PREVIEW_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.google.com',
])

function clip(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max - 1).trimEnd()}…`
}

function isSafePublicHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    const parsed = new URL(normalizePreviewUrl(value))
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase()
    if (!host || BLOCKED_PREVIEW_HOSTS.has(host)) return false
    if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return false
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false
    return true
  } catch {
    return false
  }
}

export function normalizePreviewUrl(raw: string): string {
  const trimmed = raw.trim().replace(TRAILING_PUNCT_RE, '')
  const withScheme = trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withScheme)
    parsed.hash = ''
    parsed.hostname = parsed.hostname.replace(/\.$/, '').toLowerCase()
    if ((parsed.protocol === 'http:' && parsed.port === '80') || (parsed.protocol === 'https:' && parsed.port === '443')) {
      parsed.port = ''
    }
    return parsed.toString()
  } catch {
    return withScheme
  }
}

export function previewUrlKey(raw: string): string {
  try {
    const parsed = new URL(normalizePreviewUrl(raw))
    parsed.hash = ''
    parsed.hostname = parsed.hostname.replace(/^www\./i, '').toLowerCase()
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) parsed.searchParams.delete(key)
    }
    let href = parsed.toString()
    if (parsed.pathname === '/' && href.endsWith('/')) href = href.slice(0, -1)
    return href
  } catch {
    return normalizePreviewUrl(raw)
  }
}

export function urlsMatch(left: string, right: string): boolean {
  try {
    return previewUrlKey(left) === previewUrlKey(right)
  } catch {
    return left.trim() === right.trim()
  }
}

export function getUrlDomain(url: string): string {
  try {
    return new URL(normalizePreviewUrl(url)).hostname.replace(/^www\./i, '') || 'link'
  } catch {
    return 'link'
  }
}

export function extractUrls(text: string | null | undefined): string[] {
  if (!text?.trim()) return []
  const matches = text.match(URL_RE) || []
  const seen = new Set<string>()
  const urls: string[] = []
  for (const match of matches) {
    try {
      const normalized = normalizePreviewUrl(match)
      const parsed = new URL(normalized)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue
      const key = previewUrlKey(normalized)
      if (seen.has(key)) continue
      seen.add(key)
      urls.push(normalized)
    } catch {
      /* ignore invalid matches */
    }
  }
  return urls
}

export function extractFirstUrl(text: string | null | undefined): string | null {
  return extractUrls(text)[0] ?? null
}

export function selectPrimaryUrl(
  text: string | null | undefined,
  preferred?: string | null
): string | null {
  const urls = extractUrls(text)
  if (!urls.length) return null
  if (preferred) {
    const match = urls.find((url) => urlsMatch(url, preferred))
    if (match) return match
  }
  return urls[0]
}

export function looksLikeUrl(value: string | null | undefined): boolean {
  if (!value?.trim()) return false
  return /^(?:https?:\/\/|www\.)\S+$/i.test(value.replace(/\s+/g, ''))
}

function cleanupCaptionArtifacts(text: string): string {
  return text
    .replace(/\[\s*\]\(\s*\)/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/^\s*[\[\]()]+\s*$/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/** Hide the previewed URL from caption text so the card replaces the raw link. */
export function stripPreviewUrl(text: string | null | undefined, url?: string | null): string {
  if (!text) return ''
  const target = url || extractFirstUrl(text)
  if (!target) return text.trim()

  let next = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|www\.[^\s)]+)\)/gi,
    (full, label: string, href: string) => {
      if (!urlsMatch(href, target)) return full
      const cleanLabel = label.trim()
      if (!cleanLabel || looksLikeUrl(cleanLabel) || urlsMatch(cleanLabel.replace(/\s+/g, ''), target)) {
        return ''
      }
      return cleanLabel
    }
  )

  next = next.replace(URL_RE, (match) => (urlsMatch(match, target) ? '' : match))
  next = next.replace(/\[\s*(https?:\/\/[^\s\]]+|www\.[^\s\]]+)\s*\]/gi, (full, href: string) =>
    urlsMatch(href, target) ? '' : full
  )

  return cleanupCaptionArtifacts(next)
}

export function sanitizeLinkPreviewData(value: unknown, fallbackUrl?: string | null): LinkPreviewData | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const row = value as Record<string, unknown>
  const urlRaw = typeof row.url === 'string' ? row.url : fallbackUrl
  if (!urlRaw || !isSafePublicHttpUrl(urlRaw)) return null
  const url = normalizePreviewUrl(urlRaw)
  const image = typeof row.image === 'string' && isSafePublicHttpUrl(row.image) ? row.image : null
  const favicon = typeof row.favicon === 'string' && isSafePublicHttpUrl(row.favicon) ? row.favicon : null
  const canonicalUrl =
    typeof row.canonicalUrl === 'string' && isSafePublicHttpUrl(row.canonicalUrl)
      ? normalizePreviewUrl(row.canonicalUrl)
      : null

  return {
    url,
    canonicalUrl,
    title: clip(row.title, 200),
    description: clip(row.description, 300),
    image,
    favicon,
    siteName: clip(row.siteName, 80),
    domain: clip(row.domain, 120) || getUrlDomain(url),
    type: clip(row.type, 40),
    platform: clip(row.platform, 40),
  }
}

export function sanitizeStoredLinkPreview(
  value: unknown,
  content?: string | null
): StoredLinkPreview | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    const fallbackUrl = selectPrimaryUrl(content)
    return fallbackUrl ? { url: fallbackUrl, dismissed: false, data: null } : null
  }

  const row = value as Record<string, unknown>
  const preferred = typeof row.url === 'string' ? row.url : null
  const source = content?.trim() ? content : preferred
  const url =
    selectPrimaryUrl(source, preferred) ||
    (preferred && isSafePublicHttpUrl(preferred) ? normalizePreviewUrl(preferred) : null)
  if (!url) return null

  const dismissed = row.dismissed === true
  const data = dismissed ? null : sanitizeLinkPreviewData(row.data, url)
  return { url, dismissed, data }
}

export function resolvePreviewUrl(
  text: string | null | undefined,
  stored?: StoredLinkPreview | null
): string | null {
  if (stored?.dismissed) return null
  return selectPrimaryUrl(text, stored?.url)
}

export function displayTextForPreview(
  text: string | null | undefined,
  stored?: StoredLinkPreview | null
): string {
  if (!text) return ''
  if (stored?.dismissed) return text
  const url = resolvePreviewUrl(text, stored)
  if (!url) return text
  return stripPreviewUrl(text, url)
}

export function platformDisplayName(preview: Pick<LinkPreviewData, 'platform' | 'siteName' | 'domain' | 'url'>): string {
  const platform = (preview.platform || '').toLowerCase()
  if (platform === 'youtube') return 'YouTube'
  if (platform === 'facebook') return 'Facebook'
  if (platform === 'instagram') return 'Instagram'
  if (platform === 'tiktok') return 'TikTok'
  if (platform === 'x') return 'X'
  if (platform === 'linkedin') return 'LinkedIn'
  if (platform === 'vimeo') return 'Vimeo'
  return preview.siteName?.trim() || preview.domain?.trim() || getUrlDomain(preview.url)
}

export function isVideoPreview(preview: Pick<LinkPreviewData, 'type' | 'platform'> | null | undefined): boolean {
  const type = (preview?.type || '').toLowerCase()
  const platform = (preview?.platform || '').toLowerCase()
  return type.includes('video') || platform === 'youtube' || platform === 'tiktok' || platform === 'vimeo'
}

export function storedPreviewFromMessageMetadata(metadata: unknown): StoredLinkPreview | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
  return sanitizeStoredLinkPreview((metadata as Record<string, unknown>).linkPreview)
}
