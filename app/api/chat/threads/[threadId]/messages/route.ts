import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { requireUnlockedLockedThread } from '@/lib/chat/chatLock'
import { blockStateErrorMessage, getThreadBlockState } from '@/lib/chat/chatThreadBlock'
import {
  getRelationships,
  filterReadByForViewer,
} from '@/lib/privacy'
import { assertCanMessageThread } from '@/lib/privacy/chat'
import { privacyDecisionResponse } from '@/lib/privacy/http'
import {
  attachmentsAreViewOnceEligible,
  detectViewOnceKind,
  sanitizeViewOnceMessage,
  viewOnceThreadPreview,
} from '@/lib/chat/chatViewOnce'
import {
  computeMessageExpiresAt,
  normalizeDisappearingDurationSec,
  purgeExpiredMessagesForThread,
} from '@/lib/chat/chatDisappearingMessages'
import { loadPinnedMessagesForThread } from '@/lib/chat/chatPinnedMessages'
import { isEncodedMessage } from '@/lib/chat/messageCodec'
import {
  filterAttachmentsForUser,
  stripHiddenAttachmentMetadata,
} from '@/lib/chat/chatDeletedFor'
import { isMessageE2eeEnabledForUser } from '@/lib/message-e2ee/flag'
import { mergeLinkPreviewMetadata, resolveStoredLinkPreview } from '@/lib/link-preview/stored'

/** Explicit columns for list/send responses - avoids select * (ciphertext still included for E2EE). */
const MESSAGE_SELECT = `
  id,
  thread_id,
  sender_id,
  content,
  created_at,
  updated_at,
  message_type,
  metadata,
  is_deleted,
  is_edited,
  is_forward,
  deleted_for,
  deleted_at,
  reply_to_id,
  view_once,
  view_once_opened,
  view_once_opened_at,
  view_once_opened_by,
  expires_at,
  ciphertext,
  sender_device_id,
  e2ee_version,
  sender:profiles!chat_messages_sender_id_fkey(id, username, full_name, avatar_url)
`

/** Lightweight select for call-signal dedupe lookups (POST path only). */
const MESSAGE_DEDUP_SELECT = `
  id,
  thread_id,
  sender_id,
  content,
  created_at,
  updated_at,
  message_type,
  metadata,
  is_deleted,
  deleted_for,
  ciphertext,
  sender_device_id,
  e2ee_version,
  sender:profiles!chat_messages_sender_id_fkey(id, username, full_name, avatar_url)
`

const isValidIsoTimestamp = (value: string): boolean => {
  const ms = Date.parse(value)
  return Number.isFinite(ms)
}

const isValidUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)

/** Same rule as media gallery - avoid brittle PostgREST uuid[] `cs` filters. */
const isDeletedForUser = (deletedFor: unknown, userId: string): boolean =>
  Array.isArray(deletedFor) && deletedFor.includes(userId)

type RouteContext = { params: Promise<{ threadId: string }> }
const DEDUPED_CALL_SIGNAL_TYPES = new Set([
  'active',
  'declined',
  'missed',
  'ended',
  'failed',
])
const ROOM_FALLBACK_DEDUPE_WINDOW_MS = 5 * 60 * 1000
const TERMINAL_CONFLICT_WINDOW_MS = 90 * 1000
const MAX_MESSAGE_KEYWORD_LENGTH = 200
const CALL_TERMINAL_CONFLICT_TYPES = ['declined', 'ended'] as const
type CallIdentity = { callId: string; roomId: string }

const normalizeCallIdentityValue = (value: unknown): string => (
  typeof value === 'string' ? value.trim() : ''
)

const extractCallIdentity = (meta: unknown): CallIdentity => {
  if (!meta || typeof meta !== 'object') return { callId: '', roomId: '' }
  const metadata = meta as Record<string, unknown>
  const callId = normalizeCallIdentityValue(metadata.callId) || normalizeCallIdentityValue(metadata.call_id)
  const roomId = normalizeCallIdentityValue(metadata.roomId) || normalizeCallIdentityValue(metadata.room_id)
  return { callId, roomId }
}

