import { supabase } from '@/lib/supabase'
import {
  apiClient,
  isChatLockedError,
  isParentalRestrictedError,
  isPrivacyDeniedError,
} from '@/lib/api-client'
import type { ChatParticipant as BaseParticipant } from "@/shared/types/chat"
import { notificationService } from '@/shared/services/notificationService'
import {
  callSessionInsertToChatMessage,
  callSessionUpdateToChatMessage,
} from '@/features/chat/services/callSessionRealtime'
import { GROUP_MEMBER_JOINED, GROUP_MEMBER_LEFT } from '@/lib/groupChatSystemMessages'
import { MARKETPLACE_SYSTEM, isMarketplaceMessageType } from '@/lib/chat/marketplaceChat'
import { DISAPPEARING_MESSAGES } from '@/lib/chat/chatDisappearingMessages'
import { SCHEDULED_CALL } from '@/lib/chat/scheduledCallMessages'
import { MESSAGE_PINNED } from '@/lib/chat/chatPinnedMessages'
import { decodeMessageContent, encodeMessageContent } from '@/lib/chat/messageCodec'

/** call_sessions.status-aligned message_type values (signaling; excluded from generic chat push). */
const ALL_CALL_SIGNAL_MESSAGE_TYPES: string[] = [
  'initiated', 'ringing', 'active', 'declined', 'ended', 'missed', 'failed',
  'accepted_on_another_device',
]

const SKIP_GENERIC_CHAT_PUSH_MESSAGE_TYPES = new Set<string>([
  ...ALL_CALL_SIGNAL_MESSAGE_TYPES,
  GROUP_MEMBER_JOINED,
  GROUP_MEMBER_LEFT,
  MARKETPLACE_SYSTEM,
  DISAPPEARING_MESSAGES,
  SCHEDULED_CALL,
  MESSAGE_PINNED,
])

export interface ChatParticipant extends BaseParticipant {}

export interface ChatAttachment {
  id: string
  name: string
  url: string
  type: 'image' | 'video' | 'file'
  size: number
  mimeType: string
  durationSeconds?: number
  previewUrl?: string
  /** Present only in memory, and only until the message is sealed. Never send this to the server. */
  sealed?: {
    key: string
    sha256: string
    plainSize: number
    plainName: string
    plainMime: string
  }
}

export interface MessageReactionSummary {
  emoji: string
  count: number
  user_reacted: boolean
}

export interface ChatMessage {
  id: string
  thread_id: string
  sender_id: string
  content: string
  created_at: string
  updated_at?: string
  message_type?: string
  metadata?: Record<string, unknown>
  read_by: string[]
  is_deleted?: boolean
  is_edited?: boolean
  is_forward?: boolean
  deleted_for?: string[] // Array of user IDs who deleted this message for themselves
  deleted_at?: string
  attachments?: ChatAttachment[]
  sender?: ChatParticipant
  reply_to_id?: string
  reactions?: MessageReactionSummary[]
  /** Current user starred this message (private to the starring user). */
  is_starred?: boolean
  /** Thread-shared pin (visible to all participants). */
  is_pinned?: boolean
  pinned_at?: string | null
  pinned_by?: string | null
  /** When set, the pin auto-removes after this time. Null/undefined = Always. */
  pin_expires_at?: string | null
  view_once?: boolean
  view_once_opened?: boolean
  view_once_opened_at?: string | null
  view_once_opened_by?: string | null
  /** When set, message is removed for everyone after this time. */
  expires_at?: string | null
  ciphertext?: string | null
  sender_device_id?: string | null
  e2ee_version?: number | null
  e2ee_locked?: boolean
  /** Per-device Signal bodies for the current user (e2ee_version 3). */
  envelopes?: Array<{
    recipient_user_id: string
    recipient_device_id: string
    type: number
    body: string
  }> | null
}

export function getChatMessageAuthorId(message: Pick<ChatMessage, 'sender_id' | 'sender'>): string {
  const fromRow = typeof message.sender_id === 'string' ? message.sender_id.trim() : ''
  if (fromRow) return fromRow
  const fromSender = message.sender?.id != null ? String(message.sender.id).trim() : ''
  return fromSender
}

export function chatUserIdsEqual(a: string | undefined | null, b: string | undefined | null): boolean {
  const x = typeof a === 'string' ? a.trim() : ''
  const y = typeof b === 'string' ? b.trim() : ''
  if (!x || !y) return false
  return x.toLowerCase() === y.toLowerCase()
}

export interface ChatThread {
  id: string
  name: string
  type: 'direct' | 'group' | 'marketplace' | 'marketplace'
  participants: ChatParticipant[]
  last_message_preview: string | null
  last_message_at: string
  unread_count: number
  /** From current user's `chat_participants.archived` */
  archived?: boolean
  /** From current user's `chat_participants.is_block` */
  is_block?: boolean
  /** Another participant in this thread has blocked the current user */
  blocked_by_other?: boolean
  /** From current user's `chat_participants.pinned` */
  pinned?: boolean
  pinned_at?: string | null
  /** From current user's `chat_participants.is_locked` */
  is_locked?: boolean
  locked_at?: string | null
  /** Suppress push until this time (Always = far-future sentinel). */
  muted_until?: string | null
  /** User-specific favourite; chat also stays in the main list. */
  is_favourite?: boolean
  favourited_at?: string | null
  /**
   * True when this 1:1 thread is with a family parent of the current managed
   * child/teen (parental messaging/call locks do not apply).
   */
  is_parent?: boolean
  created_at: string
  updated_at: string
  /** Set when this thread is the canonical chat for a group */
  group_id?: string | null
  /** Group thread: image URL from linked `groups.banner_url` when present */
  banner_url?: string | null
  /** Marketplace thread: linked listing */
  product_id?: string | null
  product_title?: string | null
  product_image?: string | null
  seller_id?: string | null
  /** Thread timer for new messages: 86400 | 604800 | 7776000, or null/undefined when off. */
  disappearing_duration_sec?: number | null
}

export interface CreateThreadOptions {
  participant_ids: string[]
  participants?: ChatParticipant[]
  type?: 'direct' | 'group' | 'marketplace'
  title?: string | null
  name?: string
  group_id?: string
  metadata?: Record<string, unknown>
  openInDock?: boolean
}

export interface SendMessageOptions {
  content: string
  attachments?: ChatAttachment[]
  metadata?: Record<string, unknown>
  message_type?: string
  reply_to_id?: string
  is_forward?: boolean
  view_once?: boolean
  /** Already loaded with the thread. Skips a participants request on send. */
  participant_ids?: string[]
}

/** Outbound call signal / system inserts - do not render optimistic “pending” bubbles for these. */
export function shouldSkipOptimisticMessageSend(
  payload?: Pick<SendMessageOptions, 'message_type'>
): boolean {
  const mt = payload?.message_type || 'text'
  if (ALL_CALL_SIGNAL_MESSAGE_TYPES.includes(mt)) return true
  if (mt === GROUP_MEMBER_JOINED || mt === GROUP_MEMBER_LEFT) return true
  if (mt === DISAPPEARING_MESSAGES) return true
  if (mt === MESSAGE_PINNED) return true
  if (isMarketplaceMessageType(mt)) return true
  return false
}

export interface RecentCallParticipant {
  id: string
  name: string
  avatar_url?: string | null
  joined?: boolean
  is_self?: boolean
  is_friend?: boolean
}

export interface RecentCallEntry {
  /** Stable row id for call history (one entry per call session). */
  session_id: string
  thread_id: string
  created_at: string
  message_type: string
  call_direction?: 'outgoing' | 'incoming' | 'missed'
  call_type: 'audio' | 'video'
  metadata?: Record<string, unknown>
  thread_name?: string | null
  thread_type?: string | null
  contact_id?: string | null
  contact_name?: string | null
  contact_avatar_url?: string | null
  banner_url?: string | null
  duration_seconds?: number | null
  participants?: RecentCallParticipant[]
  /** True when this 1:1 call is with a family parent of the current managed child/teen. */
  is_parent?: boolean
}

type ThreadSubscriber = (thread: ChatThread) => void
type MessageSubscriber = (message: ChatMessage) => void
type CallSignalSubscriber = (message: ChatMessage) => void

type ThreadPinnedMeta = {
  messages: ChatMessage[]
  can_pin: boolean
}

/** Latest pinned-message snapshot from GET /messages (no separate pin list API). */
const threadPinnedMetaById = new Map<string, ThreadPinnedMeta>()

function setThreadPinnedMeta(threadId: string, meta: ThreadPinnedMeta) {
  threadPinnedMetaById.set(threadId, meta)
}

export function getThreadPinnedMeta(threadId: string): ThreadPinnedMeta | null {
  return threadPinnedMetaById.get(threadId) ?? null
}

// Subscribers for real-time updates
const threadSubscribers = new Map<string, Set<ThreadSubscriber>>()
const messageSubscribers = new Map<string, Set<MessageSubscriber>>()
const threadMessageChannels = new Map<string, any>()
/** Block postgres_changes delivery for threads the user left (e.g. group chat after leave). */
const deniedRealtimeThreadIds = new Set<string>()

// Real-time subscriptions
let threadsSubscription: any = null
let messagesSubscription: any = null

const notifyThreadSubscribers = (thread: ChatThread) => {
  threadSubscribers.forEach((callbacks, userId) => {
    if (thread.participants.some(p => p.id === userId)) {
      callbacks.forEach((callback) => callback(thread))
    }
  })
}

