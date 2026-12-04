import type { SupabaseClient } from '@supabase/supabase-js'

/** Stored on `chat_messages.message_type`; UI renders a centered schedule card. */
export const SCHEDULED_CALL = 'scheduled_call'

export function isScheduledCallMessageType(t: string | undefined): boolean {
  return t === SCHEDULED_CALL
}

export function formatScheduledCallWhen(
  scheduledAt: string,
  timezone?: string | null
): string {
  const date = new Date(scheduledAt)
  if (!Number.isFinite(date.getTime())) return scheduledAt
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone || undefined,
    }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

export function formatScheduledCallSystemContent(params: {
  actorName: string
  callType: 'audio' | 'video'
  scheduledAt: string
  timezone?: string | null
  title?: string | null
}): string {
  const who = params.actorName.trim() || 'Someone'
  const kind = params.callType === 'video' ? 'video' : 'voice'
  const when = formatScheduledCallWhen(params.scheduledAt, params.timezone)
  const title = params.title?.trim()
  if (title) {
    return `${who} scheduled a ${kind} call: ${title} · ${when}`
  }
  return `${who} scheduled a ${kind} call for ${when}`
}

export function scheduledCallSystemContentForViewer(params: {
  actorName?: string | null
  callType: 'audio' | 'video'
  scheduledAt: string
  timezone?: string | null
  title?: string | null
  isOwnMessage: boolean
}): string {
  return formatScheduledCallSystemContent({
    actorName: params.isOwnMessage ? 'You' : params.actorName?.trim() || 'Someone',
    callType: params.callType,
    scheduledAt: params.scheduledAt,
    timezone: params.timezone,
    title: params.title,
  })
}

export async function insertScheduledCallSystemMessage(
  serviceClient: SupabaseClient,
  params: {
    threadId: string
    actorUserId: string
    scheduledCallId: string
    callType: 'audio' | 'video'
    scheduledAt: string
    timezone?: string | null
    title?: string | null
  }
): Promise<{
  id: string
  thread_id: string
  sender_id: string
  content: string
  created_at: string
  updated_at?: string
  message_type: string
  metadata: Record<string, unknown>
  is_deleted: boolean
} | null> {
  const { data: profile } = await serviceClient
    .from('profiles')
    .select('full_name, username')
    .eq('id', params.actorUserId)
    .maybeSingle()

  const displayName =
    (profile as { full_name?: string | null; username?: string | null } | null)?.full_name?.trim() ||
    (profile as { full_name?: string | null; username?: string | null } | null)?.username?.trim() ||
    'Someone'

  const content = formatScheduledCallSystemContent({
    actorName: displayName,
    callType: params.callType,
    scheduledAt: params.scheduledAt,
    timezone: params.timezone,
    title: params.title,
  })
  const now = new Date().toISOString()

  const { data: message, error } = await serviceClient
    .from('chat_messages')
    .insert({
      thread_id: params.threadId,
      sender_id: params.actorUserId,
      content,
      message_type: SCHEDULED_CALL,
      metadata: {
        scheduled_call_id: params.scheduledCallId,
        call_type: params.callType,
        scheduled_at: params.scheduledAt,
        timezone: params.timezone || null,
        title: params.title || null,
        actor_name: displayName,
        event: 'scheduled',
      },
    })
    .select(
      'id, thread_id, sender_id, content, created_at, updated_at, message_type, metadata, is_deleted'
    )
    .single()

  if (error || !message) {
    console.error('insertScheduledCallSystemMessage:', error)
    return null
  }

  const preview = params.title?.trim()
    ? `📅 ${params.title.trim()}`
    : `📅 Scheduled ${params.callType === 'video' ? 'video' : 'voice'} call`

  await serviceClient
    .from('chat_threads')
    .update({
      last_message_preview: preview,
      last_message_at: now,
      last_activity_at: now,
      updated_at: now,
    })
    .eq('id', params.threadId)

  await serviceClient.from('message_reads').insert({
    message_id: message.id,
    user_id: params.actorUserId,
  })

  const { error: bumpErr } = await serviceClient.rpc('chat_bump_unread_for_recipients', {
    p_thread_id: params.threadId,
    p_sender_id: params.actorUserId,
  })
  if (bumpErr) console.error('chat_bump_unread_for_recipients (scheduled_call)', bumpErr)

  return message as {
    id: string
    thread_id: string
    sender_id: string
    content: string
    created_at: string
    updated_at?: string
    message_type: string
    metadata: Record<string, unknown>
    is_deleted: boolean
  }
}
