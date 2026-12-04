import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import {
  CHAT_THREAD_DETAIL_SELECT,
  getMyThreadParticipantPrefs,
  threadToResponseBody,
} from '@/lib/chat/chatThreadDetail'
import {
  computeMutedUntil,
  isMuteDurationValue,
  type MuteDurationValue,
} from '@/lib/chat/chatMute'

type RouteContext = { params: Promise<{ threadId: string }> }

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
    const muted = body.muted
    if (typeof muted !== 'boolean') {
      return errorResponse('muted is required and must be a boolean', 400)
    }

    let mutedUntil: string | null = null
    if (muted) {
      const duration = body.duration as MuteDurationValue | undefined
      if (!isMuteDurationValue(duration)) {
        return errorResponse('duration must be 8h, 1w, or always', 400)
      }
      mutedUntil = computeMutedUntil(duration)
    }

    const { error: updateError } = await serviceClient
      .from('chat_participants')
      .update({ muted_until: mutedUntil })
      .eq('thread_id', threadId)
      .eq('user_id', user.id)

    if (updateError) {
      return errorResponse(updateError.message || 'Failed to update mute', 400)
    }

    const { data: thread, error } = await serviceClient
      .from('chat_threads')
      .select(CHAT_THREAD_DETAIL_SELECT)
      .eq('id', threadId)
      .single()

    if (error || !thread) {
      return errorResponse(error?.message || 'Thread not found', 404)
    }

    const prefs = await getMyThreadParticipantPrefs(serviceClient, user.id, threadId)
    return jsonResponse(threadToResponseBody(thread as Record<string, unknown>, prefs))
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to mute thread', 500)
  }
}
