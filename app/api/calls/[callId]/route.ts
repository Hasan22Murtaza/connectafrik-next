import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { loadCallHoldState } from '@/lib/call-media/call-hold'

type RouteContext = { params: Promise<{ callId: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const { callId: rawCallId } = await context.params
    const callId = decodeURIComponent(rawCallId || '').trim()
    if (!callId) return errorResponse('callId is required', 400)

    const result = await loadCallHoldState(callId, user.id)
    if (!result.ok) return errorResponse(result.error.message, result.error.status)
    return jsonResponse(result.state)
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed to load call'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(message || 'Failed to load call', 500)
  }
}
