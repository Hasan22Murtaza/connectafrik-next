import { NextRequest } from 'next/server'
import { errorResponse, jsonResponse, unauthorizedResponse } from '@/lib/api-utils'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { consumePreviewRateLimit } from '@/lib/link-preview/cache'
import { getLinkPreview, UnsafeUrlError } from '@/lib/link-preview/fetchPreview'
import { parsePreviewUrl } from '@/lib/link-preview/ssrf'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)

    if (!consumePreviewRateLimit(user.id)) {
      return errorResponse('Too many preview requests', 429)
    }

    const rawUrl = request.nextUrl.searchParams.get('url')?.trim()
    if (!rawUrl) return errorResponse('Missing url', 400)

    try {
      parsePreviewUrl(rawUrl)
    } catch (error) {
      const message = error instanceof UnsafeUrlError ? error.message : 'Invalid url'
      return errorResponse(message, 400)
    }

    const preview = await getLinkPreview(rawUrl)
    return jsonResponse(preview)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    if (error instanceof UnsafeUrlError) {
      return errorResponse(error.message, 400)
    }
    return jsonResponse({
      url: request.nextUrl.searchParams.get('url'),
      canonicalUrl: null,
      title: null,
      description: null,
      image: null,
      favicon: null,
      siteName: null,
      domain: '',
      type: null,
      platform: null,
    })
  }
}
