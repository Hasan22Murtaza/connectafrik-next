import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { parseHoldRequestBody, setCallHoldState } from '@/lib/call-media/call-hold'

type RouteContext = { params: Promise<{ callId: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const { callId: rawCallId } = await context.params
    const callId = decodeURIComponent(rawCallId || '').trim()
    if (!callId) return errorResponse('callId is required', 400)

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorResponse('JSON body is required', 400)
    }

    const parsed = parseHoldRequestBody(body)
    if (!parsed.ok) return errorResponse(parsed.error.message, parsed.error.status)

    // Identity always comes from the session, never from the request body.
    const result = await setCallHoldState({
      callId,
      userId: user.id,
      onHold: parsed.onHold,
    })
    if (!result.ok) return errorResponse(result.error.message, result.error.status)
    return jsonResponse(result.state)
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed to update hold state'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(message || 'Failed to update hold state', 500)
  }
}
