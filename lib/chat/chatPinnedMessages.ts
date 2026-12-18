import type { SupabaseClient } from '@supabase/supabase-js'
import { isChatThreadAdmin } from '@/lib/chat/chatThreadAdmin'
import { decodeMessageContent } from '@/lib/chat/messageCodec'

/** Stored on `chat_messages.message_type`; UI renders a centered system line. */
export const MESSAGE_PINNED = 'message_pinned'

/** WhatsApp-style cap on pinned messages per thread. */
export const MAX_PINNED_MESSAGES_PER_THREAD = 3

export const PIN_DURATION_OPTIONS = [
  { value: 24 * 60 * 60, label: '24 hours' },
  { value: 7 * 24 * 60 * 60, label: '7 days' },
  { value: 0, label: 'Always' },
] as const

export type PinDurationSec = (typeof PIN_DURATION_OPTIONS)[number]['value']

const ALLOWED_PIN_DURATIONS = new Set<number>(
  PIN_DURATION_OPTIONS.map((o) => o.value)
)

export function normalizePinDurationSec(raw: unknown): PinDurationSec | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || !ALLOWED_PIN_DURATIONS.has(n)) return null
  return n as PinDurationSec
}

export function computePinExpiresAt(
  durationSec: PinDurationSec | null | undefined,
  from: Date = new Date()
): string | null {
  if (!durationSec || durationSec <= 0) return null
  return new Date(from.getTime() + durationSec * 1000).toISOString()
}

export function pinDurationLabel(durationSec: number | null | undefined): string {
  if (!durationSec) return 'Always'
  const match = PIN_DURATION_OPTIONS.find((o) => o.value === durationSec)
  return match?.label ?? 'Always'
}

const NON_PINNABLE_MESSAGE_TYPES = new Set([
  'initiated',
  'ringing',
  'active',
  'declined',
  'ended',
  'missed',
  'failed',
  'accepted_on_another_device',
  'call_notification',
  'hand_raised',
  'reaction',
  'screen_share_started',
  'screen_share_stopped',
  'group_member_joined',
  'group_member_left',
  'marketplace_system',
  'disappearing_messages',
  'scheduled_call',
  MESSAGE_PINNED,
])

export function isMessagePinnedType(t: string | undefined): boolean {
  return t === MESSAGE_PINNED
}

export function isPinnableMessageType(messageType: string | undefined): boolean {
  const t = (messageType || 'text').toLowerCase()
  return !NON_PINNABLE_MESSAGE_TYPES.has(t)
}

/**
 * Direct/marketplace: any participant. Group: admins (and co_admin/manager) only.
 */
export async function canPinMessagesInThread(
  serviceClient: SupabaseClient,
  userId: string,
  threadId: string
): Promise<boolean> {
  const { data: thread, error } = await serviceClient
    .from('chat_threads')
    .select('type, group_id')
    .eq('id', threadId)
    .maybeSingle()

  if (error) throw error
  if (!thread) return false

  const isGroup =
    thread.type === 'group' ||
    (typeof thread.group_id === 'string' && thread.group_id.trim().length > 0)

  if (!isGroup) return true
  return isChatThreadAdmin(serviceClient, userId, threadId)
}

export function formatPinSystemContent(params: {
  actorName: string
  pinned: boolean
}): string {
  const who = params.actorName.trim() || 'Someone'
  return params.pinned
    ? `${who} pinned a message`
    : `${who} unpinned a message`
}

export function pinSystemContentForViewer(params: {
  actorName?: string | null
  pinned: boolean
  isOwnMessage: boolean
}): string {
  const who = params.isOwnMessage
    ? 'You'
    : (params.actorName?.trim() || 'Someone')
  return formatPinSystemContent({
    actorName: who,
    pinned: params.pinned,
  })
}

