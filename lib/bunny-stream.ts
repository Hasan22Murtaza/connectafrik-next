import { createHash } from 'node:crypto'

const STREAM_API_BASE = 'https://video.bunnycdn.com'
const TUS_ENDPOINT = 'https://video.bunnycdn.com/tusupload'
const STREAM_TITLE_PREFIX = 'cribstalk'

export const BUNNY_STREAM_TUS_ENDPOINT = TUS_ENDPOINT
export const BUNNY_STREAM_UPLOAD_EXPIRES_SECONDS = 24 * 60 * 60

interface BunnyStreamConfig {
  libraryId: string
  apiKey: string
  cdnUrl: string
}

function readEnv(name: string): string {
  const value = process.env[name]
  return typeof value === 'string' ? value.trim() : ''
}

export function getBunnyStreamConfig(): BunnyStreamConfig {
  const libraryId =
    readEnv('BUNNY_STREAM_LIBRARY_ID') || readEnv('NEXT_PUBLIC_BUNNY_STREAM_LIBRARY_ID')
  const apiKey = readEnv('BUNNY_STREAM_API_KEY')
  const cdnUrl =
    readEnv('NEXT_PUBLIC_BUNNY_STREAM_CDN_URL') ||
    readEnv('BUNNY_STREAM_CDN_URL') ||
    'https://vz-7faea0db-ddc.b-cdn.net'

  const missing: string[] = []
  if (!libraryId) missing.push('BUNNY_STREAM_LIBRARY_ID')
  if (!apiKey) missing.push('BUNNY_STREAM_API_KEY')

  if (missing.length > 0) {
    throw new Error(
      `Bunny Stream is not configured. Missing env var(s): ${missing.join(', ')}. ` +
        'See docs/bunny-storage.md §7.'
    )
  }

  return {
    libraryId: libraryId!,
    apiKey: apiKey!,
    cdnUrl: cdnUrl.replace(/\/+$/, ''),
  }
}

export function isBunnyStreamConfigured(): boolean {
  try {
    getBunnyStreamConfig()
    return true
  } catch {
    return false
  }
}

/** Public CDN hostname for Stream (without protocol). */
export function getBunnyStreamCdnHostname(): string {
  try {
    return new URL(
      readEnv('NEXT_PUBLIC_BUNNY_STREAM_CDN_URL') ||
        readEnv('BUNNY_STREAM_CDN_URL') ||
        'https://vz-7faea0db-ddc.b-cdn.net'
    ).hostname
  } catch {
    return 'vz-7faea0db-ddc.b-cdn.net'
  }
}

export function buildStreamVideoTitle(userId: string, originalName: string): string {
  const safeName = (originalName || 'video')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80)
  return `${STREAM_TITLE_PREFIX}/${userId}/${Date.now()}_${safeName}`
}

export function isOwnedBunnyStreamTitle(title: string | null | undefined, userId: string): boolean {
  if (!title || !userId) return false
  return title.startsWith(`${STREAM_TITLE_PREFIX}/${userId}/`)
}

export function getBunnyStreamPlaylistUrl(videoId: string, cdnUrl?: string): string {
  const base =
    (cdnUrl ||
      readEnv('NEXT_PUBLIC_BUNNY_STREAM_CDN_URL') ||
      readEnv('BUNNY_STREAM_CDN_URL') ||
      'https://vz-7faea0db-ddc.b-cdn.net'
    ).replace(/\/+$/, '')
  return `${base}/${videoId}/playlist.m3u8`
}

export function getBunnyStreamThumbnailUrl(videoId: string, cdnUrl?: string): string {
  const base =
    (cdnUrl ||
      readEnv('NEXT_PUBLIC_BUNNY_STREAM_CDN_URL') ||
      readEnv('BUNNY_STREAM_CDN_URL') ||
      'https://vz-7faea0db-ddc.b-cdn.net'
    ).replace(/\/+$/, '')
  return `${base}/${videoId}/thumbnail.jpg`
}

export function getBunnyStreamMp4FallbackUrl(
  videoId: string,
  resolution: '720p' | '480p' | '360p' = '720p',
  cdnUrl?: string
): string {
  const base =
    (cdnUrl ||
      readEnv('NEXT_PUBLIC_BUNNY_STREAM_CDN_URL') ||
      readEnv('BUNNY_STREAM_CDN_URL') ||
      'https://vz-7faea0db-ddc.b-cdn.net'
    ).replace(/\/+$/, '')
  return `${base}/${videoId}/play_${resolution}.mp4`
}

export function extractBunnyStreamVideoId(urlOrPath: string): string | null {
  const trimmed = (urlOrPath || '').trim()
  if (!trimmed) return null

  try {
    const parsed = trimmed.startsWith('http')
      ? new URL(trimmed)
      : new URL(trimmed, 'https://vz-7faea0db-ddc.b-cdn.net')

    const host = parsed.hostname.toLowerCase()
    const streamHost = getBunnyStreamCdnHostname().toLowerCase()
    const looksLikeStream =
      host === streamHost ||
      /^vz-[a-z0-9-]+\.b-cdn\.net$/i.test(host) ||
      host.includes('mediadelivery.net')

    if (!looksLikeStream) {
      // Do not treat Bunny Storage Pull Zone (e.g. CribsTalk-storage.b-cdn.net) as Stream
      return null
    }

    const match = parsed.pathname.match(
      /\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i
    )
    return match?.[1] ?? null
  } catch {
    const bare = trimmed.match(
      /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
    )
    return bare?.[1] ?? null
  }
}

