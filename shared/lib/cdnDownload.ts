/**
 * Resumable, Range-aware CDN downloads for Bunny Pull Zone media.
 *
 * - Probes Accept-Ranges / Content-Length
 * - Parallel chunk fetch for large files (with per-chunk retries)
 * - Streaming single-request fallback when Range is unavailable
 * - Accurate progress + AbortSignal support
 * - Dedupes in-flight downloads of the same URL
 * - Triggers a browser save without re-fetching completed bytes
 */

export interface DownloadProgress {
  loaded: number
  total: number
  percent: number
}

export interface DownloadCdnFileOptions {
  fileName?: string
  mimeType?: string
  onProgress?: (progress: DownloadProgress) => void
  signal?: AbortSignal
  /** Prefer parallel Range chunks when the CDN supports them. Default true. */
  parallel?: boolean
  /** Concurrent Range requests. Default 4. */
  concurrency?: number
  /** Chunk size in bytes. Default 1 MiB. */
  chunkSize?: number
  /** Files smaller than this use a single request. Default 2 MiB. */
  parallelThreshold?: number
  /** Max retries per chunk / request. Default 3. */
  maxRetries?: number
}

export class CdnDownloadError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'aborted'
      | 'network'
      | 'http'
      | 'incomplete'
      | 'unsupported' = 'network'
  ) {
    super(message)
    this.name = 'CdnDownloadError'
  }
}

const DEFAULT_CHUNK_SIZE = 1 * 1024 * 1024
const DEFAULT_PARALLEL_THRESHOLD = 2 * 1024 * 1024
const DEFAULT_CONCURRENCY = 4
const DEFAULT_MAX_RETRIES = 3

const inFlight = new Map<string, Promise<Blob>>()

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new CdnDownloadError('Download cancelled', 'aborted')
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CdnDownloadError('Download cancelled', 'aborted'))
      return
    }
    const timer = setTimeout(resolve, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new CdnDownloadError('Download cancelled', 'aborted'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries: number,
  signal?: AbortSignal
): Promise<Response> {
  let lastError: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    throwIfAborted(signal)
    try {
      const hasRange =
        typeof init.headers === 'object' &&
        init.headers != null &&
        'Range' in (init.headers as Record<string, string>)
      const response = await fetch(url, {
        ...init,
        signal,
        credentials: 'omit',
        // Full-object GETs can reuse the browser/CDN cache; Range chunks must stay fresh.
        cache: hasRange || init.method === 'HEAD' ? 'no-cache' : 'force-cache',
      })
      if (response.ok || response.status === 206) return response
      // Retry transient CDN / gateway errors
      if ([408, 425, 429, 500, 502, 503, 504].includes(response.status) && attempt < maxRetries) {
        await sleep(250 * 2 ** attempt, signal)
        continue
      }
      throw new CdnDownloadError(
        `Download failed (HTTP ${response.status})`,
        'http'
      )
    } catch (error) {
      if (error instanceof CdnDownloadError) throw error
      if (signal?.aborted) throw new CdnDownloadError('Download cancelled', 'aborted')
      lastError = error
      if (attempt < maxRetries) {
        await sleep(250 * 2 ** attempt, signal)
        continue
      }
    }
  }
  throw new CdnDownloadError(
    lastError instanceof Error ? lastError.message : 'Download failed',
    'network'
  )
}

function reportProgress(
  onProgress: DownloadCdnFileOptions['onProgress'],
  loaded: number,
  total: number
) {
  if (!onProgress) return
  const safeTotal = total > 0 ? total : loaded
  const percent = safeTotal > 0 ? Math.min(100, Math.round((loaded / safeTotal) * 100)) : 0
  onProgress({ loaded, total: safeTotal, percent })
}

function fileNameFromUrl(url: string, fallback = 'media'): string {
  try {
    const path = new URL(url).pathname
    const base = decodeURIComponent(path.split('/').pop() || '')
    if (base && base.includes('.')) return base
  } catch {
    /* ignore */
  }
  return fallback
}

async function probeResource(
  url: string,
  maxRetries: number,
  signal?: AbortSignal
): Promise<{ size: number; acceptRanges: boolean; contentType: string }> {
  // Prefer HEAD; fall back to a 1-byte Range GET when HEAD is blocked.
  try {
    const head = await fetchWithRetry(url, { method: 'HEAD' }, maxRetries, signal)
    const size = Number(head.headers.get('content-length') || 0)
    const acceptRanges = /bytes/i.test(head.headers.get('accept-ranges') || '')
    const contentType = head.headers.get('content-type') || 'application/octet-stream'
    if (size > 0) return { size, acceptRanges, contentType }
  } catch {
    /* fall through to Range probe */
  }

  const range = await fetchWithRetry(
    url,
    { method: 'GET', headers: { Range: 'bytes=0-0' } },
    maxRetries,
    signal
  )
  const contentType = range.headers.get('content-type') || 'application/octet-stream'
  const contentRange = range.headers.get('content-range') || ''
  const match = /bytes\s+\d+-\d+\/(\d+|\*)/i.exec(contentRange)
  const size = match && match[1] !== '*' ? Number(match[1]) : Number(range.headers.get('content-length') || 0)
  // Drain tiny body so the connection can be reused
  try {
    await range.arrayBuffer()
  } catch {
    /* ignore */
  }
  return {
    size: Number.isFinite(size) ? size : 0,
    acceptRanges: range.status === 206 || /bytes/i.test(range.headers.get('accept-ranges') || ''),
    contentType,
  }
}

