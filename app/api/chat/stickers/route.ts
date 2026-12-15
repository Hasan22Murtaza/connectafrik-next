import { NextRequest } from 'next/server'
import { errorResponse, jsonResponse, unauthorizedResponse } from '@/lib/api-utils'
import { getAuthenticatedUser } from '@/lib/supabase-server'

function getErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const error = (payload as Record<string, unknown>).error
  if (typeof error === 'string' && error.trim()) return error.trim()
  if (!error || typeof error !== 'object' || Array.isArray(error)) return null
  const message = (error as Record<string, unknown>).message
  return typeof message === 'string' && message.trim() ? message.trim() : null
}

export async function GET(request: NextRequest) {
  try {
    await getAuthenticatedUser(request)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse('Unable to verify your session', 401)
  }

  const apiKey = process.env.MSSGS_STICKERS_API_KEY?.trim()
  const apiBase = process.env.STICKER_API_BASE?.trim()
  if (!apiKey || !apiBase) {
    return errorResponse('Sticker service is not configured on the server', 503)
  }

  const { searchParams } = new URL(request.url)
  const resource = searchParams.get('resource')
  if (resource !== 'packs' && resource !== 'stickers') {
    return errorResponse('Invalid sticker resource', 400)
  }

  const pack = searchParams.get('pack')?.trim()
  const query = searchParams.get('q')?.trim()
  if (pack && pack.length > 120) return errorResponse('Invalid sticker pack', 400)
  if (query && query.length > 100) return errorResponse('Sticker search is too long', 400)

  let upstreamUrl: URL
  try {
    upstreamUrl = new URL(apiBase.replace(/\/+$/, ''))
    if (upstreamUrl.protocol !== 'https:') throw new Error('Invalid sticker API protocol')
  } catch {
    return errorResponse('Sticker service is misconfigured on the server', 503)
  }
  if (resource === 'packs') {
    upstreamUrl.pathname += '/packs'
  } else if (pack) {
    upstreamUrl.pathname += `/packs/${encodeURIComponent(pack)}`
  } else {
    upstreamUrl.pathname += '/stickers'
    upstreamUrl.searchParams.set('limit', '80')
    upstreamUrl.searchParams.set('offset', '0')
    if (query) upstreamUrl.searchParams.set('q', query)
  }

  try {
    const response = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      cache: 'no-store',
      signal: request.signal,
    })
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      return errorResponse(
        getErrorMessage(payload) || 'Sticker provider could not load stickers',
        response.status === 401 || response.status === 403 ? 502 : 503
      )
    }
    return jsonResponse(payload)
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    return errorResponse('Sticker provider is temporarily unavailable', 503)
  }
}