const notifyMessageSubscribers = async (message: ChatMessage, options?: { skipPush?: boolean }) => {
  const callbacks = messageSubscribers.get(message.thread_id)
  if (callbacks) {
    callbacks.forEach((callback) => callback(message))
  }

  // Send push notification for new messages (excluding call signaling). Skip when skipPush is true
  // (e.g. from the realtime handler) so we only send push once from the sendMessage path.
  if (!options?.skipPush && !SKIP_GENERIC_CHAT_PUSH_MESSAGE_TYPES.has(message.message_type || '')) {
    try {
      const res = await apiClient.get<{ data: { user_id: string }[] } | { user_id: string }[]>(
        `/api/chat/threads/${message.thread_id}/participants`,
        { exclude_user_id: message.sender_id }
      )
      const participants = Array.isArray(res) ? res : (res?.data ?? [])

      if (participants.length > 0) {
        // Deduplicate participant user_ids to avoid sending multiple notifications to the same user
        const uniqueUserIds = [...new Set(participants.map(p => p.user_id))]

        // Get sender name from message or fetch from profile
        const senderName = message.sender?.name || 
                          (message as any).sender?.full_name || 
                          (message as any).sender?.username || 
                          (message as any).sender_name || 
                          'Someone'
        const senderImage =
          message.sender?.avatarUrl ||
          (message as any).sender?.avatar_url ||
          (message as any).sender?.avatarUrl ||
          (message as any).profiles?.avatar_url ||
          ''
        
        const isViewOnce = Boolean(message.view_once)
        const viewOnceVideo = (message.attachments || []).some(
          (a) => a.type === 'video' || (a.mimeType || '').startsWith('video/')
        )
        const encrypted = message.e2ee_version === 2 || message.e2ee_version === 3
        const messagePreview = encrypted
          ? '🔒 New message'
          : isViewOnce
          ? (viewOnceVideo ? 'New video' : 'New photo')
          : (message.content ||
            (message.attachments && message.attachments.length > 0
              ? 'Shared an attachment'
              : 'Sent a message'))

        // Send ONE push notification per unique participant (saves 1 DB record + pushes to all their devices)
        for (const userId of uniqueUserIds) {
          console.log('Sending push notification to participant:', userId)
          try {
            await notificationService.sendNotification({
              user_id: userId,
              title: senderName,
              body: messagePreview,
              notification_type: 'chat_message',
              message_id: message.id,
              sender_image: senderImage || undefined,
              data: {
                thread_id: message.thread_id,
                sender_id: message.sender_id,
                sender_name: senderName,
                sender_image: senderImage || undefined,
                ...(encrypted ? { e2ee: '1' } : {}),
              },
            })
          } catch (notificationError) {
            // Don't fail the message if notification fails
          }
        }
      }
    } catch (error) {
      // Don't fail the message if notification fails
    }
  }
}

const createId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

const nowIso = () => new Date().toISOString()

const toPushDataRecord = (data: Record<string, unknown>): Record<string, string> => {
  const entries = Object.entries(data).flatMap(([key, value]) => {
    if (value === undefined || value === null) return []
    if (typeof value === 'string') return [[key, value] as [string, string]]
    if (typeof value === 'number' || typeof value === 'boolean') return [[key, String(value)] as [string, string]]
    try {
      return [[key, JSON.stringify(value)] as [string, string]]
    } catch {
      return [[key, String(value)] as [string, string]]
    }
  })
  return Object.fromEntries(entries)
}

const computeThreadKey = (participantIds: string[]) =>
  Array.from(new Set(participantIds)).sort().join(':')

let fallbackEnabled = false

const localThreads = new Map<string, ChatThread>()
const localMessages = new Map<string, ChatMessage[]>()
const localThreadKeys = new Map<string, string>()
const canDeletePermissionCache = new Map<string, boolean>()
const canDeletePermissionInFlight = new Map<string, Promise<boolean>>()
/** One concurrent clear POST per thread (avoids duplicate API work if the handler fires twice). */
const clearThreadMessagesForMeInFlight = new Map<string, Promise<void>>()

const activateFallback = (reason: unknown) => {
  if (!fallbackEnabled) {
    console.warn('Supabase messaging service fallback activated', reason)
  }
  fallbackEnabled = true
}

const getLocalThreadsForUser = (userId: string): ChatThread[] => {
  return Array.from(localThreads.values()).filter((thread) =>
    thread.participants.some((participant) => participant.id === userId)
  )
}

const ensurePlaceholderParticipant = (participantId: string): ChatParticipant => ({
  id: participantId,
  name: 'CribsTalk Member',
})

const isPolicyRecursionError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false
  const { code, message } = error as { code?: string; message?: string }
  if (code === '42P17') return true
  return typeof message === 'string' && message.toLowerCase().includes('infinite recursion')
}

const getCanDeletePermissionKey = (messageId: string, userId: string) =>
  `${messageId}:${userId}`

const createLocalThread = (currentUser: ChatParticipant, options: CreateThreadOptions): ChatThread => {
  const participantMap = new Map<string, ChatParticipant>()

  options.participants?.forEach((participant) => {
    participantMap.set(participant.id, participant)
  })

  options.participant_ids?.forEach((id) => {
    if (!participantMap.has(id)) {
      participantMap.set(id, ensurePlaceholderParticipant(id))
    }
  })

  participantMap.set(currentUser.id, currentUser)

  const participants = Array.from(participantMap.values())
  const participantIds = participants.map((participant) => participant.id)
  const key = computeThreadKey(participantIds)

  const existingId = localThreadKeys.get(key)
  if (existingId) {
    const existingThread = localThreads.get(existingId)
    if (existingThread) {
      return existingThread
    }
  }

  const otherParticipants = participants.filter((participant) => participant.id !== currentUser.id)
  const isGroup = options.type ? options.type === 'group' : otherParticipants.length > 1
  const primaryNames = otherParticipants
    .slice(0, 3)
    .map((participant) => participant.name || 'Member')
    .join(', ')
  const groupNameBase = primaryNames || 'Group Chat'
  const extraLabel = otherParticipants.length > 3 ? ' +' + (otherParticipants.length - 3) : ''
  const placeholderName =
    options.title ??
    (isGroup
      ? groupNameBase + extraLabel
      : otherParticipants[0]?.name || currentUser.name || 'Direct Chat')

  const timestamp = nowIso()

  const thread: ChatThread = {
    id: createId(),
    name: placeholderName,
    type: isGroup ? 'group' : 'direct',
    participants,
    last_message_preview: null,
    last_message_at: timestamp,
    unread_count: 0,
    archived: false,
    is_block: false,
    blocked_by_other: false,
    pinned: false,
    pinned_at: null,
    is_parent: false,
    created_at: timestamp,
    updated_at: timestamp,
  }

  localThreads.set(thread.id, thread)
  localThreadKeys.set(key, thread.id)

  if (!localMessages.has(thread.id)) {
    localMessages.set(thread.id, [])
  }

  notifyThreadSubscribers(thread)
  return thread
}

const createLocalMessage = (
  threadId: string,
  payload: SendMessageOptions,
  currentUser: ChatParticipant
): ChatMessage => {
  const timestamp = nowIso()
  const content = payload.content ?? ''
  const hasAttachments = Boolean(payload.attachments && payload.attachments.length > 0)

  const message: ChatMessage = {
    id: createId(),
    thread_id: threadId,
    sender_id: currentUser.id,
    content,
    created_at: timestamp,
    updated_at: timestamp,
    message_type: payload.message_type ?? 'text',
    metadata: payload.metadata,
    read_by: [currentUser.id],
    is_deleted: false,
    is_edited: false,
    is_forward: Boolean(payload.is_forward),
    view_once: Boolean(payload.view_once),
    view_once_opened: false,
    attachments: payload.attachments,
    sender: currentUser,
  }

  const existingMessages = localMessages.get(threadId) ?? []
  localMessages.set(threadId, [...existingMessages, message])

  const thread = localThreads.get(threadId)
  if (thread) {
    const preview =
      payload.view_once
        ? ((payload.attachments || []).some((a) => a.type === 'video') ? '🎥 Video' : '📷 Photo')
        : content.trim().length > 0
        ? content
        : hasAttachments
        ? 'Shared an attachment'
        : thread.last_message_preview

    const updatedThread: ChatThread = {
      ...thread,
      last_message_preview: preview,
      last_message_at: timestamp,
      updated_at: timestamp,
      unread_count: 0,
    }

    localThreads.set(threadId, updatedThread)
    notifyThreadSubscribers(updatedThread)
  }

  notifyMessageSubscribers(message, { skipPush: true })
  return message
}

const markLocalMessagesAsRead = (threadId: string, userId: string) => {
  const messages = localMessages.get(threadId)
  if (!messages) return

  const nextMessages = messages.map((message) => {
    if (message.read_by.includes(userId)) {
      return message
    }
    return { ...message, read_by: [...message.read_by, userId] }
  })

  localMessages.set(threadId, nextMessages)

  const thread = localThreads.get(threadId)
  if (thread) {
    const updatedThread: ChatThread = { ...thread, unread_count: 0 }
    localThreads.set(threadId, updatedThread)
    notifyThreadSubscribers(updatedThread)
  }
}

const deleteLocalMessage = (messageId: string) => {
  localMessages.forEach((messages, threadId) => {
    const next = messages.map((message) =>
      message.id === messageId ? { ...message, is_deleted: true, content: '' } : message
    )
    localMessages.set(threadId, next)
  })
}

const findLocalMessageById = (messageId: string): ChatMessage | undefined => {
  for (const messages of localMessages.values()) {
    const found = messages.find((m) => m.id === messageId)
    if (found) return found
  }
  return undefined
}

const initializeSubscriptions = (currentUser: ChatParticipant) => {
  if (!currentUser || threadsSubscription) return

  for (const channel of supabase.getChannels()) {
    const topic = String((channel as { topic?: string }).topic || '')
    if (topic.includes('chat_threads')) {
      try { supabase.removeChannel(channel) } catch { /* ignore */ }
    }
  }

  threadsSubscription = supabase
    .channel('chat_threads')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'chat_threads',
      },
      async (payload) => {
        const row = (payload.new || {}) as Record<string, unknown>
        const threadId = typeof row.id === 'string' ? row.id : ''
        if (!threadId) return
        const now = new Date().toISOString()
        const threadType = row.type === 'group' || row.type === 'marketplace' ? row.type : 'direct'
        const rawPreview = typeof row.last_message_preview === 'string' ? row.last_message_preview : null
        const preview = rawPreview
          ? clipDecodedPreview(await decodeMessageContent(threadId, rawPreview))
          : null
        notifyThreadSubscribers({
          id: threadId,
          name: typeof row.name === 'string' ? row.name : '',
          type: threadType,
          participants: [{ id: currentUser.id, name: currentUser.name || 'User' }],
          last_message_preview: preview,
          last_message_at: typeof row.last_message_at === 'string' ? row.last_message_at : now,
          unread_count: typeof row.unread_count === 'number' ? row.unread_count : 0,
          created_at: typeof row.created_at === 'string' ? row.created_at : now,
          updated_at: typeof row.updated_at === 'string' ? row.updated_at : now,
          disappearing_duration_sec:
            typeof row.disappearing_duration_sec === 'number' &&
            Number.isFinite(row.disappearing_duration_sec) &&
            row.disappearing_duration_sec > 0
              ? row.disappearing_duration_sec
              : null,
        })
      }
    )
    .subscribe()

  // Message realtime is managed by per-thread channels in subscribeToThread.
  messagesSubscription = null
}

// Cleanup subscriptions
const cleanupSubscriptions = () => {
  if (threadsSubscription) {
    supabase.removeChannel(threadsSubscription)
    threadsSubscription = null
  }
  if (messagesSubscription) {
    supabase.removeChannel(messagesSubscription)
    messagesSubscription = null
  }
  threadMessageChannels.forEach((channel) => {
    try { supabase.removeChannel(channel) } catch {}
  })
  threadMessageChannels.clear()
  deniedRealtimeThreadIds.clear()
}