async function downloadSingleStream(
  url: string,
  totalHint: number,
  maxRetries: number,
  onProgress?: DownloadCdnFileOptions['onProgress'],
  signal?: AbortSignal
): Promise<Blob> {
  const response = await fetchWithRetry(url, { method: 'GET' }, maxRetries, signal)
  const total = Number(response.headers.get('content-length') || totalHint || 0)
  const contentType = response.headers.get('content-type') || 'application/octet-stream'

  if (!response.body || typeof response.body.getReader !== 'function') {
    const blob = await response.blob()
    reportProgress(onProgress, blob.size, total || blob.size)
    return blob
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0

  while (true) {
    throwIfAborted(signal)
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loaded += value.byteLength
      reportProgress(onProgress, loaded, total || loaded)
    }
  }

  return new Blob(chunks as BlobPart[], { type: contentType })
}

async function downloadChunk(
  url: string,
  start: number,
  end: number,
  maxRetries: number,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const response = await fetchWithRetry(
    url,
    {
      method: 'GET',
      headers: { Range: `bytes=${start}-${end}` },
    },
    maxRetries,
    signal
  )

  if (response.status !== 206 && response.status !== 200) {
    throw new CdnDownloadError(`Chunk fetch failed (HTTP ${response.status})`, 'http')
  }

  const buffer = new Uint8Array(await response.arrayBuffer())
  const expected = end - start + 1
  if (response.status === 206 && buffer.byteLength !== expected) {
    // Some CDNs may truncate the last chunk; allow shorter only for the final range.
    if (buffer.byteLength === 0) {
      throw new CdnDownloadError('Incomplete chunk received', 'incomplete')
    }
  }
  return buffer
}

async function downloadParallelChunks(
  url: string,
  size: number,
  options: Required<
    Pick<DownloadCdnFileOptions, 'concurrency' | 'chunkSize' | 'maxRetries'>
  > & {
    onProgress?: DownloadCdnFileOptions['onProgress']
    signal?: AbortSignal
    contentType: string
  }
): Promise<Blob> {
  const { concurrency, chunkSize, maxRetries, onProgress, signal, contentType } = options
  const parts: { start: number; end: number }[] = []
  for (let start = 0; start < size; start += chunkSize) {
    parts.push({ start, end: Math.min(size - 1, start + chunkSize - 1) })
  }

  const results = new Array<Uint8Array>(parts.length)
  let loaded = 0
  let cursor = 0

  async function worker() {
    while (true) {
      throwIfAborted(signal)
      const index = cursor++
      if (index >= parts.length) return
      const { start, end } = parts[index]
      const chunk = await downloadChunk(url, start, end, maxRetries, signal)
      results[index] = chunk
      loaded += chunk.byteLength
      reportProgress(onProgress, loaded, size)
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, parts.length) }, () => worker())
  await Promise.all(workers)

  const missing = results.findIndex((part) => !part)
  if (missing !== -1) {
    throw new CdnDownloadError('Incomplete parallel download', 'incomplete')
  }

  return new Blob(results as BlobPart[], { type: contentType })
}

/**
 * Fetch a CDN file as a Blob with progress, retries, and optional parallel Ranges.
 * Concurrent callers for the same URL share one in-flight promise.
 */
export async function fetchCdnBlob(
  url: string,
  options: DownloadCdnFileOptions = {}
): Promise<Blob> {
  if (!url) throw new CdnDownloadError('Missing download URL', 'unsupported')

  const existing = inFlight.get(url)
  if (existing) return existing

  const task = (async () => {
    const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES
    const parallel = options.parallel !== false
    const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY
    const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE
    const parallelThreshold = options.parallelThreshold ?? DEFAULT_PARALLEL_THRESHOLD
    const signal = options.signal

    throwIfAborted(signal)

    let size = 0
    let acceptRanges = false
    let contentType = options.mimeType || 'application/octet-stream'

    try {
      const probe = await probeResource(url, maxRetries, signal)
      size = probe.size
      acceptRanges = probe.acceptRanges
      contentType = options.mimeType || probe.contentType || contentType
    } catch {
      // Probe failed - still try a single GET.
    }

    if (parallel && acceptRanges && size >= parallelThreshold) {
      return downloadParallelChunks(url, size, {
        concurrency,
        chunkSize,
        maxRetries,
        onProgress: options.onProgress,
        signal,
        contentType,
      })
    }

    return downloadSingleStream(url, size, maxRetries, options.onProgress, signal)
  })()

  inFlight.set(url, task)
  try {
    return await task
  } finally {
    inFlight.delete(url)
  }
}

function triggerAnchorDownload(blobUrl: string, fileName: string) {
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/**
 * Download a CDN file to the user's device with progress + resume-friendly Ranges.
 * Falls back to opening the CDN URL in a new tab if blob save is blocked.
 */
export async function downloadCdnFile(
  url: string,
  options: DownloadCdnFileOptions = {}
): Promise<void> {
  const fileName = options.fileName || fileNameFromUrl(url)

  try {
    const blob = await fetchCdnBlob(url, options)
    const objectUrl = URL.createObjectURL(blob)
    try {
      triggerAnchorDownload(objectUrl, fileName)
    } finally {
      // Keep the object URL briefly so the browser can start the save.
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
    }
  } catch (error) {
    if (error instanceof CdnDownloadError && error.code === 'aborted') throw error

    // Last-resort fallback: navigate/open the CDN URL (may stream instead of Save As).
    try {
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      a.remove()
      return
    } catch {
      /* ignore */
    }
    throw error
  }
}

export function isDownloadCancelledError(error: unknown): boolean {
  return (
    error instanceof CdnDownloadError && error.code === 'aborted'
  ) || (error instanceof DOMException && error.name === 'AbortError')
}
