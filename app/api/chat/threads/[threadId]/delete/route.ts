import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { markMessagesDeletedForUser } from '@/lib/chat/chatDeletedFor'

type RouteContext = { params: Promise<{ threadId: string }> }

/** WhatsApp-style delete chat for me: hide thread and clear message history for the current user only. */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const { clearedCount, error: clearError } = await markMessagesDeletedForUser(serviceClient, {
      threadId,
      userId: user.id,
    })
    if (clearError) return errorResponse(clearError, 400)

    const { error: participantError } = await serviceClient
      .from('chat_participants')
      .update({
        deleted_at: new Date().toISOString(),
        unread_count: 0,
        archived: false,
      })
      .eq('thread_id', threadId)
      .eq('user_id', user.id)

    if (participantError) return errorResponse(participantError.message, 400)

    // Best-effort aggregate sync (same as delete_thread_for_user RPC).
    await serviceClient.rpc('chat_sync_thread_unread_aggregate', {
      p_thread_id: threadId,
    })

    return jsonResponse({
      deleted: true,
      cleared_count: clearedCount,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to delete chat', 500)
  }
}
