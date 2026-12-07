import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { createNotification } from '@/lib/notifications/createNotification'
import { insertScheduledCallSystemMessage } from '@/lib/chat/scheduledCallMessages'

type RouteContext = { params: Promise<{ threadId: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) return errorResponse('Thread not found or access denied', 404)

    const { data, error } = await serviceClient
      .from('scheduled_calls')
      .select('*')
      .eq('thread_id', threadId)
      .neq('status', 'cancelled')
      .order('scheduled_at', { ascending: true })
      .limit(50)

    if (error) return errorResponse(error.message, 400)
    return jsonResponse({ data: data || [] })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to load scheduled calls', 500)
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) return errorResponse('Thread not found or access denied', 404)

    const body = await request.json().catch(() => ({}))
    const callType = body.call_type === 'video' ? 'video' : 'audio'
    const scheduledAt = typeof body.scheduled_at === 'string' ? body.scheduled_at : ''
    const timezone =
      typeof body.timezone === 'string' && body.timezone.trim()
        ? body.timezone.trim().slice(0, 64)
        : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const title =
      typeof body.title === 'string' ? body.title.trim().slice(0, 120) || null : null

    const when = Date.parse(scheduledAt)
    if (!Number.isFinite(when) || when < Date.now() - 60_000) {
      return errorResponse('scheduled_at must be a valid future time', 400)
    }

    const { data: participants } = await serviceClient
      .from('chat_participants')
      .select('user_id')
      .eq('thread_id', threadId)
      .is('deleted_at', null)

    const participantIds = (participants || [])
      .map((p) => p.user_id as string)
      .filter(Boolean)

    let selectedIds: string[] = Array.isArray(body.participant_ids)
      ? body.participant_ids.filter((id: unknown) => typeof id === 'string')
      : participantIds

    selectedIds = selectedIds.filter((id) => participantIds.includes(id))
    if (!selectedIds.includes(user.id)) selectedIds = [...selectedIds, user.id]

    const { data, error } = await serviceClient
      .from('scheduled_calls')
      .insert({
        thread_id: threadId,
        created_by: user.id,
        call_type: callType,
        title,
        scheduled_at: new Date(when).toISOString(),
        timezone,
        status: 'scheduled',
        participant_ids: selectedIds,
      })
      .select('*')
      .single()

    if (error) return errorResponse(error.message, 400)

    const chatMessage = await insertScheduledCallSystemMessage(serviceClient, {
      threadId,
      actorUserId: user.id,
      scheduledCallId: data.id,
      callType,
      scheduledAt: data.scheduled_at,
      timezone,
      title,
    })

    const others = selectedIds.filter((id) => id !== user.id)
    await Promise.allSettled(
      others.map((recipientId) =>
        createNotification({
          user_id: recipientId,
          type: 'chat_message',
          title: 'Scheduled call',
          message: title
            ? `Invite: ${title}`
            : `A ${callType} call was scheduled in your chat`,
          data: {
            thread_id: threadId,
            scheduled_call_id: data.id,
            call_type: callType,
            scheduled_at: data.scheduled_at,
            actor_id: user.id,
            sender_id: user.id,
            message_id: chatMessage?.id,
          },
        })
      )
    )

    return jsonResponse({ data, message: chatMessage })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to schedule call', 500)
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) return errorResponse('Thread not found or access denied', 404)

    const body = await request.json().catch(() => ({}))
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) return errorResponse('id is required', 400)

    const { data: existing } = await serviceClient
      .from('scheduled_calls')
      .select('*')
      .eq('id', id)
      .eq('thread_id', threadId)
      .maybeSingle()

    if (!existing) return errorResponse('Scheduled call not found', 404)

    const isOrganizer = existing.created_by === user.id
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    // Any participant can mark the call started/completed (WhatsApp-style first Join).
    if (body.status === 'completed') {
      updates.status = 'completed'
    } else if (body.status === 'cancelled' || body.status === 'missed') {
      if (!isOrganizer) {
        return errorResponse('Only the organizer can update this call', 403)
      }
      updates.status = body.status
    } else {
      if (!isOrganizer) {
        return errorResponse('Only the organizer can update this call', 403)
      }
      if (body.call_type === 'audio' || body.call_type === 'video') {
        updates.call_type = body.call_type
      }
      if (typeof body.title === 'string') {
        updates.title = body.title.trim().slice(0, 120) || null
      }
      if (typeof body.scheduled_at === 'string') {
        const when = Date.parse(body.scheduled_at)
        if (!Number.isFinite(when) || when < Date.now() - 60_000) {
          return errorResponse('scheduled_at must be a valid future time', 400)
        }
        updates.scheduled_at = new Date(when).toISOString()
      }
      if (typeof body.timezone === 'string' && body.timezone.trim()) {
        updates.timezone = body.timezone.trim().slice(0, 64)
      }
    }

    const { data, error } = await serviceClient
      .from('scheduled_calls')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single()

    if (error) return errorResponse(error.message, 400)
    return jsonResponse({ data })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to update scheduled call', 500)
  }
}