// Format thread data from Supabase
const formatThread = async (thread: any, currentUserId: string): Promise<ChatThread> => {
  const rawParticipants = Array.isArray(thread.chat_participants)
    ? thread.chat_participants
    : Array.isArray(thread.participants)
    ? thread.participants
    : []

  const participants = rawParticipants
    .map((cp: any) => {
      const user = cp.user ?? cp.profile ?? {}
      const id = cp.user_id ?? cp.id ?? user.id
      if (!id) return null

      const name =
        cp.name ??
        user.full_name ??
        user.username ??
        cp.user_name ??
        cp.display_name ??
        'Unknown'

      const avatarCandidate = cp.avatarUrl ?? cp.avatar_url ?? user.avatar_url ?? null
      const status = cp.status ?? user.status ?? null
      const lastSeen = cp.last_seen ?? user.last_seen ?? null
      const storyIdCandidate = cp.story_id ?? cp.storyId ?? user.story_id ?? user.storyId ?? null

      return {
        id,
        name,
        avatarUrl: avatarCandidate ?? undefined,
        status: typeof status === "string" || status === null ? status : null,
        last_seen: typeof lastSeen === "string" || lastSeen === null ? lastSeen : null,
        storyId: typeof storyIdCandidate === "string" && storyIdCandidate.trim() ? storyIdCandidate.trim() : null,
      }
    })
    .filter((participant: any): participant is ChatParticipant => Boolean(participant))

  const otherParticipants = participants.filter((participant: any) => participant.id !== currentUserId)
  const otherNames = otherParticipants
    .map((participant: any) => participant.name)
    .filter((name: any): name is string => Boolean(name))

  const resolvedType: 'direct' | 'group' | 'marketplace' =
    thread.type === 'marketplace'
      ? 'marketplace'
      : thread.type === 'group' || Boolean(thread.group_id)
        ? 'group'
        : thread.type || (participants.length > 2 ? 'group' : 'direct')

  const productEmbed = thread.product as { id?: string; title?: string; images?: string[] } | null
  const productId = thread.product_id ?? productEmbed?.id ?? null
  const productTitle =
    productEmbed?.title ?? (resolvedType === 'marketplace' ? thread.title : null) ?? thread.name ?? null
  const productImage = productEmbed?.images?.[0] ?? null

  const directFallbackName =
    otherNames[0] ||
    thread.title ||
    thread.name ||
    'Direct Chat'

  const groupFallbackName =
    thread.title ||
    thread.name ||
    (otherNames.length > 0 ? otherNames.join(', ') : 'Group Chat')

  const displayName =
    resolvedType === 'marketplace'
      ? otherNames[0] || 'TradeHub chat'
      : resolvedType === 'direct'
        ? directFallbackName
        : groupFallbackName

  const lastMessageAt =
    thread.last_message_at ||
    thread.last_activity_at ||
    thread.updated_at ||
    thread.created_at ||
    new Date().toISOString()

  // Prefer server-provided unread_count. Never scan full message history as a fallback
  // (that was an N+1 / full-thread load on every list item missing the field).
  const unreadCount =
    typeof thread.unread_count === 'number' && Number.isFinite(thread.unread_count)
      ? thread.unread_count
      : 0

  const bannerFromEmbed =
    thread.group_banner && typeof thread.group_banner === 'object'
      ? thread.group_banner.banner_url
      : null

  return {
    id: thread.id,
    name: displayName,
    type: resolvedType,
    participants,
    last_message_preview: clipDecodedPreview(
      await decodeMessageContent(
        thread.id,
        typeof thread.last_message_preview === 'string' ? thread.last_message_preview : ''
      )
    ) || null,
    last_message_at: lastMessageAt,
    unread_count: unreadCount || 0,
    archived: typeof thread.archived === 'boolean' ? thread.archived : false,
    is_block: typeof thread.is_block === 'boolean' ? thread.is_block : false,
    blocked_by_other:
      typeof thread.blocked_by_other === 'boolean' ? thread.blocked_by_other : false,
    pinned: typeof thread.pinned === 'boolean' ? thread.pinned : false,
    pinned_at: typeof thread.pinned_at === 'string' ? thread.pinned_at : null,
    is_locked: typeof thread.is_locked === 'boolean' ? thread.is_locked : false,
    locked_at: typeof thread.locked_at === 'string' ? thread.locked_at : null,
    muted_until: typeof thread.muted_until === 'string' ? thread.muted_until : null,
    is_favourite: typeof thread.is_favourite === 'boolean' ? thread.is_favourite : false,
    favourited_at: typeof thread.favourited_at === 'string' ? thread.favourited_at : null,
    is_parent: typeof thread.is_parent === 'boolean' ? thread.is_parent : false,
    created_at: thread.created_at,
    updated_at: thread.updated_at || lastMessageAt,
    group_id: thread.group_id ?? null,
    banner_url: thread.banner_url ?? bannerFromEmbed ?? null,
    product_id: productId,
    product_title: productTitle,
    product_image: productImage,
    seller_id: thread.seller_id ?? null,
    disappearing_duration_sec:
      typeof thread.disappearing_duration_sec === 'number' &&
      Number.isFinite(thread.disappearing_duration_sec) &&
      thread.disappearing_duration_sec > 0
        ? thread.disappearing_duration_sec
        : null,
  }
}

/** Intermediate shape from `get_user_threads` RPC before `formatThread`. */
type RpcThreadBootstrap = {
  id: string
  name: string
  title: string
  type: unknown
  archived: boolean
  is_block: boolean
  blocked_by_other: boolean
  last_message_preview: unknown
  last_message_at: string
  last_activity_at: string
  created_at: string
  updated_at: string
  unread_count: number
  pinned: boolean
  pinned_at: string | null
  is_locked: boolean
  locked_at: string | null
  muted_until: string | null
  is_favourite: boolean
  favourited_at: string | null
  participants: unknown[]
}

const loadThreadsViaRpc = async (
  currentUserId: string,
  sortThreads: (threads: ChatThread[]) => ChatThread[]
): Promise<ChatThread[]> => {
  try {
    const { data, error } = await supabase.rpc('get_user_threads', { user_uuid: currentUserId })

    if (error) {
      console.error('Error loading threads via RPC:', error)
      activateFallback(error)
      return sortThreads(getLocalThreadsForUser(currentUserId))
    }

    const rpcThreads: RpcThreadBootstrap[] = (data ?? []).map((thread: any): RpcThreadBootstrap => {
      const lastTimestamp = thread.last_message_at ?? new Date().toISOString()

      return {
        id: thread.thread_id,
        name: thread.thread_name,
        title: thread.thread_name,
        type: thread.thread_type,
        archived: false,
        is_block: false,
        blocked_by_other: false,
        last_message_preview: thread.last_message_content,
        last_message_at: lastTimestamp,
        last_activity_at: lastTimestamp,
        created_at: lastTimestamp,
        updated_at: lastTimestamp,
        unread_count: typeof thread.unread_count === 'number' ? thread.unread_count : 0,
        pinned: typeof thread.pinned === 'boolean' ? thread.pinned : false,
        pinned_at: typeof thread.pinned_at === 'string' ? thread.pinned_at : null,
        is_locked: false,
        locked_at: null,
        muted_until: null,
        is_favourite: false,
        favourited_at: null,
        participants: Array.isArray(thread.participants)
          ? thread.participants.map((participant: any) => ({
              user_id: participant.id,
              user: {
                id: participant.id,
                full_name: participant.name,
                username: participant.name,
                avatar_url: participant.avatar_url,
              },
            }))
          : [],
      }
    })

    const threadIds = rpcThreads.map((t) => t.id).filter((id): id is string => typeof id === 'string' && id.length > 0)
    if (threadIds.length > 0) {
      const { data: prefRows } = await supabase
        .from('chat_participants')
        .select(
          'thread_id, unread_count, pinned, pinned_at, archived, is_block, is_locked, locked_at, muted_until, is_favourite, favourited_at'
        )
        .eq('user_id', currentUserId)
        .in('thread_id', threadIds)

      const prefMap = new Map(
        (prefRows ?? []).map((r: any) => [
          r.thread_id as string,
          {
            unread_count: typeof r.unread_count === 'number' ? r.unread_count : 0,
            pinned: Boolean(r.pinned),
            pinned_at: typeof r.pinned_at === 'string' ? r.pinned_at : null,
            archived: Boolean(r.archived),
            is_block: Boolean(r.is_block),
            is_locked: Boolean(r.is_locked),
            locked_at: typeof r.locked_at === 'string' ? r.locked_at : null,
            muted_until: typeof r.muted_until === 'string' ? r.muted_until : null,
            is_favourite: Boolean(r.is_favourite),
            favourited_at: typeof r.favourited_at === 'string' ? r.favourited_at : null,
            blocked_by_other: false,
          },
        ])
      )

      if (threadIds.length > 0) {
        const { data: blockRows } = await supabase
          .from('chat_participants')
          .select('thread_id, user_id, is_block')
          .in('thread_id', threadIds)

        const blockByThread = new Map<string, { blockedByMe: boolean; blockedByOther: boolean }>()
        for (const tid of threadIds) {
          blockByThread.set(tid, { blockedByMe: false, blockedByOther: false })
        }
        for (const row of blockRows ?? []) {
          const tid = row.thread_id as string
          const state = blockByThread.get(tid) ?? { blockedByMe: false, blockedByOther: false }
          if (row.user_id === currentUserId) {
            state.blockedByMe = Boolean(row.is_block)
          } else if (row.is_block) {
            state.blockedByOther = true
          }
          blockByThread.set(tid, state)
        }

        for (const t of rpcThreads) {
          const block = blockByThread.get(t.id)
          if (block) {
            t.is_block = block.blockedByMe
            t.blocked_by_other = block.blockedByOther
          }
        }
      }

      for (const t of rpcThreads) {
        const p = prefMap.get(t.id)
        if (p) {
          t.unread_count = p.unread_count
          t.pinned = p.pinned
          t.pinned_at = p.pinned_at
          t.archived = p.archived
          t.is_locked = p.is_locked
          t.locked_at = p.locked_at
          t.muted_until = p.muted_until
          t.is_favourite = p.is_favourite
          t.favourited_at = p.favourited_at
          if (!t.is_block) t.is_block = p.is_block
        }
      }

      const { data: durationRows } = await supabase
        .from('chat_threads')
        .select('id, disappearing_duration_sec')
        .in('id', threadIds)

      const durationMap = new Map(
        (durationRows ?? []).map((r: { id: string; disappearing_duration_sec?: number | null }) => [
          r.id,
          typeof r.disappearing_duration_sec === 'number' && r.disappearing_duration_sec > 0
            ? r.disappearing_duration_sec
            : null,
        ])
      )
      for (const t of rpcThreads) {
        ;(t as { disappearing_duration_sec?: number | null }).disappearing_duration_sec =
          durationMap.get(t.id) ?? null
      }
    }

    const formattedThreads = await Promise.all(
      rpcThreads.map((threadRecord: any) => formatThread(threadRecord, currentUserId))
    )

    return sortThreads(formattedThreads)
  } catch (error) {
    console.error('Unexpected error while loading threads via RPC:', error)
    activateFallback(error)
    return sortThreads(getLocalThreadsForUser(currentUserId))
  }
}