const isSameCallIdentity = (
  incomingIdentity: CallIdentity,
  existingIdentity: CallIdentity,
  existingCreatedAt: string
): boolean => {
  if (incomingIdentity.callId && existingIdentity.callId) {
    return incomingIdentity.callId === existingIdentity.callId
  }
  if (incomingIdentity.roomId && existingIdentity.roomId) {
    if (incomingIdentity.roomId !== existingIdentity.roomId) return false
    const existingTs = new Date(existingCreatedAt).getTime()
    return Number.isFinite(existingTs) && (Date.now() - existingTs) <= ROOM_FALLBACK_DEDUPE_WINDOW_MS
  }

  // Last fallback when metadata is incomplete on either side: short time window in same thread.
  const existingTs = new Date(existingCreatedAt).getTime()
  return Number.isFinite(existingTs) && (Date.now() - existingTs) <= TERMINAL_CONFLICT_WINDOW_MS
}

const loadSignalEnvelopes = async (serviceClient: any, message: any, readerId: string) => {
  if (message?.e2ee_version !== 3) return message
  const { data } = await serviceClient
    .from('signal_message_envelopes')
    .select('recipient_user_id, recipient_device_id, message_type, ciphertext')
    .eq('message_id', message.id)
    .eq('recipient_user_id', readerId)
  const envelopes = (data || []).map((row: any) => ({
    recipient_user_id: row.recipient_user_id as string,
    recipient_device_id: row.recipient_device_id as string,
    type: Number(row.message_type),
    body: row.ciphertext as string,
  }))
  if (envelopes.length === 1) {
    return {
      ...message,
      envelopes,
      ciphertext: envelopes[0].body,
    }
  }
  return { ...message, envelopes }
}

const enrichMessageResponse = async (serviceClient: any, message: any, fallbackReaderId: string) => {
  const [readsRes, attachmentsRes, withEnvelopes] = await Promise.all([
    serviceClient.from('message_reads').select('user_id').eq('message_id', message.id),
    serviceClient
      .from('message_attachments')
      .select('id, message_id, file_name, file_size, file_type, file_url')
      .eq('message_id', message.id),
    loadSignalEnvelopes(serviceClient, message, fallbackReaderId),
  ])
  const rawReadBy = (readsRes.data || []).map((r: any) => r.user_id)
  const readerIds = [...new Set([...rawReadBy, fallbackReaderId])]
  const relationships = await getRelationships(fallbackReaderId, readerIds, serviceClient)
  const readBy = filterReadByForViewer(readerIds, fallbackReaderId, relationships)
  return sanitizeViewOnceMessage({
    ...withEnvelopes,
    read_by: readBy.length ? readBy : [fallbackReaderId],
    attachments: attachmentsRes.data || [],
    reactions: [],
  })
}