export async function insertPinSystemMessage(
  serviceClient: SupabaseClient,
  params: {
    threadId: string
    actorUserId: string
    pinnedMessageId: string
    pinned: boolean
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

  const content = formatPinSystemContent({
    actorName: displayName,
    pinned: params.pinned,
  })
  const now = new Date().toISOString()

  const { data: message, error } = await serviceClient
    .from('chat_messages')
    .insert({
      thread_id: params.threadId,
      sender_id: params.actorUserId,
      content,
      message_type: MESSAGE_PINNED,
      metadata: {
        event: params.pinned ? 'pinned' : 'unpinned',
        pinned_message_id: params.pinnedMessageId,
        actor_name: displayName,
      },
    })
    .select(
      'id, thread_id, sender_id, content, created_at, updated_at, message_type, metadata, is_deleted'
    )
    .single()

  if (error || !message) {
    console.error('insertPinSystemMessage:', error)
    return null
  }

  await serviceClient
    .from('chat_threads')
    .update({
      last_message_preview: content,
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
  if (bumpErr) console.error('chat_bump_unread_for_recipients (pin)', bumpErr)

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

const isDeletedForUser = (deletedFor: unknown, userId: string): boolean =>
  Array.isArray(deletedFor) && deletedFor.includes(userId)

/** Hydrated pinned rows for inclusion on GET /messages (no separate pin list API). */
export async function loadPinnedMessagesForThread(
  serviceClient: SupabaseClient,
  threadId: string,
  userId: string
): Promise<{
  pins: Array<{
    message_id: string
    pinned_by: string | null
    pinned_at: string | null
    expires_at: string | null
  }>
  pinned_messages: Array<Record<string, unknown>>
  can_pin: boolean
}> {
  const can_pin = await canPinMessagesInThread(serviceClient, userId, threadId)

  const nowIso = new Date().toISOString()

  // Opportunistically drop expired pins for this thread.
  await serviceClient
    .from('chat_pinned_messages')
    .delete()
    .eq('thread_id', threadId)
    .not('expires_at', 'is', null)
    .lte('expires_at', nowIso)

  const { data: pinRows, error: pinsError } = await serviceClient
    .from('chat_pinned_messages')
    .select('message_id, pinned_by, pinned_at, expires_at')
    .eq('thread_id', threadId)
    .order('pinned_at', { ascending: false })
    .limit(MAX_PINNED_MESSAGES_PER_THREAD + 5)

  if (pinsError) throw pinsError

  const nowMs = Date.parse(nowIso)
  const pins = (pinRows || [])
    .filter((row) => {
      const expiresAt = row.expires_at as string | null
      if (!expiresAt) return true
      const ms = Date.parse(expiresAt)
      return Number.isFinite(ms) && ms > nowMs
    })
    .slice(0, MAX_PINNED_MESSAGES_PER_THREAD)
    .map((row) => ({
      message_id: row.message_id as string,
      pinned_by: (row.pinned_by as string | null) ?? null,
      pinned_at: (row.pinned_at as string | null) ?? null,
      expires_at: (row.expires_at as string | null) ?? null,
    }))

  if (pins.length === 0) {
    return { pins: [], pinned_messages: [], can_pin }
  }

  const messageIds = pins.map((p) => p.message_id)
  const { data: messages, error: messagesError } = await serviceClient
    .from('chat_messages')
    .select(`
      id,
      thread_id,
      sender_id,
      content,
      created_at,
      message_type,
      metadata,
      view_once,
      is_deleted,
      deleted_for,
      expires_at,
      ciphertext,
      e2ee_version,
      sender:profiles!chat_messages_sender_id_fkey(id, username, full_name, avatar_url)
    `)
    .eq('thread_id', threadId)
    .in('id', messageIds)
    .eq('is_deleted', false)

  if (messagesError) throw messagesError

  const { data: attachments } = await serviceClient
    .from('message_attachments')
    .select('id, message_id, file_name, file_size, file_type, file_url')
    .in('message_id', messageIds)

  const audioMessageIds = new Set(
    (attachments || [])
      .filter((attachment) => {
        const fileType = String(attachment.file_type || '').toLowerCase()
        const fileName = String(attachment.file_name || '').toLowerCase()
        return (
          fileType.startsWith('audio/') ||
          /\.(mp3|m4a|wav|ogg|aac|webm|flac)$/.test(fileName)
        )
      })
      .map((attachment) => attachment.message_id)
  )

  const visibleMessages = new Map(
    (messages || [])
      .filter((message) => {
        if (isDeletedForUser(message.deleted_for, userId)) return false
        if (
          typeof message.expires_at === 'string' &&
          Date.parse(message.expires_at) <= Date.now()
        ) {
          return false
        }
        return true
      })
      .map((message) => [message.id as string, message])
  )

  const pinned_messages = (
    await Promise.all(
      pins.map(async (pin) => {
        const message = visibleMessages.get(pin.message_id)
        if (!message) return null

        let content = ''
        if (message.view_once) {
          content = 'View-once message'
        } else if (
          audioMessageIds.has(message.id) ||
          ['audio', 'voice', 'voice_note'].includes(
            String(message.message_type || '').toLowerCase()
          )
        ) {
          content = ''
        } else if (message.ciphertext && message.e2ee_version) {
          content = 'Encrypted message'
        } else {
          content = await decodeMessageContent(
            threadId,
            String(message.content || '')
          )
        }

        const metadata =
          message.metadata && typeof message.metadata === 'object' &&
          !Array.isArray(message.metadata)
            ? message.metadata
            : {}
        const voiceDurationSeconds =
          typeof (metadata as { voiceDurationSeconds?: number }).voiceDurationSeconds === 'number' &&
          Number.isFinite((metadata as { voiceDurationSeconds: number }).voiceDurationSeconds) &&
          (metadata as { voiceDurationSeconds: number }).voiceDurationSeconds > 0
            ? (metadata as { voiceDurationSeconds: number }).voiceDurationSeconds
            : undefined
        const messageAttachments = message.view_once
          ? []
          : (attachments || [])
              .filter((attachment) => attachment.message_id === message.id)
              .map((attachment) => {
                const mimeType = String(attachment.file_type || '')
                return {
                  id: attachment.id,
                  name: attachment.file_name || 'Attachment',
                  url: attachment.file_url || '',
                  type: mimeType.startsWith('image/')
                    ? 'image'
                    : mimeType.startsWith('video/')
                      ? 'video'
                      : 'file',
                  size: Number(attachment.file_size) || 0,
                  mimeType,
                  durationSeconds: voiceDurationSeconds,
                }
              })
        const sender = Array.isArray(message.sender)
          ? message.sender[0]
          : message.sender

            return {
          id: message.id,
          thread_id: message.thread_id,
          sender_id: message.sender_id,
          content,
          created_at: message.created_at,
          pinned_at: pin.pinned_at,
          pinned_by: pin.pinned_by,
          pin_expires_at: pin.expires_at,
          message_type: message.message_type || 'text',
          metadata,
          read_by: [],
          attachments: messageAttachments,
          is_pinned: true,
          ciphertext: message.ciphertext ?? null,
          e2ee_version: message.e2ee_version ?? null,
          sender: sender
            ? {
                id: sender.id,
                name: sender.full_name || sender.username || 'Loading...',
                avatarUrl: sender.avatar_url || undefined,
              }
            : undefined,
        }
      })
    )
  ).filter(Boolean) as Array<Record<string, unknown>>

  return { pins, pinned_messages, can_pin }
}
