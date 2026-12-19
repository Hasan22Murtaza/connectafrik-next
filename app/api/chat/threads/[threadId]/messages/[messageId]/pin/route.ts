import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { requireUnlockedLockedThread } from '@/lib/chat/chatLock'
import {
  MAX_PINNED_MESSAGES_PER_THREAD,
  canPinMessagesInThread,
  computePinExpiresAt,
  insertPinSystemMessage,
  isPinnableMessageType,
  normalizePinDurationSec,
} from '@/lib/chat/chatPinnedMessages'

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

    const canPin = await canPinMessagesInThread(serviceClient, user.id, threadId)
    if (!canPin) {
      return errorResponse('Only group admins can pin or unpin messages', 403)
    }

    const body = await request.json().catch(() => ({}))
    const pinned = body.pinned
    if (typeof pinned !== 'boolean') {
      return errorResponse('pinned is required and must be a boolean', 400)
    }

    const { data: message, error: messageError } = await serviceClient
      .from('chat_messages')
      .select('id, thread_id, is_deleted, message_type, view_once, metadata')
      .eq('id', messageId)
      .eq('thread_id', threadId)
      .maybeSingle()

    if (messageError) return errorResponse(messageError.message, 400)
    if (!message || message.is_deleted) {
      return errorResponse('Message not found', 404)
    }

    const meta =
      message.metadata && typeof message.metadata === 'object' && !Array.isArray(message.metadata)
        ? (message.metadata as Record<string, unknown>)
        : {}
    const isViewOnce = message.view_once === true || meta.view_once === true

    let pinExpiresAt: string | null = null

    if (pinned) {
      if (isViewOnce) {
        return errorResponse('View-once messages cannot be pinned', 400)
      }
      if (!isPinnableMessageType(message.message_type)) {
        return errorResponse('This message type cannot be pinned', 400)
      }

      const durationSec = normalizePinDurationSec(
        body.duration_sec ?? body.durationSec ?? 0
      )
      if (durationSec === null) {
        return errorResponse('duration_sec must be 24 hours, 7 days, or Always (0)', 400)
      }
      pinExpiresAt = computePinExpiresAt(durationSec)

      const nowIso = new Date().toISOString()
      await serviceClient
        .from('chat_pinned_messages')
        .delete()
        .eq('thread_id', threadId)
        .not('expires_at', 'is', null)
        .lte('expires_at', nowIso)

      const { data: activePins, error: countError } = await serviceClient
        .from('chat_pinned_messages')
        .select('id, expires_at')
        .eq('thread_id', threadId)

      if (countError) return errorResponse(countError.message, 400)
      const nowMs = Date.parse(nowIso)
      const activeCount = (activePins || []).filter((row) => {
        if (!row.expires_at) return true
        const ms = Date.parse(row.expires_at)
        return Number.isFinite(ms) && ms > nowMs
      }).length

      const { data: alreadyPinned } = await serviceClient
        .from('chat_pinned_messages')
        .select('id')
        .eq('thread_id', threadId)
        .eq('message_id', messageId)
        .maybeSingle()

      if (!alreadyPinned && activeCount >= MAX_PINNED_MESSAGES_PER_THREAD) {
        return errorResponse(
          `You can pin up to ${MAX_PINNED_MESSAGES_PER_THREAD} messages. Unpin one first.`,
          400
        )
      }

      const { error } = await serviceClient.from('chat_pinned_messages').upsert(
        {
          thread_id: threadId,
          message_id: messageId,
          pinned_by: user.id,
          pinned_at: new Date().toISOString(),
          expires_at: pinExpiresAt,
        },
        { onConflict: 'thread_id,message_id' }
      )
      if (error) return errorResponse(error.message || 'Failed to pin message', 400)
    } else {
      const { error } = await serviceClient
        .from('chat_pinned_messages')
        .delete()
        .eq('thread_id', threadId)
        .eq('message_id', messageId)
      if (error) return errorResponse(error.message || 'Failed to unpin message', 400)
    }

    const systemMessage = await insertPinSystemMessage(serviceClient, {
      threadId,
      actorUserId: user.id,
      pinnedMessageId: messageId,
      pinned,
    })

    return jsonResponse({
      message_id: messageId,
      is_pinned: pinned,
      pin_expires_at: pinned ? pinExpiresAt : null,
      system_message: systemMessage,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to update pin', 500)
  }
}
