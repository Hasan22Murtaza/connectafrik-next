import { NextRequest } from 'next/server'
import { randomBytes } from 'crypto'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'

type RouteContext = { params: Promise<{ threadId: string }> }

function appOrigin(request: NextRequest): string {
  const env = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  if (env) return env
  const proto = request.headers.get('x-forwarded-proto') || 'https'
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (host) return `${proto}://${host}`
  return 'https://cribstalk.com'
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const body = await request.json().catch(() => ({}))
    const callType = body.call_type === 'video' ? 'video' : 'audio'
    const expiresInHours =
      typeof body.expires_in_hours === 'number' && body.expires_in_hours > 0
        ? Math.min(body.expires_in_hours, 168)
        : 24

    const token = randomBytes(24).toString('base64url')
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString()

    const { data, error } = await serviceClient
      .from('call_invitations')
      .insert({
        thread_id: threadId,
        created_by: user.id,
        call_type: callType,
        token,
        expires_at: expiresAt,
        max_uses: 50,
      })
      .select('id, token, expires_at, call_type')
      .single()

    if (error) {
      return errorResponse(error.message || 'Failed to create call link', 400)
    }

    const origin = appOrigin(request)
    const url = `${origin}/call/invite/${encodeURIComponent(data.token)}?threadId=${encodeURIComponent(threadId)}&callType=${callType}`

    return jsonResponse({
      data: {
        id: data.id,
        token: data.token,
        call_type: data.call_type,
        expires_at: data.expires_at,
        url,
      },
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to create call link', 500)
  }
}