/** DB / Realtime may return jsonb uuid lists as arrays of strings - normalize for comparisons. */
const coerceDeletedFor = (raw: unknown): string[] => {
  if (raw == null) return []
  if (Array.isArray(raw)) return raw.map((x) => String(x))
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : []
    } catch {
      return []
    }
  }
  return []
}

// Map API message response (already has read_by, attachments) to ChatMessage
const mapApiMessageToChatMessage = (message: any): ChatMessage => {
  const sender = message.sender ?? message.sender_id
  const senderProfile = typeof sender === 'object' ? sender : null
  const attachmentsRaw = message.attachments ?? []
  const viewOnce = Boolean(message.view_once) || Boolean(message.metadata?.view_once)
  const voiceDurationSeconds =
    typeof message.metadata?.voiceDurationSeconds === 'number' &&
    Number.isFinite(message.metadata.voiceDurationSeconds) &&
    message.metadata.voiceDurationSeconds > 0
      ? message.metadata.voiceDurationSeconds
      : undefined
  const attachments: ChatAttachment[] = Array.isArray(attachmentsRaw)
    ? attachmentsRaw.map((att: any) => ({
        id: att.id,
        name: att.file_name ?? att.name,
        url: viewOnce ? '' : (att.file_url ?? att.url ?? ''),
        type: (att.file_type ?? att.mimeType ?? '').startsWith('image/') ? 'image' as const :
              (att.file_type ?? att.mimeType ?? '').startsWith('video/') ? 'video' as const : 'file' as const,
        size: att.file_size ?? att.size ?? 0,
        mimeType: att.file_type ?? att.mimeType ?? '',
        durationSeconds: voiceDurationSeconds,
      }))
    : []

  const resolvedSenderId =
    (message.sender_id != null && String(message.sender_id)) ||
    (senderProfile?.id != null ? String(senderProfile.id) : '') ||
    (typeof sender === 'string' ? sender : '')

  return {
    id: message.id,
    thread_id: message.thread_id,
    sender_id: resolvedSenderId,
    content: message.content ?? '',
    created_at: message.created_at,
    updated_at: message.updated_at,
    message_type: message.message_type,
    metadata: message.metadata,
    read_by: Array.isArray(message.read_by) ? message.read_by : [],
    is_deleted: message.is_deleted,
    is_edited: Boolean(message.is_edited),
    is_forward: Boolean(message.is_forward),
    deleted_for: coerceDeletedFor(message.deleted_for),
    deleted_at: message.deleted_at,
    attachments,
    view_once: viewOnce,
    view_once_opened: Boolean(message.view_once_opened),
    view_once_opened_at: message.view_once_opened_at ?? null,
    view_once_opened_by: message.view_once_opened_by ?? null,
    expires_at: typeof message.expires_at === 'string' ? message.expires_at : null,
    sender: senderProfile ? {
      id: senderProfile.id,
      name:
        senderProfile.full_name ||
        senderProfile.username ||
        senderProfile.name ||
        'Loading...',
      avatarUrl: senderProfile.avatar_url ?? senderProfile.avatarUrl ?? undefined,
    } : {
      id: resolvedSenderId,
      name: 'Loading...',
      avatarUrl: undefined,
    },
    reply_to_id: message.reply_to_id,
    reactions: Array.isArray(message.reactions) ? message.reactions : [],
    is_starred: Boolean(message.is_starred),
    is_pinned: Boolean(message.is_pinned),
    pinned_at: typeof message.pinned_at === 'string' ? message.pinned_at : null,
    pinned_by: typeof message.pinned_by === 'string' ? message.pinned_by : null,
    pin_expires_at:
      typeof message.pin_expires_at === 'string'
        ? message.pin_expires_at
        : typeof message.expires_at_pin === 'string'
          ? message.expires_at_pin
          : null,
    ciphertext: message.ciphertext ?? null,
    sender_device_id: message.sender_device_id ?? null,
    e2ee_version: message.e2ee_version ?? null,
    envelopes: Array.isArray(message.envelopes) ? message.envelopes : null,
  }
}

function clipDecodedPreview(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length <= 100) return trimmed
  return trimmed.slice(0, 97) + '...'
}

function shouldEncodeMessageContent(messageType: string | undefined, content: string): boolean {
  if (!content.trim()) return false
  return !SKIP_GENERIC_CHAT_PUSH_MESSAGE_TYPES.has(messageType || 'text')
}

async function contentForStorage(
  threadId: string,
  messageType: string | undefined,
  content: string
): Promise<string> {
  if (!shouldEncodeMessageContent(messageType, content)) return content
  return encodeMessageContent(threadId, content)
}

async function showStoredMessage(message: any): Promise<ChatMessage> {
  const mapped = mapApiMessageToChatMessage(message)
  // Prefer Signal plaintext when available (legacy rows). Never replace with a lock placeholder -
  // fall through to DB content (messageCodec) so the UI always shows the real message.
  if ((mapped.e2ee_version === 2 || mapped.e2ee_version === 3) && mapped.ciphertext) {
    try {
      const { decryptStoredMessage } = await import('@/lib/message-e2ee/engine')
      const decrypted = await decryptStoredMessage(mapped)
      if (decrypted.content?.trim()) return decrypted
    } catch (error) {
      console.warn('[message-e2ee] decrypt failed', {
        messageId: mapped.id,
        reason: error instanceof Error ? error.name : 'error',
      })
    }
  }
  if (!mapped.thread_id || !mapped.content) return { ...mapped, e2ee_locked: false }
  const content = await decodeMessageContent(mapped.thread_id, mapped.content)
  return content === mapped.content
    ? { ...mapped, e2ee_locked: false }
    : { ...mapped, content, e2ee_locked: false }
}

function attachmentsForApi(attachments: ChatAttachment[] | undefined): ChatAttachment[] | undefined {
  if (!attachments) return undefined
  return attachments.map(({ sealed: _sealed, previewUrl: _preview, ...attachment }) => attachment)
}

async function presentRealtimeMessage(
  threadId: string,
  row: Record<string, unknown>,
  options?: { retryAttachments?: boolean }
): Promise<ChatMessage> {
  try {
    const fullMessage = await fetchHydratedThreadMessage(threadId, String(row.id), {
      retryAttachments: options?.retryAttachments,
    })
    if (fullMessage) return showStoredMessage(fullMessage)
  } catch {
    // Realtime payload is enough when the hydrated fetch fails.
  }
  return showStoredMessage(row)
}

