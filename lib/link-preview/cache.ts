import type { LinkPreviewData } from './types'

type CacheEntry = {
  value: LinkPreviewData
  expiresAt: number
}

const SUCCESS_TTL_MS = 6 * 60 * 60 * 1000
const FAILURE_TTL_MS = 10 * 60 * 1000
const MAX_ENTRIES = 500

const cache = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<LinkPreviewData>>()

function pruneIfNeeded() {
  if (cache.size <= MAX_ENTRIES) return
  const now = Date.now()
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key)
  }
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (!oldest) break
    cache.delete(oldest)
  }
}

export function getCachedPreview(key: string): LinkPreviewData | null {
  const hit = cache.get(key)
  if (!hit) return null
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key)
    return null
  }
  cache.delete(key)
  cache.set(key, hit)
  return hit.value
}

export function peekCachedPreview(key: string): LinkPreviewData | null {
  return getCachedPreview(key)
}

export function setCachedPreview(key: string, value: LinkPreviewData, failed = false) {
  pruneIfNeeded()
  cache.set(key, {
    value,
    expiresAt: Date.now() + (failed ? FAILURE_TTL_MS : SUCCESS_TTL_MS),
  })
}

export function getInflightPreview(key: string): Promise<LinkPreviewData> | undefined {
  return inflight.get(key)
}

export function setInflightPreview(key: string, promise: Promise<LinkPreviewData>) {
  inflight.set(key, promise)
}

export function clearInflightPreview(key: string) {
  inflight.delete(key)
}

const RATE_WINDOW_MS = 60_000
const RATE_LIMIT = 30
const rateBuckets = new Map<string, { count: number; resetAt: number }>()

export function consumePreviewRateLimit(userId: string): boolean {
  const now = Date.now()
  const current = rateBuckets.get(userId)
  if (!current || current.resetAt <= now) {
    rateBuckets.set(userId, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  if (current.count >= RATE_LIMIT) return false
  current.count += 1
  return true
}
