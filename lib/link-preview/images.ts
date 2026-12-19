const TRACKING_HINTS = [
  'pixel',
  'spacer',
  'tracking',
  '1x1',
  'transparent.gif',
  'blank.gif',
  'beacon',
  'collect?',
  'adservice',
  'doubleclick',
  'googlesyndication',
  'facebook.com/tr',
]

export type PreviewImageCandidate = {
  url: string
  width?: number | null
  height?: number | null
  source: 'og' | 'twitter' | 'html' | 'oembed' | 'platform'
}

function looksLikeTrackingImage(url: string): boolean {
  const lower = url.toLowerCase()
  return TRACKING_HINTS.some((hint) => lower.includes(hint))
}

export function scorePreviewImage(candidate: PreviewImageCandidate): number {
  if (!candidate.url || looksLikeTrackingImage(candidate.url)) return -1
  const width = candidate.width && candidate.width > 0 ? candidate.width : null
  const height = candidate.height && candidate.height > 0 ? candidate.height : null
  if ((width && width < 80) || (height && height < 80)) return -1
  if (width && height && width * height < 10_000) return -1

  let score = 10
  if (candidate.source === 'og') score += 40
  if (candidate.source === 'oembed' || candidate.source === 'platform') score += 35
  if (candidate.source === 'twitter') score += 25
  if (width && height) {
    const area = width * height
    score += Math.min(40, Math.round(area / 20_000))
    if (width >= height) score += 18
    const ratio = width / height
    if (ratio >= 1.4 && ratio <= 2.2) score += 12
  } else {
    score += 8
  }
  if (/\.(svg)(\?|$)/i.test(candidate.url)) score -= 20
  return score
}

export function pickBestPreviewImage(candidates: PreviewImageCandidate[]): string | null {
  let best: { url: string; score: number } | null = null
  for (const candidate of candidates) {
    const score = scorePreviewImage(candidate)
    if (score < 0) continue
    if (!best || score > best.score) best = { url: candidate.url, score }
  }
  return best?.url ?? null
}