const findMatchingCallSignal = (messages: any[], incomingIdentity: CallIdentity) => {
  return messages.find((m: any) => {
    const existingIdentity = extractCallIdentity(m?.metadata)
    return isSameCallIdentity(incomingIdentity, existingIdentity, m.created_at)
  })
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const lockedDenial = await requireUnlockedLockedThread(request, serviceClient, user.id, threadId)
    if (lockedDenial) return lockedDenial

    await purgeExpiredMessagesForThread(serviceClient, threadId)

    const { searchParams } = new URL(request.url)
    const parsedLimit = parseInt(searchParams.get('limit') || '20', 10)
    const parsedPage = parseInt(searchParams.get('page') || '0', 10)
    const limit = Number.isNaN(parsedLimit) ? 20 : Math.min(Math.max(parsedLimit, 1), 100)
    const page = Number.isNaN(parsedPage) ? 0 : Math.max(parsedPage, 0)
    const beforeRaw = (searchParams.get('before') || '').trim()
    const beforeIdRaw = (searchParams.get('before_id') || '').trim()
    const before =
      beforeRaw && isValidIsoTimestamp(beforeRaw) ? beforeRaw : ''
    const beforeId =
      beforeIdRaw && isValidUuid(beforeIdRaw) ? beforeIdRaw : ''
    const useCursor = before.length > 0
    const from = page * limit
    const to = from + limit - 1
    // Fetch one extra row to determine hasMore without an exact COUNT(*).
    const fetchLimit = limit + 1

    const keywordRaw = (searchParams.get('keyword') ?? searchParams.get('q') ?? '').trim()
    const keyword =
      keywordRaw.length > MAX_MESSAGE_KEYWORD_LENGTH
        ? keywordRaw.slice(0, MAX_MESSAGE_KEYWORD_LENGTH)
        : keywordRaw

    let messagesQuery = serviceClient
      .from('chat_messages')
      .select(MESSAGE_SELECT)
      .eq('thread_id', threadId)
      .eq('is_deleted', false)

    if (keyword.length > 0) {
      const pattern = `%${keyword.replace(/[(),"]/g, '')}%`
      const storedMatch = `content.ilike.${pattern},content.like.e2ee1.%`
      messagesQuery = messagesQuery.or(storedMatch)
    }

    if (useCursor) {
      // Cursor: messages strictly older than (before, before_id) tie-break.
      if (beforeId) {
        messagesQuery = messagesQuery.or(
          `created_at.lt."${before}",and(created_at.eq."${before}",id.lt.${beforeId})`
        )
      } else {
        messagesQuery = messagesQuery.lt('created_at', before)
      }
      messagesQuery = messagesQuery
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(fetchLimit)
    } else if (keyword.length > 0 || page > 0) {
      // Keyword / legacy offset pages still use range; skip exact count below.
      messagesQuery = messagesQuery
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to + 1)
    } else {
      // Initial load: newest N messages.
      messagesQuery = messagesQuery
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(fetchLimit)
    }

    const messagesRes = await messagesQuery
    const { data: messages, error } = messagesRes

    if (error) return errorResponse(error.message, 400)
    const rawList = messages || []
    const hasMore = rawList.length > limit
    const pageRows = hasMore ? rawList.slice(0, limit) : rawList
    // Filter delete-for-me in app code (PostgREST uuid[] contains filters are unreliable).
    const list = pageRows.filter((m: any) => !isDeletedForUser(m?.deleted_for, user.id))

    // Full pin banner payload only on the initial page. Cursor/offset pages only need
    // is_pinned flags for rows in that page (keeps pagination cheap and stable).
    const isInitialPage = !useCursor && page === 0 && keyword.length === 0
    const pinnedBundlePromise = isInitialPage
      ? loadPinnedMessagesForThread(serviceClient, threadId, user.id).catch(
          (err: unknown) => {
            console.error('loadPinnedMessagesForThread:', err)
            return {
              pins: [] as Array<{
                message_id: string
                pinned_by: string | null
                pinned_at: string | null
                expires_at: string | null
              }>,
              pinned_messages: [] as Array<Record<string, unknown>>,
              can_pin: false,
            }
          }
        )
      : Promise.resolve(null)

    if (list.length === 0) {
      const pinnedBundle = await pinnedBundlePromise
      return jsonResponse({
        data: [],
        page,
        pageSize: limit,
        hasMore: false,
        nextCursor: null,
        ...(pinnedBundle
          ? {
              pinned_messages: pinnedBundle.pinned_messages,
              can_pin: pinnedBundle.can_pin,
            }
          : {}),
      })
    }

    const messageIds = list.map((m: any) => m.id)
    const [readsRes, attachmentsRes, reactionsRes, starsRes, pinnedBundle, pagePinsRes] =
      await Promise.all([
        serviceClient.from('message_reads').select('message_id, user_id').in('message_id', messageIds),
        serviceClient
          .from('message_attachments')
          .select('id, message_id, file_name, file_size, file_type, file_url')
          .in('message_id', messageIds),
        serviceClient.from('message_reactions').select('message_id, emoji, user_id').in('message_id', messageIds),
        serviceClient
          .from('chat_message_stars')
          .select('message_id')
          .eq('user_id', user.id)
          .in('message_id', messageIds),
        pinnedBundlePromise,
        // Lightweight pin flags for this page (also used when full bundle is skipped).
        serviceClient
          .from('chat_pinned_messages')
          .select('message_id, pinned_by, pinned_at, expires_at')
          .eq('thread_id', threadId)
          .in('message_id', messageIds),
      ])

    if (reactionsRes.error) return errorResponse(reactionsRes.error.message, 400)
    if (starsRes.error) return errorResponse(starsRes.error.message, 400)
    if (pagePinsRes.error) return errorResponse(pagePinsRes.error.message, 400)

    const starredMessageIds = new Set(
      (starsRes.data || [])
        .map((row: { message_id?: string }) => row.message_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
    const nowMs = Date.now()
    const pinByMessageId = new Map(
      (pagePinsRes.data || [])
        .filter((row: { message_id?: string; expires_at?: string | null }) => {
          if (typeof row.message_id !== 'string') return false
          if (
            typeof row.expires_at === 'string' &&
            Date.parse(row.expires_at) <= nowMs
          ) {
            return false
          }
          return true
        })
        .map(
          (row: {
            message_id: string
            pinned_by?: string
            pinned_at?: string
            expires_at?: string | null
          }) => [
            row.message_id,
            {
              pinned_by: row.pinned_by ?? null,
              pinned_at: row.pinned_at ?? null,
              expires_at: row.expires_at ?? null,
            },
          ]
        )
    )

    const readByMessage = new Map<string, string[]>()
    for (const r of readsRes.data || []) {
      const arr = readByMessage.get(r.message_id) || []
      arr.push(r.user_id)
      readByMessage.set(r.message_id, arr)
    }
    const attachmentsByMessage = new Map<string, any[]>()
    for (const a of attachmentsRes.data || []) {
      const arr = attachmentsByMessage.get(a.message_id) || []
      arr.push(a)
      attachmentsByMessage.set(a.message_id, arr)
    }

    const reactionsByMessage = new Map<string, Map<string, { count: number; user_reacted: boolean }>>()
    for (const reaction of reactionsRes.data || []) {
      if (!reactionsByMessage.has(reaction.message_id)) {
        reactionsByMessage.set(reaction.message_id, new Map())
      }
      const reactionMap = reactionsByMessage.get(reaction.message_id)!
      const existing = reactionMap.get(reaction.emoji) || { count: 0, user_reacted: false }
      reactionMap.set(reaction.emoji, {
        count: existing.count + 1,
        user_reacted: existing.user_reacted || reaction.user_id === user.id,
      })
    }

    const allReaderIds = [...new Set((readsRes.data || []).map((r: { user_id: string }) => r.user_id))]
    const readRelationships = await getRelationships(user.id, allReaderIds, serviceClient)

    const formatted = list.map((m: any) => {
      const reactionMap = reactionsByMessage.get(m.id) || new Map()
      const reactions = Array.from(reactionMap.entries())
        .map(([emoji, details]) => ({
          emoji,
          count: details.count,
          user_reacted: details.user_reacted,
        }))
        .sort((a, b) => b.count - a.count)
      const pin = pinByMessageId.get(m.id)
      return sanitizeViewOnceMessage({
        ...m,
        read_by: filterReadByForViewer(readByMessage.get(m.id) || [], user.id, readRelationships),
        attachments: filterAttachmentsForUser(
          attachmentsByMessage.get(m.id) || [],
          m.metadata,
          user.id
        ),
        metadata: stripHiddenAttachmentMetadata(m.metadata),
        reactions,
        is_starred: starredMessageIds.has(m.id),
        is_pinned: Boolean(pin),
        pinned_by: pin?.pinned_by ?? null,
        pinned_at: pin?.pinned_at ?? null,
        pin_expires_at: pin?.expires_at ?? null,
      })
    })
    // Preserve natural chat display (oldest -> newest) inside the fetched page.
    const chronological = [...formatted].reverse()
    const oldest = chronological[0]
    const nextCursor =
      hasMore && oldest
        ? { before: oldest.created_at as string, before_id: oldest.id as string }
        : null

    return jsonResponse({
      data: chronological,
      page,
      pageSize: limit,
      hasMore,
      nextCursor,
      ...(pinnedBundle
        ? {
            pinned_messages: pinnedBundle.pinned_messages,
            can_pin: pinnedBundle.can_pin,
          }
        : {}),
    })
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to fetch messages', 500)
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const body = await request.json()
    const content = body.content as string
    const message_type = body.message_type as string | undefined
    const metadata = body.metadata as Record<string, unknown> | undefined
    const attachments = body.attachments as { name: string; size: number; mimeType: string; url: string }[] | undefined
    const reply_to_id = body.reply_to_id as string | undefined
    const is_forward = body.is_forward as boolean | undefined
    const wantsViewOnce = body.view_once === true

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const blockState = await getThreadBlockState(serviceClient, threadId, user.id)
    const blockMessage = blockStateErrorMessage(blockState)
    if (blockMessage) {
      return errorResponse(blockMessage, 403)
    }

    const messageDecision = await assertCanMessageThread(serviceClient, user.id, threadId)
    const messageDenied = privacyDecisionResponse(messageDecision)
    if (messageDenied) return messageDenied

    const {
      checkParentalRestriction,
      isThreadWithFamilyParent,
      parentalDecisionResponse,
      recordActivityEvent,
      resolveParentalMessageKind,
    } = await import('@/lib/family')
    // Child/teen may always message a family parent even when messaging is locked.
    const messagingParent = await isThreadWithFamilyParent(serviceClient, user.id, threadId)
    if (!messagingParent) {
      const parentalMessageKind = resolveParentalMessageKind({
        message_type,
        content,
        attachments,
        metadata: metadata && typeof metadata === 'object' ? metadata : null,
      })
      const parental = await checkParentalRestriction(serviceClient, user.id, 'messaging', {
        messageKind: parentalMessageKind,
      })
      const parentalDenied = parentalDecisionResponse(parental)
      if (parentalDenied) return parentalDenied
      // Screen-time gate (only when enabled for managed child/teen)
      const screenGate = await checkParentalRestriction(serviceClient, user.id, 'screen_time')
      const screenDenied = parentalDecisionResponse(screenGate)
      if (screenDenied) return screenDenied
    }

    let safeContent = typeof content === 'string' ? content : ''
    const e2eeVersionRaw = body.e2ee_version === 2 || body.e2ee_version === '2'
      ? 2
      : body.e2ee_version === 3 || body.e2ee_version === '3'
        ? 3
        : null
    const wantsE2ee = e2eeVersionRaw === 2 || e2eeVersionRaw === 3
    let sealedCiphertext = ''
    let sealedDeviceId = ''
    let signalEnvelopes: Array<{
      recipient_user_id: string
      recipient_device_id: string
      type: number
      body: string
    }> = []
    if (wantsE2ee) {
      if (!isMessageE2eeEnabledForUser(user.id)) {
        return errorResponse('End-to-end encryption is not enabled for this account', 403)
      }
      sealedCiphertext = typeof body.ciphertext === 'string' ? body.ciphertext : ''
      sealedDeviceId = typeof body.sender_device_id === 'string' ? body.sender_device_id : ''
      if (e2eeVersionRaw === 3 && Array.isArray(body.envelopes)) {
        signalEnvelopes = body.envelopes
          .map((item: unknown) => {
            if (!item || typeof item !== 'object') return null
            const row = item as Record<string, unknown>
            const recipientUserId = typeof row.recipient_user_id === 'string' ? row.recipient_user_id : ''
            const recipientDeviceId =
              typeof row.recipient_device_id === 'string' ? row.recipient_device_id : ''
            const type = typeof row.type === 'number' ? row.type : Number(row.type)
            const envelopeBody = typeof row.body === 'string' ? row.body : ''
            if (!recipientUserId || !recipientDeviceId || !envelopeBody || (type !== 1 && type !== 3)) {
              return null
            }
            if (envelopeBody.length > 200_000) return null
            return {
              recipient_user_id: recipientUserId,
              recipient_device_id: recipientDeviceId,
              type,
              body: envelopeBody,
            }
          })
          .filter(Boolean) as typeof signalEnvelopes
      }
      if (e2eeVersionRaw === 3) {
        // Ciphertext must be a raw Signal body, never a JSON pack.
        if (sealedCiphertext.trim().startsWith('{')) {
          return errorResponse('Encrypted message ciphertext must be the Signal body only', 400)
        }
        if (signalEnvelopes.length > 0) {
          sealedCiphertext = signalEnvelopes[0]!.body
        }
        if (!sealedCiphertext || !sealedDeviceId || sealedCiphertext.length > 200_000) {
          return errorResponse('Encrypted message is missing its ciphertext', 400)
        }
      } else if (!sealedCiphertext || !sealedDeviceId || sealedCiphertext.length > 500_000) {
        return errorResponse('Encrypted message is missing its ciphertext', 400)
      }
      safeContent = ''
    }
    const hasAttachments = Boolean(attachments && attachments.length > 0)
    if (wantsViewOnce) {
      if (!hasAttachments || !attachmentsAreViewOnceEligible(attachments || [])) {
        return errorResponse('View Once can only be used with photos or videos', 400)
      }
      if (is_forward) {
        return errorResponse('View Once messages cannot be forwarded', 400)
      }
    }
    const viewOnceKind = wantsViewOnce ? detectViewOnceKind(attachments || []) : null
    let storedMetadata: Record<string, unknown> | null = wantsViewOnce
      ? {
          ...(metadata && typeof metadata === 'object' ? metadata : {}),
          view_once: true,
          view_once_kind: viewOnceKind,
        }
      : (metadata as Record<string, unknown> | null) || null
    if (storedMetadata) {
      delete storedMetadata.sealed
      delete storedMetadata.e2eeKey
      delete storedMetadata.attachmentKey
    }
    const incomingPreview =
      metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>).linkPreview : undefined
    const encoded = isEncodedMessage(safeContent)
    const resolvedPreview = await resolveStoredLinkPreview(
      wantsE2ee || encoded ? '' : safeContent,
      incomingPreview,
      { allowOrphanUrl: wantsE2ee || encoded }
    )
    storedMetadata = mergeLinkPreviewMetadata(storedMetadata, resolvedPreview)
    let preview = wantsViewOnce && viewOnceKind
      ? viewOnceThreadPreview(viewOnceKind, false)
      : isEncodedMessage(safeContent)
        ? safeContent
        : safeContent.length > 100
          ? safeContent.slice(0, 97) + '...'
          : (safeContent || (hasAttachments ? 'Shared an attachment' : ''))
    if (wantsE2ee && !(wantsViewOnce && viewOnceKind)) {
      preview = '🔒 Encrypted message'
    }
    const now = new Date().toISOString()
    const normalizedMessageType = message_type || 'text'
    const incomingIdentity = extractCallIdentity(metadata)

    const { data: threadTimer } = await serviceClient
      .from('chat_threads')
      .select('disappearing_duration_sec')
      .eq('id', threadId)
      .maybeSingle()
    const disappearingDurationSec = normalizeDisappearingDurationSec(
      threadTimer?.disappearing_duration_sec
    )
    const skipDisappearingExpiry =
      DEDUPED_CALL_SIGNAL_TYPES.has(normalizedMessageType) ||
      normalizedMessageType === 'initiated' ||
      normalizedMessageType === 'ringing' ||
      normalizedMessageType === 'failed' ||
      normalizedMessageType === 'call_notification' ||
      normalizedMessageType === 'accepted_on_another_device' ||
      normalizedMessageType === 'group_member_joined' ||
      normalizedMessageType === 'group_member_left' ||
      normalizedMessageType === 'disappearing_messages' ||
      normalizedMessageType === 'scheduled_call' ||
      normalizedMessageType === 'marketplace_system'
    const messageExpiresAt = skipDisappearingExpiry
      ? null
      : computeMessageExpiresAt(disappearingDurationSec, new Date(now))

    if (DEDUPED_CALL_SIGNAL_TYPES.has(normalizedMessageType)) {
      const { data: sameTypeMessages, error: sameTypeError } = await serviceClient
        .from('chat_messages')
        .select(MESSAGE_DEDUP_SELECT)
        .eq('thread_id', threadId)
        .eq('message_type', normalizedMessageType)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(30)

      if (!sameTypeError && sameTypeMessages?.length) {
        const existingMatch = findMatchingCallSignal(sameTypeMessages, incomingIdentity)

        if (existingMatch) {
          const data = await enrichMessageResponse(serviceClient, existingMatch, user.id)
          return jsonResponse({ data }, 200)
        }
      }
    }

    // Conflict rule: if call is already declined/ended, do not store missed for same call.
    if (normalizedMessageType === 'missed') {
      const { data: terminalConflictMessages, error: terminalConflictError } = await serviceClient
        .from('chat_messages')
        .select(MESSAGE_DEDUP_SELECT)
        .eq('thread_id', threadId)
        .in('message_type', [...CALL_TERMINAL_CONFLICT_TYPES])
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(30)

      if (!terminalConflictError && terminalConflictMessages?.length) {
        const conflictMatch = findMatchingCallSignal(terminalConflictMessages, incomingIdentity)

        if (conflictMatch) {
          const data = await enrichMessageResponse(serviceClient, conflictMatch, user.id)
          return jsonResponse({ data }, 200)
        }
      }
    }

    // If a "missed" row was stored first, a later "ended" for the same call should win (preview + history).
    const isEndedMessageType = normalizedMessageType === 'ended'
    if (isEndedMessageType && (incomingIdentity.callId || incomingIdentity.roomId)) {
      const { data: missedRows, error: missedLookupError } = await serviceClient
        .from('chat_messages')
        .select(MESSAGE_DEDUP_SELECT)
        .eq('thread_id', threadId)
        .in('message_type', ['missed'])
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(30)

      if (!missedLookupError && missedRows?.length) {
        const missedMatch = findMatchingCallSignal(missedRows, incomingIdentity)
        if (missedMatch) {
          const prevMeta =
            missedMatch.metadata && typeof missedMatch.metadata === 'object' && !Array.isArray(missedMatch.metadata)
              ? (missedMatch.metadata as Record<string, unknown>)
              : {}
          const mergedMetadata = { ...prevMeta, ...(metadata || {}) }
          const endedContent =
            safeContent && safeContent.trim() ? safeContent : 'Call ended'
          const endedPreview =
            endedContent.length > 100 ? endedContent.slice(0, 97) + '...' : endedContent

          const { data: upgraded, error: upgradeError } = await serviceClient
            .from('chat_messages')
            .update({
              message_type: 'ended',
              content: endedContent,
              metadata: mergedMetadata,
              updated_at: now,
            })
            .eq('id', missedMatch.id)
            .select(MESSAGE_SELECT)
            .single()

          if (!upgradeError && upgraded) {
            await serviceClient
              .from('chat_threads')
              .update({
                last_message_preview: endedPreview,
                last_message_at: now,
                last_activity_at: now,
                updated_at: now,
              })
              .eq('id', threadId)
            const data = await enrichMessageResponse(serviceClient, upgraded, user.id)
            return jsonResponse({ data }, 200)
          }
        }
      }
    }

    const { data: message, error: msgError } = await serviceClient
      .from('chat_messages')
      .insert({
        thread_id: threadId,
        sender_id: user.id,
        content: safeContent,
        message_type: normalizedMessageType,
        metadata: storedMetadata,
        reply_to_id: reply_to_id || null,
        ...(typeof is_forward === 'boolean' ? { is_forward } : {}),
        ...(wantsViewOnce ? { view_once: true } : {}),
        ...(messageExpiresAt ? { expires_at: messageExpiresAt } : {}),
        ...(wantsE2ee
          ? {
              ciphertext: sealedCiphertext,
              sender_device_id: sealedDeviceId,
              e2ee_version: e2eeVersionRaw,
            }
          : isEncodedMessage(safeContent)
            ? { e2ee_version: 1 }
            : {}),
      })
      .select(MESSAGE_SELECT)
      .single()

    if (msgError || !message) {
      return errorResponse(msgError?.message || 'Failed to send message', 400)
    }

    if (e2eeVersionRaw === 3 && signalEnvelopes.length > 0) {
      const envelopeRows = signalEnvelopes.map((item) => ({
        message_id: message.id,
        recipient_user_id: item.recipient_user_id,
        recipient_device_id: item.recipient_device_id,
        message_type: item.type,
        ciphertext: item.body,
      }))
      const { error: envelopeError } = await serviceClient
        .from('signal_message_envelopes')
        .upsert(envelopeRows, { onConflict: 'message_id,recipient_user_id,recipient_device_id' })
      if (envelopeError) {
        return errorResponse(envelopeError.message || 'Failed to store encrypted envelopes', 400)
      }
    }

    const [readsRes, threadRes, bumpRes] = await Promise.all([
      serviceClient.from('message_reads').insert({ message_id: message.id, user_id: user.id }),
      serviceClient
        .from('chat_threads')
        .update({
          last_message_preview: preview,
          last_message_at: now,
          last_activity_at: now,
          updated_at: now,
        })
        .eq('id', threadId),
      serviceClient.rpc('chat_bump_unread_for_recipients', {
        p_thread_id: threadId,
        p_sender_id: user.id,
      }),
    ])
    if (readsRes.error) return errorResponse(readsRes.error.message, 400)
    if (threadRes.error) return errorResponse(threadRes.error.message, 400)
    if (bumpRes.error) {
      console.error('chat_bump_unread_for_recipients', bumpRes.error)
    }

    if (attachments && attachments.length > 0) {
      await serviceClient.from('message_attachments').insert(
        attachments.map((a) => ({
          message_id: message.id,
          file_name: a.name,
          file_size: a.size,
          file_type: a.mimeType,
          file_url: a.url,
        }))
      )
      // Attachment rows are written after the message insert. Touch the row so
      // realtime clients refetch once the photo or voice file is actually stored.
      await serviceClient
        .from('chat_messages')
        .update({ updated_at: now })
        .eq('id', message.id)
    }

    const { data: attData } = await serviceClient
      .from('message_attachments')
      .select('id, message_id, file_name, file_size, file_type, file_url')
      .eq('message_id', message.id)

    const result = sanitizeViewOnceMessage({
      ...message,
      read_by: [user.id],
      attachments: attData || [],
      reactions: [],
    })

    try {
      await recordActivityEvent(serviceClient, user.id, 'message_sent', 1, { thread_id: threadId })
    } catch {
      // non-fatal - do not affect messaging
    }

    return jsonResponse({ data: result }, 201)
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to send message', 500)
  }
}
