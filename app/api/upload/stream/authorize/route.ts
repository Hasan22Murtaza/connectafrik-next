import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import {
  errorResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import {
  buildStreamVideoTitle,
  createBunnyStreamUploadCredentials,
  isBunnyStreamConfigured,
} from '@/lib/bunny-stream'

export const runtime = 'nodejs'

function authError(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  return message === 'Unauthorized' || message === 'Missing Authorization header'
}

/**
 * Authorize a Bunny Stream (TUS) video upload.
 * Creates a Stream video object and returns resumable upload credentials + HLS URL.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isBunnyStreamConfigured()) {
      return errorResponse(
        'Bunny Stream is not configured. Set BUNNY_STREAM_API_KEY and BUNNY_STREAM_LIBRARY_ID.',
        503
      )
    }

    const { user } = await getAuthenticatedUser(request)
    const body = await request.json().catch(() => ({}))

    const filename = String(body.filename || body.title || 'video').trim() || 'video'
    const contentType = String(body.contentType || '').trim()
    const resumeVideoId = String(body.videoId || '').trim() || undefined

    if (contentType && !contentType.startsWith('video/')) {
      return errorResponse('Only video uploads are allowed on Bunny Stream', 400)
    }

    const title = buildStreamVideoTitle(user.id, filename)
    const credentials = await createBunnyStreamUploadCredentials({
      title,
      userId: user.id,
      videoId: resumeVideoId,
    })

    return jsonResponse(credentials)
  } catch (error: unknown) {
    if (authError(error)) return unauthorizedResponse()
    console.error('Stream upload authorize error:', error)
    const message = error instanceof Error ? error.message : 'Failed to authorize stream upload'
    return errorResponse(message, 500)
  }
}