const unwrapApiMessage = (res: unknown): Record<string, unknown> | null => {
  if (!res || typeof res !== 'object') return null
  const obj = res as Record<string, unknown>
  const nested = obj.data
  if (nested && typeof nested === 'object' && !Array.isArray(nested) && 'id' in nested) {
    return nested as Record<string, unknown>
  }
  if ('id' in obj) return obj
  return null
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const fetchHydratedThreadMessage = async (
  threadId: string,
  messageId: string,
  options?: { retryAttachments?: boolean }
): Promise<Record<string, unknown> | null> => {
  const delays = options?.retryAttachments ? [0, 200, 500, 1000] : [0]
  let raw: Record<string, unknown> | null = null
  for (const delay of delays) {
    if (delay) await sleep(delay)
    const res = await apiClient.get<Record<string, unknown>>(
      `/api/chat/threads/${threadId}/messages/${messageId}`
    )
    raw = unwrapApiMessage(res)
    if (!raw) continue
    const attachments = raw.attachments
    if (Array.isArray(attachments) && attachments.length > 0) break
    if (!options?.retryAttachments) break
  }
  return raw
}

export type GetUserThreadsResult = {
  threads: ChatThread[]
  hasMore: boolean
}

export const supabaseMessagingService = {
  async getUserThreads(
    currentUser?: ChatParticipant | null,
    options?: {
      limit?: number
      page?: number
      category?: 'general' | 'marketplace'
      /** WhatsApp-style sidebar filter. `groups`/`unread` hit dedicated endpoints. */
      filter?: 'all' | 'unread' | 'groups'
    }
  ): Promise<GetUserThreadsResult> {
    if (!currentUser) {
      return { threads: [], hasMore: false }
    }

    const limit = options?.limit ?? 20
    const page = options?.page ?? 0
    const category = options?.category
    const filter = options?.filter ?? 'all'

    const sortThreads = (threads: ChatThread[]) =>
      [...threads].sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))

    const isGroupThread = (t: ChatThread) =>
      t.type === 'group' || Boolean(t.group_id) || Boolean((t as { isGroup?: boolean }).isGroup)

    const applyCategory = (list: ChatThread[]) => {
      const byCategory =
        category === 'marketplace'
          ? list.filter((t) => t.type === 'marketplace')
          : category === 'general'
            ? list.filter((t) => t.type !== 'marketplace')
            : list
      const visible = byCategory.filter((t) => !t.is_locked)
      if (filter === 'groups') return visible.filter(isGroupThread)
      if (filter === 'unread')
        return visible.filter((t) => (t.unread_count ?? 0) > 0 && !t.archived && !t.is_block)
      return visible
    }

    const endpoint =
      filter === 'groups'
        ? '/api/chat/threads/groups'
        : filter === 'unread'
          ? '/api/chat/threads/unread'
          : '/api/chat/threads'

    try {
      const res = await apiClient.get<{ data: any[]; meta?: { page: number; pageSize: number; hasMore: boolean } }>(
        endpoint,
        category ? { limit, page, category } : { limit, page }
      )
      const threads = res?.data ?? []
      if (fallbackEnabled) {
        fallbackEnabled = false
      }
      if (!threads.length) {
        const hasMoreFromMeta = typeof res?.meta?.hasMore === 'boolean' ? res.meta.hasMore : false
        return { threads: [], hasMore: hasMoreFromMeta }
      }
      const formattedThreads = await Promise.all(
        threads.map((thread: any) => formatThread(thread, currentUser.id))
      )
      formattedThreads.sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
      const hasMore =
        typeof res?.meta?.hasMore === 'boolean' ? res.meta.hasMore : formattedThreads.length >= limit
      return { threads: formattedThreads, hasMore }
    } catch (error: any) {
      const details = error?.details ?? error?.message
      if (isPolicyRecursionError(details ?? error)) {
        const all = applyCategory(await loadThreadsViaRpc(currentUser.id, sortThreads))
        const from = page * limit
        const slice = all.slice(from, from + limit)
        return { threads: slice, hasMore: from + limit < all.length }
      }
      console.error('Error in getUserThreads:', error)
      activateFallback(error)
      const all = applyCategory(sortThreads(getLocalThreadsForUser(currentUser.id)))
      const from = page * limit
      const slice = all.slice(from, from + limit)
      return { threads: slice, hasMore: from + limit < all.length }
    }
  },

  /** Group chat threads for the current user (GET /api/chat/threads/groups). */
  async getGroupThreads(
    currentUser?: ChatParticipant | null,
    options?: { limit?: number; page?: number }
  ): Promise<GetUserThreadsResult> {
    return this.getUserThreads(currentUser, { ...options, filter: 'groups' })
  },

  /** Unread chat threads for the current user (GET /api/chat/threads/unread). */
  async getUnreadThreads(
    currentUser?: ChatParticipant | null,
    options?: { limit?: number; page?: number; category?: 'general' | 'marketplace' }
  ): Promise<GetUserThreadsResult> {
    return this.getUserThreads(currentUser, { ...options, filter: 'unread' })
  },

  /** Full thread row from API (includes banner_url, group_id). Use when list/temp thread is incomplete. */
  async fetchThreadDetail(currentUserId: string, threadId: string): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.get<{ data: any; meta?: unknown }>(`/api/chat/threads/${threadId}`)
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      if (isChatLockedError(error)) {
        return {
          id: threadId,
          name: 'Locked chat',
          type: 'direct',
          participants: [],
          last_message_preview: null,
          last_message_at: new Date().toISOString(),
          unread_count: 0,
          is_locked: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
      }
      console.error('fetchThreadDetail:', error)
      return null
    }
  },

  /** Sets this user's `chat_participants.archived` via POST /api/chat/threads/:id/archive */
  async setThreadArchived(
    threadId: string,
    currentUserId: string,
    archived: boolean
  ): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{ data: any; meta?: unknown }>(
        `/api/chat/threads/${threadId}/archive`,
        { archived }
      )
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      console.error('setThreadArchived:', error)
      throw error
    }
  },

  /** Sets this user's `chat_participants.is_block` via POST /api/chat/threads/:id/block */
  async setThreadBlocked(
    threadId: string,
    currentUserId: string,
    is_block: boolean
  ): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{ data: any; meta?: unknown }>(
        `/api/chat/threads/${threadId}/block`,
        { is_block }
      )
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      console.error('setThreadBlocked:', error)
      throw error
    }
  },

  /** WhatsApp-style delete chat for me: hide from list and clear message history for current user. */
  async deleteThreadForMe(threadId: string, _currentUserId: string): Promise<void> {
    if (!threadId?.trim()) return
    if (fallbackEnabled) {
      const threadMessages = localMessages.get(threadId) || []
      threadMessages.forEach((message) => deleteLocalMessage(message.id))
      return
    }
    try {
      await apiClient.post(`/api/chat/threads/${threadId}/delete`)
    } catch (error) {
      console.error('deleteThreadForMe:', error)
      throw error
    }
  },

  /** Sets current user's `chat_participants.pinned` via POST /api/chat/threads/:id/pin */
  async setThreadPinned(
    threadId: string,
    currentUserId: string,
    pinned: boolean
  ): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{ data: any; meta?: unknown }>(
        `/api/chat/threads/${threadId}/pin`,
        { pinned }
      )
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      console.error('setThreadPinned:', error)
      throw error
    }
  },

  async setThreadMuted(
    threadId: string,
    currentUserId: string,
    muted: boolean,
    duration?: '8h' | '1w' | 'always'
  ): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{ data: any; meta?: unknown }>(
        `/api/chat/threads/${threadId}/mute`,
        muted ? { muted: true, duration } : { muted: false }
      )
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      console.error('setThreadMuted:', error)
      throw error
    }
  },

  async setThreadFavourite(
    threadId: string,
    currentUserId: string,
    is_favourite: boolean
  ): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{ data: any; meta?: unknown }>(
        `/api/chat/threads/${threadId}/favourite`,
        { is_favourite }
      )
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      console.error('setThreadFavourite:', error)
      throw error
    }
  },

  async setThreadLocked(
    threadId: string,
    currentUserId: string,
    locked: boolean,
    credentials?: { pin?: string; password?: string }
  ): Promise<ChatThread | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{ data: any; meta?: unknown }>(
        `/api/chat/threads/${threadId}/lock`,
        { locked, ...(credentials || {}) }
      )
      const raw = (res as any)?.data
      if (!raw?.id) return null
      return formatThread(raw, currentUserId)
    } catch (error) {
      console.error('setThreadLocked:', error)
      throw error
    }
  },

  async setThreadDisappearingDuration(
    threadId: string,
    currentUserId: string,
    durationSec: number
  ): Promise<{ thread: ChatThread; systemMessage: ChatMessage | null } | null> {
    if (!threadId?.trim() || !currentUserId) return null
    try {
      const res = await apiClient.post<{
        data: any
        meta?: unknown
        system_message?: any
      }>(`/api/chat/threads/${threadId}/disappearing`, {
        duration_sec: durationSec,
      })
      const raw = (res as any)?.data
      if (!raw?.id) return null
      const thread = await formatThread(raw, currentUserId)
      const systemRaw = (res as any)?.system_message
      const systemMessage = systemRaw?.id
        ? await showStoredMessage(systemRaw)
        : null
      return { thread, systemMessage }
    } catch (error) {
      console.error('setThreadDisappearingDuration:', error)
      throw error
    }
  },

  async getLockedThreads(
    currentUser?: ChatParticipant | null,
    options?: { limit?: number; page?: number }
  ): Promise<GetUserThreadsResult> {
    if (!currentUser) return { threads: [], hasMore: false }
    const limit = options?.limit ?? 50
    const page = options?.page ?? 0
    try {
      const res = await apiClient.get<{ data: any[]; meta?: { hasMore?: boolean } }>(
        '/api/chat/threads/locked',
        { limit, page }
      )
      const threads = res?.data ?? []
      const formattedThreads = await Promise.all(
        threads.map((thread: any) => formatThread(thread, currentUser.id))
      )
      formattedThreads.sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
      const hasMore = typeof res?.meta?.hasMore === 'boolean' ? res.meta.hasMore : formattedThreads.length >= limit
      return { threads: formattedThreads, hasMore }
    } catch (error) {
      console.error('getLockedThreads:', error)
      throw error
    }
  },

  async getChatLockStatus(): Promise<{ locked_count: number; locked_unread: number; has_pin: boolean }> {
    const res = await apiClient.get<{ locked_count: number; locked_unread: number; has_pin?: boolean }>(
      '/api/chat/lock/status'
    )
    return {
      locked_count: typeof res?.locked_count === 'number' ? res.locked_count : 0,
      locked_unread: typeof res?.locked_unread === 'number' ? res.locked_unread : 0,
      has_pin: Boolean(res?.has_pin),
    }
  },

  async verifyChatLock(credentials: {
    thread_id?: string
    pin?: string
    password?: string
  }): Promise<{ token: string; expires_at: string }> {
    const res = await apiClient.post<{ token: string; expires_at: string }>(
      '/api/chat/lock/verify',
      credentials
    )
    if (!res?.token) throw new Error('Failed to unlock locked chats')
    return res
  },

  async getThreadMessage(
    threadId: string,
    messageId: string
  ): Promise<ChatMessage | null> {
    if (!threadId?.trim() || !messageId?.trim()) return null
    try {
      const raw = await fetchHydratedThreadMessage(threadId, messageId, {
        retryAttachments: true,
      })
      if (!raw?.id) return null
      return showStoredMessage(raw)
    } catch (error) {
      console.warn('getThreadMessage:', error)
      return null
    }
  },

  async setMessageStarred(
    threadId: string,
    messageId: string,
    starred: boolean
  ): Promise<{ message_id: string; is_starred: boolean }> {
    if (!threadId?.trim() || !messageId?.trim()) {
      throw new Error('Missing message')
    }
    const res = await apiClient.post<{ message_id: string; is_starred: boolean }>(
      `/api/chat/threads/${threadId}/messages/${messageId}/star`,
      { starred }
    )
    return {
      message_id: res?.message_id || messageId,
      is_starred: Boolean(res?.is_starred),
    }
  },

  async setMessagePinned(
    threadId: string,
    messageId: string,
    pinned: boolean,
    options?: { durationSec?: number }
  ): Promise<{
    message_id: string
    is_pinned: boolean
    pin_expires_at?: string | null
    system_message?: ChatMessage | null
  }> {
    if (!threadId?.trim() || !messageId?.trim()) {
      throw new Error('Missing message')
    }
    const res = await apiClient.post<{
      message_id: string
      is_pinned: boolean
      pin_expires_at?: string | null
      system_message?: Record<string, unknown> | null
    }>(`/api/chat/threads/${threadId}/messages/${messageId}/pin`, {
      pinned,
      ...(pinned ? { duration_sec: options?.durationSec ?? 0 } : {}),
    })
    const systemRaw = res?.system_message
    const systemMessage = systemRaw && (systemRaw as { id?: string }).id
      ? await showStoredMessage(systemRaw)
      : null
    if (systemMessage) {
      notifyMessageSubscribers(systemMessage, { skipPush: true })
    }
    return {
      message_id: res?.message_id || messageId,
      is_pinned: Boolean(res?.is_pinned),
      pin_expires_at: res?.pin_expires_at ?? null,
      system_message: systemMessage,
    }
  },

  async setChatLockPin(
    pin: string,
    credentials?: { current_pin?: string; password?: string }
  ): Promise<void> {
    await apiClient.post('/api/chat/lock/pin', { pin, ...(credentials || {}) })
  },

  async getThreadMessages(
    threadId: string,
    options?: {
      limit?: number
      page?: number
      keyword?: string
      /** Cursor: load messages older than this timestamp (prefer over page). */
      before?: string
      /** Tie-breaker UUID for stable cursor pagination. */
      beforeId?: string
    }
  ): Promise<{
    messages: ChatMessage[]
    hasMore: boolean
    nextCursor?: { before: string; before_id: string } | null
    pinned_messages?: ChatMessage[]
    can_pin?: boolean
  }> {
    const limit = options?.limit ?? 20
    const page = options?.page ?? 0
    const keyword = options?.keyword?.trim()
    const before = options?.before?.trim()
    const beforeId = options?.beforeId?.trim()

    const readPage = (res: unknown, pageSize: number) => {
      const payload = res as Record<string, unknown>
      const rawList = Array.isArray(payload)
        ? payload
        : ((Array.isArray(payload?.data) ? payload.data : []) as any[])
      const hasMore =
        typeof payload?.hasMore === 'boolean'
          ? payload.hasMore
          : rawList.length >= pageSize
      const nextCursor =
        payload?.nextCursor &&
        typeof payload.nextCursor === 'object' &&
        payload.nextCursor !== null
          ? (payload.nextCursor as { before: string; before_id: string })
          : null
      const pinnedRaw = Array.isArray(payload?.pinned_messages)
        ? (payload.pinned_messages as any[])
        : []
      const can_pin =
        typeof payload?.can_pin === 'boolean' ? payload.can_pin : undefined
      return { rawList, hasMore, nextCursor, pinnedRaw, can_pin }
    }

    try {
      if (!keyword) {
        const params: Record<string, string | number> = { limit }
        if (before) {
          params.before = before
          if (beforeId) params.before_id = beforeId
        } else {
          params.page = page
        }
        const res = await apiClient.get<Record<string, unknown>>(
          `/api/chat/threads/${threadId}/messages`,
          params
        )
        const { rawList, hasMore, nextCursor, pinnedRaw, can_pin } = readPage(res, limit)
        if (fallbackEnabled) fallbackEnabled = false
        const messages = await Promise.all(rawList.map((m: any) => showStoredMessage(m)))
        // pinned_messages is only present on the initial page — never clear meta on cursor pages.
        const hasPinnedPayload = Array.isArray(
          (res as Record<string, unknown>)?.pinned_messages
        )
        const pinned_messages = hasPinnedPayload
          ? await Promise.all(
              pinnedRaw.map((m: any) =>
                showStoredMessage({
                  ...m,
                  is_pinned: true,
                })
              )
            )
          : undefined
        if (hasPinnedPayload) {
          setThreadPinnedMeta(threadId, {
            messages: pinned_messages || [],
            can_pin: Boolean(can_pin),
          })
        }
        return {
          messages,
          hasMore,
          nextCursor,
          ...(pinned_messages ? { pinned_messages, can_pin } : {}),
        }
      }

      const needle = keyword.toLowerCase()
      const needed = (page + 1) * limit
      const matched: ChatMessage[] = []
      let dbPage = 0
      let dbHasMore = true
      while (matched.length < needed && dbHasMore && dbPage < 12) {
        const res = await apiClient.get<Record<string, unknown>>(
          `/api/chat/threads/${threadId}/messages`,
          { limit, page: dbPage, keyword }
        )
        const { rawList, hasMore } = readPage(res, limit)
        const decoded = await Promise.all(rawList.map((m: any) => showStoredMessage(m)))
        for (const message of decoded) {
          if ((message.content || '').toLowerCase().includes(needle)) matched.push(message)
        }
        dbHasMore = hasMore && rawList.length > 0
        dbPage += 1
      }
      if (fallbackEnabled) fallbackEnabled = false
      const start = page * limit
      return {
        messages: matched.slice(start, start + limit),
        hasMore: dbHasMore || matched.length > start + limit,
        nextCursor: null,
      }
    } catch (error) {
      console.error('Error in getThreadMessages:', error)
      activateFallback(error)
      let list = localMessages.get(threadId) ?? []
      if (keyword) {
        const k = keyword.toLowerCase()
        list = list.filter((m) => (m.content || '').toLowerCase().includes(k))
      }
      // Local fallback: newest-first storage is not guaranteed; sort then page from end.
      const sorted = [...list].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
      if (before) {
        const beforeMs = Date.parse(before)
        const older = sorted.filter((m) => {
          const ms = Date.parse(m.created_at)
          if (!Number.isFinite(beforeMs) || !Number.isFinite(ms)) return false
          if (ms < beforeMs) return true
          if (ms > beforeMs) return false
          return beforeId ? m.id < beforeId : false
        })
        const slice = older.slice(Math.max(0, older.length - limit))
        return {
          messages: slice,
          hasMore: older.length > limit,
          nextCursor:
            older.length > limit && slice[0]
              ? { before: slice[0].created_at, before_id: slice[0].id }
              : null,
        }
      }
      const fromEnd = Math.max(0, sorted.length - (page + 1) * limit)
      const toEnd = sorted.length - page * limit
      const slice = sorted.slice(fromEnd, Math.max(fromEnd, toEnd))
      return {
        messages: slice,
        hasMore: fromEnd > 0,
        nextCursor: null,
      }
    }
  },

  async getRecentCalls(
    currentUserId: string,
    limit = 10,
    page = 0,
    options?: { type?: 'all' | 'audio' | 'video'; search?: string }
  ): Promise<{ entries: RecentCallEntry[]; hasMore: boolean; page: number }> {
    if (!currentUserId) return { entries: [], hasMore: false, page }

    try {
      const type = options?.type && options.type !== 'all' ? options.type : undefined
      const search = options?.search?.trim() || undefined
      const res = await apiClient.get<{
        data: any[]
        meta?: { page: number; pageSize: number; hasMore: boolean }
      }>('/api/chat/calls', {
        limit,
        page,
        ...(type ? { type } : {}),
        ...(search ? { search } : {}),
      })
      const list = Array.isArray(res?.data) ? res.data : []
      const hasMore =
        list.length > 0 &&
        (typeof res?.meta?.hasMore === 'boolean' ? res.meta.hasMore : list.length >= limit)
      const entries = list.map((r: any) => {
        const meta = (r.metadata ?? {}) as Record<string, unknown>
        const callType = (r.call_type === 'video' || meta.callType === 'video' ? 'video' : 'audio') as
          | 'audio'
          | 'video'
        return {
          session_id: (r.session_id ?? `${r.thread_id}:${r.created_at}`) as string,
          thread_id: r.thread_id,
          created_at: r.created_at,
          message_type: r.message_type,
          call_direction: r.call_direction as 'outgoing' | 'incoming' | 'missed' | undefined,
          call_type: callType,
          metadata: meta,
          thread_name: r.thread_name ?? null,
          thread_type: r.thread_type ?? null,
          contact_id: r.contact_id ?? null,
          contact_name: r.contact_name ?? null,
          contact_avatar_url: r.contact_avatar_url ?? null,
          banner_url: r.banner_url ?? null,
          duration_seconds:
            typeof r.duration_seconds === 'number' && Number.isFinite(r.duration_seconds)
              ? Math.max(0, Math.floor(r.duration_seconds))
              : null,
          participants: Array.isArray(r.participants)
            ? r.participants.map((p: any) => ({
                id: String(p.id),
                name: String(p.name || 'Unknown'),
                avatar_url: p.avatar_url ?? null,
                joined: p.joined !== false,
                is_self: Boolean(p.is_self),
                is_friend: Boolean(p.is_friend),
              }))
            : [],
          is_parent: Boolean(r.is_parent),
        }
      })
      return { entries, hasMore, page: res?.meta?.page ?? page }
    } catch (err) {
      console.error('Error fetching recent calls:', err)
      return { entries: [], hasMore: false, page }
    }
  },

  async createThread(currentUser: ChatParticipant, options: CreateThreadOptions): Promise<string> {
    try {
      const participantIds = Array.from(new Set([currentUser.id, ...options.participant_ids]))
      const resolvedType = options.type ?? (participantIds.length > 2 ? 'group' : 'direct')
      const res = await apiClient.post<{ data: { id: string } }>('/api/chat/threads', {
        participant_ids: options.participant_ids,
        type: resolvedType,
        title: options.title ?? undefined,
        name: options.name ?? options.title ?? undefined,
        group_id: options.group_id,
      })
      const id = (res as any)?.data?.id
      if (!id) throw new Error('No thread id returned')
      return id
    } catch (error) {
      if (
        isPrivacyDeniedError(error) ||
        isChatLockedError(error) ||
        isParentalRestrictedError(error)
      ) {
        throw error
      }
      console.error('Error creating thread:', error)
      activateFallback(error)
      const thread = createLocalThread(currentUser, options)
      return thread.id
    }
  },

  async sendMessage(threadId: string, payload: SendMessageOptions, currentUser: ChatParticipant): Promise<ChatMessage> {
    try {
      const messageType = payload.message_type ?? 'text'
      // DB-only encryption (messageCodec). Signal device E2EE is not used for chat content.
      const storedContent = !SKIP_GENERIC_CHAT_PUSH_MESSAGE_TYPES.has(messageType)
        ? await contentForStorage(threadId, messageType, payload.content ?? '')
        : (payload.content ?? '')
      const res = await apiClient.post<{ data: any }>(`/api/chat/threads/${threadId}/messages`, {
        content: storedContent,
        message_type: messageType,
        metadata: payload.metadata,
        attachments: attachmentsForApi(payload.attachments),
        reply_to_id: payload.reply_to_id,
        ...(payload.is_forward === true ? { is_forward: true } : {}),
        ...(payload.view_once === true ? { view_once: true } : {}),
      })
      const rawMessage = (res as any)?.data
      if (!rawMessage) throw new Error('No message returned')
      const formattedMessage = await showStoredMessage(rawMessage)

      // Send call signaling notifications.
      // For reject/missed signals we await delivery to avoid window-close races in call popup flows.
      if (ALL_CALL_SIGNAL_MESSAGE_TYPES.includes(payload.message_type || '')) {
        const runCallSignalNotifications = async () => {
          try {
            const metadata = payload.metadata as any
            const messageType = payload.message_type || 'text'
            // FCM only for incoming ring; other signals use call_sessions Realtime (no duplicate pushes / token churn).
            if (messageType !== 'ringing') {
              return
            }
            const callType = metadata?.callType || metadata?.call_type || 'audio'
            const roomId = metadata?.roomId || metadata?.room_id
            const token = metadata?.token
            const targetUserId = metadata?.targetUserId || metadata?.target_user_id
            const callId = metadata?.callId || metadata?.call_id
            const actorId = currentUser.id
            const actorName = currentUser.name || metadata?.callerName || metadata?.caller_name || 'Someone'
            const signalSentAtIso = new Date().toISOString()

            // Fast path: when target user is already known, avoid extra participants lookup.
            let targetParticipants: { user_id: string }[] = []
            if (targetUserId) {
              targetParticipants = [{ user_id: targetUserId }]
            } else {
              const callParticipantsRes = await apiClient.get<
                { data: { user_id: string }[] } | { user_id: string }[]
              >(
                `/api/chat/threads/${threadId}/participants`,
                { exclude_user_id: currentUser.id }
              )
              const rawParts = Array.isArray(callParticipantsRes)
                ? callParticipantsRes
                : (callParticipantsRes?.data ?? [])
              targetParticipants = rawParts
            }

            targetParticipants = Array.from(
              new Set(
                targetParticipants
                  .map((p) => p?.user_id)
                  .filter((id): id is string => Boolean(id && id !== actorId))
              )
            ).map((user_id) => ({ user_id }))

            if (targetParticipants.length === 0) {
              throw new Error(`No target participants resolved for ${messageType} in thread ${threadId}`)
            }

            const buildNotification = (_recipientUserId: string) => {
              const isGroupCall = metadata?.isGroupCall === true || metadata?.is_group_call === true || metadata?.is_group_call === 'true'
              return {
                title: `Incoming ${callType === 'video' ? 'Video' : 'Audio'} Call`,
                body: `${actorName} is calling you...`,
                notification_type: 'ringing',
                tag: `incoming-call-${threadId}`,
                requireInteraction: true,
                silent: false,
                vibrate: [200, 100, 200, 100, 200, 100, 200] as number[],
                data: {
                  type: 'ringing',
                  call_type: callType,
                  room_id: roomId,
                  thread_id: threadId,
                  ...(token ? { token } : {}),
                  ...(callId ? { call_id: callId, callId } : {}),
                  caller_id: actorId,
                  caller_name: actorName,
                  caller_avatar_url: metadata?.callerAvatarUrl || metadata?.caller_avatar_url,
                  is_group_call: isGroupCall ? 'true' : 'false',
                  isGroupCall: isGroupCall ? 'true' : 'false',
                  sent_at: signalSentAtIso,
                  url: `/call/${roomId}`
                }
              }
            }

            const notificationResults = await Promise.allSettled(targetParticipants.map(async (participant) => {
              const notification = buildNotification(participant.user_id)
              const persistToNotificationsTable = false
              const response = await notificationService.sendNotification({
                user_id: participant.user_id,
                title: notification.title,
                body: notification.body,
                notification_type: notification.notification_type as any,
                skip_db: !persistToNotificationsTable,
                tag: notification.tag,
                requireInteraction: notification.requireInteraction,
                silent: notification.silent,
                ...(notification.vibrate ? { vibrate: notification.vibrate } : {}),
                data: toPushDataRecord(notification.data || {}),
              })
              if (!response.success) {
                throw new Error(response.error || `Failed to send ${messageType} notification`)
              }
              console.log(` Sent ${messageType} notification to ${participant.user_id}`)
            }))

            const failedCount = notificationResults.filter((result) => result.status === 'rejected').length
            if (failedCount > 0) {
              const firstError = notificationResults.find((result) => result.status === 'rejected') as PromiseRejectedResult | undefined
              throw new Error(
                `Failed to deliver ${failedCount}/${notificationResults.length} ${messageType} notifications` +
                (firstError?.reason ? `: ${String(firstError.reason)}` : '')
              )
            }
          } catch (error) {
            console.error('Error processing call signaling notification:', error)
          }
        }

        const messageType = payload.message_type || 'text'
        const shouldAwaitSignalDelivery =
          messageType === 'ringing' ||
          messageType === 'active' ||
          messageType === 'declined' ||
          messageType === 'missed'
        if (shouldAwaitSignalDelivery) {
          await runCallSignalNotifications()
        } else {
          void runCallSignalNotifications()
        }
      }

      notifyMessageSubscribers(formattedMessage)
      return formattedMessage
    } catch (error) {
      if (
        isPrivacyDeniedError(error) ||
        isChatLockedError(error) ||
        isParentalRestrictedError(error)
      ) {
        throw error
      }
      if (error instanceof Error && /encryption key|end-to-end|Attachment was uploaded|recovery passphrase/i.test(error.message)) {
        throw error
      }
      console.error('Error sending message:', error)
      activateFallback(error)
      return createLocalMessage(threadId, payload, currentUser)
    }
  },

  async claimViewOnce(
    threadId: string,
    messageId: string
  ): Promise<{
    token: string
    attachments: ChatAttachment[]
    view_once_opened: boolean
    view_once_opened_at?: string | null
    view_once_opened_by?: string | null
  }> {
    const res = await apiClient.post<{
      data?: {
        token: string
        attachments: { id: string; name: string; size: number; mimeType: string; type: 'image' | 'video' | 'file' }[]
        view_once_opened?: boolean
        view_once_opened_at?: string | null
        view_once_opened_by?: string | null
      }
    }>(`/api/chat/threads/${threadId}/messages/${messageId}/view-once`)
    const payload = (res as any)?.data ?? res
    if (!payload?.token) throw new Error('Could not open View Once message')
    return {
      token: payload.token,
      attachments: (payload.attachments || []).map((att: any) => {
        const mime = String(att.mimeType || '').toLowerCase()
        const name = String(att.name || '').toLowerCase()
        const type: ChatAttachment['type'] =
          att.type === 'video' || mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv|m3u8)$/i.test(name)
            ? 'video'
            : att.type === 'image' || mime.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|bmp|avif)$/i.test(name)
              ? 'image'
              : 'file'
        return {
          id: att.id,
          name: att.name,
          url: '',
          type,
          size: att.size || 0,
          mimeType: att.mimeType || '',
        }
      }),
      view_once_opened: Boolean(payload.view_once_opened),
      view_once_opened_at: payload.view_once_opened_at ?? null,
      view_once_opened_by: payload.view_once_opened_by ?? null,
    }
  },

  async fetchViewOnceMedia(
    threadId: string,
    messageId: string,
    attachmentId: string,
    token: string
  ): Promise<Blob> {
    return apiClient.getBlob(
      `/api/chat/threads/${threadId}/messages/${messageId}/view-once/media`,
      { attachmentId },
      { 'x-view-once-token': token }
    )
  },

  async completeViewOnce(threadId: string, messageId: string): Promise<void> {
    try {
      await apiClient.post(`/api/chat/threads/${threadId}/messages/${messageId}/view-once/complete`)
    } catch (error) {
      console.error('Error completing View Once session:', error)
    }
  },

  async markMessagesAsRead(threadId: string, messageIds: string[], userId: string): Promise<void> {
    if (!userId || !messageIds.length) return

    try {
      await apiClient.post(`/api/chat/threads/${threadId}/read`, { message_ids: messageIds })
    } catch (error) {
      console.error('Error in markMessagesAsRead:', error)
      markLocalMessagesAsRead(threadId, userId)
    }
  },

  /** Re-sync this user's `chat_participants.unread_count` from `message_reads` (e.g. list showed unread before messages loaded). */
  async recalculateThreadUnreadForMe(threadId: string): Promise<void> {
    await apiClient.post(`/api/chat/threads/${threadId}/read`, { recalculate: true })
  },

  async deleteMessage(messageId: string): Promise<void> {
    if (fallbackEnabled) {
      deleteLocalMessage(messageId)
      return
    }

    try {
      const { error } = await supabase
        .from('chat_messages')
        .update({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
          content: '',
          ciphertext: null,
          sender_device_id: null,
        })
        .eq('id', messageId)

      if (error) {
        throw error
      }
    } catch (error) {
      console.error('Error deleting message:', error)
      activateFallback(error)
      deleteLocalMessage(messageId)
    }
  },

  async deleteMessageForMe(
    threadId: string,
    messageId: string,
    _userId: string,
    attachmentId?: string
  ): Promise<{ messageDeleted?: boolean; attachments?: Array<{ id: string }> }> {
    return supabaseMessagingService.deleteChatMessage(
      threadId,
      messageId,
      false,
      attachmentId
    )
  },

  async deleteMessageForEveryone(
    threadId: string,
    messageId: string,
    _userId: string,
    attachmentId?: string
  ): Promise<{ messageDeleted?: boolean; attachments?: Array<{ id: string }> }> {
    return supabaseMessagingService.deleteChatMessage(
      threadId,
      messageId,
      true,
      attachmentId
    )
  },

  async deleteChatMessage(
    threadId: string,
    messageId: string,
    deleteForEveryone: boolean,
    attachmentId?: string
  ): Promise<{ messageDeleted?: boolean; attachments?: Array<{ id: string }> }> {
    if (fallbackEnabled) {
      deleteLocalMessage(messageId)
      return { messageDeleted: true, attachments: [] }
    }

    try {
      return await apiClient.delete(
        `/api/chat/threads/${threadId}/messages/${messageId}`,
        {
          delete_for_everyone: deleteForEveryone,
          ...(attachmentId ? { attachment_id: attachmentId } : {}),
        }
      )
    } catch (error) {
      console.error('Error deleting message:', error)
      throw error
    }
  },

  async updateMessage(
    threadId: string,
    messageId: string,
    content: string,
    linkPreview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  ): Promise<ChatMessage> {
    const trimmed = typeof content === 'string' ? content.trim() : ''
    if (!trimmed) throw new Error('Message content cannot be empty')

    if (fallbackEnabled) {
      const list = localMessages.get(threadId)
      const idx = list?.findIndex((m) => m.id === messageId) ?? -1
      if (!list || idx < 0) throw new Error('Message not found')
      const prev = list[idx]
      const now = new Date().toISOString()
      const updated: ChatMessage = {
        ...prev,
        content: trimmed,
        updated_at: now,
        is_edited: true,
      }
      const next = [...list]
      next[idx] = updated
      localMessages.set(threadId, next)
      notifyMessageSubscribers(updated, { skipPush: true })
      return updated
    }

    try {
      const patchBody: Record<string, unknown> = {
        content: await encodeMessageContent(threadId, trimmed),
        ...(linkPreview !== undefined ? { metadata: { linkPreview } } : {}),
      }
      const res = await apiClient.patch<{ data: Record<string, unknown> }>(
        `/api/chat/threads/${threadId}/messages/${messageId}`,
        patchBody
      )
      const rawMessage = res.data
      if (!rawMessage || typeof rawMessage !== 'object') throw new Error('No message returned')
      const formattedMessage = await showStoredMessage(rawMessage)

      return formattedMessage
    } catch (error) {
      console.error('Error updating message:', error)
      throw error
    }
  },

  async clearThreadMessagesForMe(threadId: string, _userId: string): Promise<void> {
    if (fallbackEnabled) {
      const threadMessages = localMessages.get(threadId) || []
      threadMessages.forEach((message) => deleteLocalMessage(message.id))
      return
    }

    const existing = clearThreadMessagesForMeInFlight.get(threadId)
    if (existing) {
      await existing
      return
    }

    const pending = (async () => {
      try {
        await apiClient.post(`/api/chat/threads/${threadId}/messages/clear`)
      } catch (error) {
        console.error('Error clearing thread messages for me:', error)
        activateFallback(error)
        const threadMessages = localMessages.get(threadId) || []
        threadMessages.forEach((message) => deleteLocalMessage(message.id))
      } finally {
        clearThreadMessagesForMeInFlight.delete(threadId)
      }
    })()

    clearThreadMessagesForMeInFlight.set(threadId, pending)
    await pending
  },

  async canDeleteForEveryone(
    threadId: string,
    messageId: string,
    userId: string
  ): Promise<boolean> {
    const cacheKey = getCanDeletePermissionKey(messageId, userId)

    if (canDeletePermissionCache.has(cacheKey)) {
      return canDeletePermissionCache.get(cacheKey) === true
    }

    const existingRequest = canDeletePermissionInFlight.get(cacheKey)
    if (existingRequest) {
      return existingRequest
    }

    const permissionRequest = (async () => {
      try {
        if (fallbackEnabled) {
          const msg = findLocalMessageById(messageId)
          const canDelete = Boolean(
            msg && msg.sender_id === userId && !msg.is_deleted
          )
          canDeletePermissionCache.set(cacheKey, canDelete)
          return canDelete
        }

        const data = await apiClient.get<{ canDelete: boolean }>(
          `/api/chat/threads/${threadId}/messages/${messageId}/can-delete-for-everyone`
        )
        const canDelete = data?.canDelete === true
        canDeletePermissionCache.set(cacheKey, canDelete)
        return canDelete
      } catch (error) {
        console.error('Error in canDeleteForEveryone:', error)
        canDeletePermissionCache.set(cacheKey, false)
        return false
      } finally {
        canDeletePermissionInFlight.delete(cacheKey)
      }
    })()

    canDeletePermissionInFlight.set(cacheKey, permissionRequest)

    try {
      return await permissionRequest
    } catch (error) {
      console.error('Error in canDeleteForEveryone:', error)
      return false
    }
  },

  subscribeToUserThreads(currentUser: ChatParticipant, callback: ThreadSubscriber): () => void {
    const existing = threadSubscribers.get(currentUser.id)
    const callbacks = existing ?? new Set<ThreadSubscriber>()
    callbacks.add(callback)
    threadSubscribers.set(currentUser.id, callbacks)

    if (!threadsSubscription && !fallbackEnabled) {
      initializeSubscriptions(currentUser)
    }

    if (fallbackEnabled) {
      getLocalThreadsForUser(currentUser.id).forEach((thread) => callback(thread))
    }

    return () => {
      const subs = threadSubscribers.get(currentUser.id)
      if (!subs) return
      subs.delete(callback)
      if (subs.size === 0) {
        threadSubscribers.delete(currentUser.id)
      }
    }
  },

  subscribeToThread(threadId: string, callback: MessageSubscriber, currentUserForInit?: ChatParticipant | null): () => void {
    const existing = messageSubscribers.get(threadId)
    const callbacks = existing ?? new Set<MessageSubscriber>()
    callbacks.add(callback)
    messageSubscribers.set(threadId, callbacks)

    // Ensure base thread subscriptions are initialized if not already.
    // Prefer explicit current user from caller to avoid auth-session timing races.
    if (!threadsSubscription && !fallbackEnabled) {
      if (currentUserForInit?.id) {
        initializeSubscriptions(currentUserForInit)
      } else {
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session?.user) {
            const currentUser: ChatParticipant = {
              id: session.user.id,
              name: session.user.user_metadata?.full_name || session.user.email || 'User'
            }
            initializeSubscriptions(currentUser)
          }
        })
      }
    }

    if (!fallbackEnabled && !threadMessageChannels.has(threadId)) {
      const channelName = `chat_messages:${threadId}:${Date.now().toString(36)}`
      /**
       * INSERT: fetch joined row + receipts/attachments once (Realtime payload lacks joins).
       * UPDATE: bulk row updates (e.g. clear chat for me) emit one event per row - hydrating each causes an N-way `chat_messages` storm; map the payload and merge client-side instead.
       */
      const hydrateThreadMessageInsert = async (
        row: Record<string, unknown>,
        options?: { retryAttachments?: boolean }
      ): Promise<void> => {
        if (deniedRealtimeThreadIds.has(threadId)) return
        try {
          const meta = row.metadata && typeof row.metadata === 'object'
            ? (row.metadata as Record<string, unknown>)
            : null
          const viewOnce = row.view_once === true || meta?.view_once === true
          const formatted = await presentRealtimeMessage(threadId, row, {
            retryAttachments: options?.retryAttachments ?? viewOnce,
          })
          notifyMessageSubscribers(formatted, { skipPush: true })
        } catch (error) {
          console.warn('Realtime thread message hydration failed, using lightweight payload:', error)
          const fallback = await presentRealtimeMessage(threadId, row)
          notifyMessageSubscribers(fallback, { skipPush: true })
        }
      }

      const relayThreadMessageUpdate = async (row: Record<string, unknown>): Promise<void> => {
        if (deniedRealtimeThreadIds.has(threadId)) return
        const meta = row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : null
        if (row.view_once === true || meta?.view_once === true) {
          await hydrateThreadMessageInsert(row, { retryAttachments: true })
          return
        }

        // Soft-delete / clear-chat UPDATEs should stay lightweight to avoid N-way hydrate storms.
        if (row.is_deleted === true) {
          notifyMessageSubscribers(await showStoredMessage(row), { skipPush: true })
          return
        }

        const messageType = typeof row.message_type === 'string' ? row.message_type : 'text'
        const likelyHasAttachments =
          messageType === 'image' ||
          messageType === 'video' ||
          messageType === 'audio' ||
          messageType === 'voice' ||
          messageType === 'file' ||
          messageType === 'document' ||
          meta?.has_attachments === true ||
          (typeof meta?.attachment_count === 'number' && meta.attachment_count > 0) ||
          Array.isArray(meta?.attachments)

        // API "touches" the row after attachment insert so clients refetch once media is stored.
        if (likelyHasAttachments) {
          await hydrateThreadMessageInsert(row, { retryAttachments: true })
          return
        }

        notifyMessageSubscribers(await showStoredMessage(row), { skipPush: true })
      }

      const channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
            filter: `thread_id=eq.${threadId}`,
          },
          async (payload) => hydrateThreadMessageInsert(payload.new as Record<string, unknown>)
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'chat_messages',
            filter: `thread_id=eq.${threadId}`,
          },
          async (payload) => relayThreadMessageUpdate(payload.new as Record<string, unknown>)
        )
        .subscribe()

      threadMessageChannels.set(threadId, channel)
    }

    return () => {
      const subs = messageSubscribers.get(threadId)
      if (!subs) return
      subs.delete(callback)
      if (subs.size === 0) {
        messageSubscribers.delete(threadId)
        const channel = threadMessageChannels.get(threadId)
        if (channel) {
          try { supabase.removeChannel(channel) } catch {}
          threadMessageChannels.delete(threadId)
        }
      }
    }
  },

  subscribeToCallSignals(threadId: string, callback: CallSignalSubscriber): () => void {
    if (!threadId) return () => {}

    if (fallbackEnabled) {
      return this.subscribeToThread(threadId, (msg) => {
        if (ALL_CALL_SIGNAL_MESSAGE_TYPES.includes(msg.message_type || '')) {
          callback(msg)
        }
      })
    }

    const channelName = `call_signals:${threadId}:${Date.now().toString(36)}`
    const callChannel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'call_sessions',
          filter: `thread_id=eq.${threadId}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>
          const status = row?.status
          if (status !== 'ringing' && status !== 'initiated') return
          callback(callSessionInsertToChatMessage(row))
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'call_sessions',
          filter: `thread_id=eq.${threadId}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>
          const mapped = callSessionUpdateToChatMessage(row, payload.old as Record<string, unknown>)
          if (mapped) callback(mapped as ChatMessage)
        }
      )
      .subscribe()

    return () => {
      try { supabase.removeChannel(callChannel) } catch {}
    }
  },

  async updateMessageSenderInfo(messageId: string, threadId?: string): Promise<ChatMessage | null> {
    if (!threadId) return null
    try {
      const message = await fetchHydratedThreadMessage(threadId, messageId)
      return message ? showStoredMessage(message) : null
    } catch (error) {
      console.error('Error updating message sender info:', error)
      return null
    }
  },

  cleanup(): void {
    cleanupSubscriptions()
    threadSubscribers.clear()
    messageSubscribers.clear()
  },

  /**
   * Find an existing group chat thread for a specific group
   */
  async findGroupThread(groupId: string, currentUserId?: string): Promise<ChatThread | null> {
    try {
      const { data: groupThread, error } = await supabase
        .from('chat_threads')
        .select('*')
        .eq('type', 'group')
        .eq('group_id', groupId)
        .maybeSingle()

      if (error) {
        console.error('Error finding group thread:', error)
        return null
      }

      if (!groupThread) return null

      const thread = await formatThread(groupThread, currentUserId || '')
      return thread
    } catch (error) {
      console.error('Error finding group thread:', error)
      return null
    }
  },

  /**
   * Get all members of a group
   */
  async getGroupMembers(groupId: string): Promise<Array<{ user_id: string; role: string }>> {
    try {
      const { data, error } = await supabase
        .from('group_memberships')
        .select('user_id, role')
        .eq('group_id', groupId)
        .eq('status', 'active')

      if (error) throw error
      return data || []
    } catch (error) {
      console.error('Error fetching group members:', error)
      return []
    }
  },

  /**
   * Get user profiles by IDs and convert to ChatParticipants
   */
  async getUsersByIds(userIds: string[]): Promise<ChatParticipant[]> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .in('id', userIds)

      if (error) throw error

      return (data || []).map(profile => ({
        id: profile.id,
        name: profile.full_name || profile.username || 'Unknown',
        username: profile.username,
        avatar_url: profile.avatar_url,
      }))
    } catch (error) {
      console.error('Error fetching users by IDs:', error)
      return []
    }
  },

  /** Stop applying incoming realtime rows to UI (call when user leaves a group chat thread). */
  denyRealtimeForThread(threadId: string) {
    deniedRealtimeThreadIds.add(threadId)
  },

  /** Allow realtime again after the user regains thread access (e.g. re-joined group). */
  allowRealtimeForThread(threadId: string) {
    deniedRealtimeThreadIds.delete(threadId)
  },
}
