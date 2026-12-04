import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { requireUnlockedLockedThread } from '@/lib/chat/chatLock'

type RouteContext = { params: Promise<{ threadId: string; messageId: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { threadId, messageId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) return errorResponse('Thread not found or access denied', 404)

    const locked = await requireUnlockedLockedThread(request, serviceClient, user.id, threadId)
    if (locked) return locked

    const body = await request.json().catch(() => ({}))
    const starred = body.starred
    if (typeof starred !== 'boolean') {
      return errorResponse('starred is required and must be a boolean', 400)
    }

    const { data: message, error: messageError } = await serviceClient
      .from('chat_messages')
      .select('id, thread_id, is_deleted')
      .eq('id', messageId)
      .eq('thread_id', threadId)
      .maybeSingle()

    if (messageError) return errorResponse(messageError.message, 400)
    if (!message || message.is_deleted) {
      return errorResponse('Message not found', 404)
    }

    if (starred) {
      const { error } = await serviceClient.from('chat_message_stars').upsert(
        {
          user_id: user.id,
          message_id: messageId,
          thread_id: threadId,
        },
        { onConflict: 'user_id,message_id' }
      )
      if (error) return errorResponse(error.message || 'Failed to star message', 400)
    } else {
      const { error } = await serviceClient
        .from('chat_message_stars')
        .delete()
        .eq('user_id', user.id)
        .eq('message_id', messageId)
      if (error) return errorResponse(error.message || 'Failed to unstar message', 400)
    }

    return jsonResponse({ message_id: messageId, is_starred: starred })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to update star', 500)
  }
}