export function isBunnyStreamUrl(urlOrPath: string): boolean {
  const trimmed = (urlOrPath || '').trim()
  if (!trimmed) return false

  try {
    const host = new URL(trimmed).hostname.toLowerCase()
    const streamHost = getBunnyStreamCdnHostname().toLowerCase()
    const isStreamHost =
      host === streamHost ||
      host.includes('mediadelivery.net') ||
      /^vz-[a-z0-9-]+\.b-cdn\.net$/i.test(host)
    if (!isStreamHost) return false
  } catch {
    // Relative / bare paths: require Stream path shape below
  }

  if (/\.m3u8(\?|$)/i.test(trimmed)) return true
  if (/mediadelivery\.net/i.test(trimmed)) return true

  try {
    const host = new URL(trimmed).hostname.toLowerCase()
    if (host === getBunnyStreamCdnHostname().toLowerCase()) return true
    if (/^vz-[a-z0-9-]+\.b-cdn\.net$/i.test(host)) return true
  } catch {
    /* ignore */
  }

  return extractBunnyStreamVideoId(trimmed) != null && /\/play_\d+p\.mp4/i.test(trimmed)
}

function createTusSignature(
  libraryId: string,
  apiKey: string,
  expirationTime: number,
  videoId: string
): string {
  return createHash('sha256')
    .update(`${libraryId}${apiKey}${expirationTime}${videoId}`)
    .digest('hex')
}

export interface CreateBunnyStreamUploadParams {
  title: string
  userId: string
  /** Re-sign an existing unfinished video instead of creating a new one. */
  videoId?: string
}

export interface BunnyStreamUploadCredentials {
  videoId: string
  libraryId: string
  expirationTime: number
  signature: string
  tusEndpoint: string
  playlistUrl: string
  thumbnailUrl: string
  mp4Url: string
  embedUrl: string
  publicUrl: string
}

interface BunnyStreamVideo {
  guid: string
  title?: string
  libraryId?: number
  status?: number
}

async function streamFetch(
  path: string,
  init: RequestInit & { apiKey: string }
): Promise<Response> {
  const { apiKey, ...rest } = init
  return fetch(`${STREAM_API_BASE}${path}`, {
    ...rest,
    headers: {
      Accept: 'application/json',
      AccessKey: apiKey,
      ...(rest.headers || {}),
    },
  })
}

export async function createBunnyStreamVideo(title: string): Promise<BunnyStreamVideo> {
  const { libraryId, apiKey } = getBunnyStreamConfig()
  const response = await streamFetch(`/library/${libraryId}/videos`, {
    method: 'POST',
    apiKey,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `Bunny Stream create failed (${response.status})${detail ? `: ${detail}` : ''}`
    )
  }

  return (await response.json()) as BunnyStreamVideo
}

export async function getBunnyStreamVideo(videoId: string): Promise<BunnyStreamVideo | null> {
  const { libraryId, apiKey } = getBunnyStreamConfig()
  const response = await streamFetch(`/library/${libraryId}/videos/${videoId}`, {
    method: 'GET',
    apiKey,
  })

  if (response.status === 404) return null
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `Bunny Stream get failed (${response.status})${detail ? `: ${detail}` : ''}`
    )
  }

  return (await response.json()) as BunnyStreamVideo
}

export async function deleteFromBunnyStream(urlOrVideoId: string): Promise<void> {
  const { libraryId, apiKey } = getBunnyStreamConfig()
  const videoId = extractBunnyStreamVideoId(urlOrVideoId) || urlOrVideoId.trim()
  if (!videoId) {
    throw new Error('Unable to determine Bunny Stream video id')
  }

  const response = await streamFetch(`/library/${libraryId}/videos/${videoId}`, {
    method: 'DELETE',
    apiKey,
  })

  if (!response.ok && response.status !== 404) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `Bunny Stream delete failed (${response.status})${detail ? `: ${detail}` : ''}`
    )
  }
}

export async function isOwnedBunnyStreamVideo(
  urlOrVideoId: string,
  userId: string
): Promise<boolean> {
  const videoId = extractBunnyStreamVideoId(urlOrVideoId) || urlOrVideoId.trim()
  if (!videoId || !userId) return false
  const video = await getBunnyStreamVideo(videoId)
  if (!video) return false
  return isOwnedBunnyStreamTitle(video.title, userId)
}

export async function createBunnyStreamUploadCredentials(
  params: CreateBunnyStreamUploadParams
): Promise<BunnyStreamUploadCredentials> {
  const { libraryId, apiKey, cdnUrl } = getBunnyStreamConfig()
  const title = params.title || buildStreamVideoTitle(params.userId, 'video')

  let videoId = params.videoId?.trim() || ''
  if (videoId) {
    const existing = await getBunnyStreamVideo(videoId)
    if (!existing || !isOwnedBunnyStreamTitle(existing.title, params.userId)) {
      videoId = ''
    }
  }

  if (!videoId) {
    const created = await createBunnyStreamVideo(title)
    videoId = created.guid
    if (!videoId) {
      throw new Error('Bunny Stream did not return a video guid')
    }
  }

  const expirationTime =
    Math.floor(Date.now() / 1000) + BUNNY_STREAM_UPLOAD_EXPIRES_SECONDS
  const signature = createTusSignature(libraryId, apiKey, expirationTime, videoId)
  const playlistUrl = getBunnyStreamPlaylistUrl(videoId, cdnUrl)

  return {
    videoId,
    libraryId,
    expirationTime,
    signature,
    tusEndpoint: TUS_ENDPOINT,
    playlistUrl,
    thumbnailUrl: getBunnyStreamThumbnailUrl(videoId, cdnUrl),
    mp4Url: getBunnyStreamMp4FallbackUrl(videoId, '720p', cdnUrl),
    embedUrl: `https://player.mediadelivery.net/embed/${libraryId}/${videoId}`,
    publicUrl: playlistUrl,
  }
}
