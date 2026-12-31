'use client'

import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { usePathname } from 'next/navigation'
import {
  ChatMessage,
  ChatThread,
  RecentCallEntry,
  shouldSkipOptimisticMessageSend,
  supabaseMessagingService,
} from '@/features/chat/services/supabaseMessagingService'
import { CHAT_THREAD_MARKED_READ_EVENT } from '@/features/chat/threadReadEvents'
import { toCallSessionStatusMessageType } from '@/features/chat/services/callSessionRealtime'
import { useAuth } from './AuthContext'
import { supabase } from '@/lib/supabase'
import { apiClient, ApiError, isChatLockedError, isParentalRestrictedError } from '@/lib/api-client'
import { useChatLock } from '@/contexts/ChatLockContext'
import {
  CHAT_LOCK_CHANGED_EVENT,
  CHAT_LOCK_SESSION_ENDED_EVENT,
} from '@/features/chat/chatLockEvents'
import toast from 'react-hot-toast'
import { usePresence } from '@/shared/hooks/usePresence'
import { openCallWindow, buildCallUrl } from '@/shared/utils/callWindow'
import { parseCallMediaResponse, writeCallBootstrap } from '@/lib/call-media/bootstrap'
import { generateCallE2eeKey, readCallE2eeKey } from '@/lib/call-media/e2ee-key'
import {
  callTokenDeviceFields,
  ensureCallDeviceRegistered,
  openOwnSealedCallKey,
  prepareSealedCall,
} from '@/lib/call-e2ee/client'
import {
  FriendsRequiredForCallError,
  dispatchFriendsRequiredForCall,
  isFriendsRequiredForCallError,
} from '@/shared/utils/friendsRequiredCall'

/** Realtime UPDATEs use a lightweight mapper (no attachments/sender joins); preserve rich fields from cache. */
function mergeChatMessageRealtime(prev: ChatMessage, incoming: ChatMessage): ChatMessage {
  const incomingEmptyReads = !(incoming.read_by && incoming.read_by.length)
  const incomingAttachmentsBlank =
    (incoming.attachments?.length || 0) > 0 && incoming.attachments!.every((attachment) => !attachment.url)
  const previousHasMedia = (prev.attachments || []).some((attachment) => attachment.url)
  const incomingEmptyAttachments = !(incoming.attachments && incoming.attachments.length) || (incomingAttachmentsBlank && previousHasMedia)
  const incomingEmptyReactions = !(incoming.reactions && incoming.reactions.length)
  const senderLooksStub =
    incoming.sender?.name === 'Loading...' &&
    incoming.sender?.id === incoming.sender_id
  // Realtime payloads often omit per-user / join flags — preserve client state.
  const preserveStarred = incoming.is_starred === undefined
  const preservePinned = incoming.is_pinned === undefined
  return {
    ...incoming,
    read_by: incomingEmptyReads ? prev.read_by : (incoming.read_by ?? []),
    attachments: incomingEmptyAttachments ? prev.attachments : incoming.attachments,
    reactions: incomingEmptyReactions ? prev.reactions : incoming.reactions,
    sender: senderLooksStub ? prev.sender : incoming.sender,
    content:
      (prev.e2ee_version === 2 || prev.e2ee_version === 3) && !prev.e2ee_locked && incoming.e2ee_locked
        ? prev.content
        : incoming.content,
    e2ee_locked:
      (prev.e2ee_version === 2 || prev.e2ee_version === 3) && !prev.e2ee_locked && incoming.e2ee_locked
        ? false
        : incoming.e2ee_locked,
    view_once: Boolean(incoming.view_once || prev.view_once),
    view_once_opened: Boolean(incoming.view_once_opened || prev.view_once_opened),
    view_once_opened_at:
      incoming.view_once_opened_at !== undefined ? incoming.view_once_opened_at : prev.view_once_opened_at,
    view_once_opened_by:
      incoming.view_once_opened_by !== undefined ? incoming.view_once_opened_by : prev.view_once_opened_by,
    is_starred: preserveStarred ? prev.is_starred : incoming.is_starred,
    is_pinned: preservePinned ? prev.is_pinned : incoming.is_pinned,
    pinned_at: preservePinned
      ? prev.pinned_at
      : (incoming.pinned_at !== undefined ? incoming.pinned_at : prev.pinned_at),
    pinned_by: preservePinned
      ? prev.pinned_by
      : (incoming.pinned_by !== undefined ? incoming.pinned_by : prev.pinned_by),
  }
}

function sortChatMessagesByCreatedAt(messages: ChatMessage[]): ChatMessage[] {
  return [...messages].sort((a, b) => {
    const ta = new Date(a.created_at).getTime()
    const tb = new Date(b.created_at).getTime()
    if (ta !== tb) return ta - tb
    return String(a.id).localeCompare(String(b.id))
  })
}

function previewFromChatMessage(message: ChatMessage): string | null {
  if (message.is_deleted) return 'This message was deleted'
  if (message.view_once) {
    const kind = (message.metadata as { view_once_kind?: string } | undefined)?.view_once_kind
    if (kind === 'video') return '🎥 Video'
    return '📷 Photo'
  }
  if (message.e2ee_version === 2 || message.e2ee_version === 3) {
    if (message.e2ee_locked || !message.content?.trim()) return '🔒 Encrypted message'
  }
  const text = (message.content || '').trim()
  if (text) return text.length > 100 ? `${text.slice(0, 97)}...` : text
  const attachments = message.attachments || []
  if (attachments.length > 0) {
    if (attachments.some((a) => a.type === 'image')) return '📷 Photo'
    if (attachments.some((a) => a.type === 'video')) return '🎥 Video'
    if (attachments.some((a) => a.mimeType?.startsWith('audio/') || a.name?.match(/\.(webm|ogg|m4a|mp3)$/i))) {
      return '🎤 Voice message'
    }
    return 'Shared an attachment'
  }
  const mt = message.message_type || ''
  if (mt === 'image') return '📷 Photo'
  if (mt === 'video') return '🎥 Video'
  if (mt === 'audio' || mt === 'voice') return '🎤 Voice message'
  if (mt === 'file' || mt === 'document') return 'Shared an attachment'
  if (mt === 'scheduled_call') {
    const meta = (message.metadata || {}) as {
      title?: string | null
      call_type?: string | null
    }
    if (typeof meta.title === 'string' && meta.title.trim()) {
      return `📅 ${meta.title.trim()}`
    }
    return meta.call_type === 'video' ? '📅 Scheduled video call' : '📅 Scheduled voice call'
  }
  return text || null
}

const SKIP_THREAD_PREVIEW_MESSAGE_TYPES = new Set([
  'initiated',
  'ringing',
  'active',
  'declined',
  'ended',
  'missed',
  'failed',
  'accepted_on_another_device',
  'disappearing_messages',
  'message_pinned',
])

function readClientSendId(metadata: ChatMessage['metadata']): string | undefined {
  if (!metadata || typeof metadata !== 'object') return undefined
  const raw = (metadata as Record<string, unknown>).__clientSendId
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined
}

function mergeMessagesWithRealtimeDedupe(
  current: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>()

  current.forEach((msg) => {
    byId.set(msg.id, msg)
  })

  for (const message of incoming) {
    const sendId = readClientSendId(message.metadata)
    if (sendId) {
      for (const [id, existing] of byId) {
        if (
          id.startsWith('optimistic:') &&
          readClientSendId(existing.metadata) === sendId
        ) {
          byId.delete(id)
          break
        }
      }
    }
    const prev = byId.get(message.id)
    byId.set(message.id, prev ? mergeChatMessageRealtime(prev, message) : message)
  }

  return sortChatMessagesByCreatedAt(Array.from(byId.values()))
}

function newClientSendId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `cs_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
}

interface ChatParticipant {
  id: string
  name: string
  avatarUrl?: string
}

interface ThreadOptions {
  participant_ids?: string[]
  type?: 'direct' | 'group'
  name?: string
  group_id?: string
  metadata?: Record<string, any>
  openInDock?: boolean
}

export interface CallRequest {
  threadId: string
  type: 'audio' | 'video'
  callerId: string
  callerName?: string
  callerAvatarUrl?: string
  roomId?: string
  token?: string
  targetUserId?: string
  callId?: string
  isGroupCall?: boolean
  isRejoin?: boolean
  /** ISO timestamp of this invite attempt - changes on re-invite so Accept UI can show again. */
  invitedAt?: string
}

export interface ActiveCallInfo {
  threadId: string
  callId: string
  roomId: string
  callType: 'audio' | 'video'
  participantCount: number
  isGroupCall: boolean
}

interface ProductionChatContextType {
  startChatWithMembers: (participants: ChatParticipant[], options?: ThreadOptions) => Promise<string | null>
  openThread: (threadId: string, seedThread?: ChatThread | null) => void
  startCall: (
    threadId: string,
    type: 'audio' | 'video',
    targetUserId?: string,
    targetUserName?: string,
    targetUserAvatarUrl?: string,
    options?: { forceGroupCall?: boolean }
  ) => Promise<void>
  joinCall: (threadId: string) => Promise<void>
  callRequests: Record<string, CallRequest>
  activeCallsByThread: Record<string, ActiveCallInfo>
  currentUser: ChatParticipant | null
  clearCallRequest: (threadId: string) => void
  openThreads: string[]
  closeThread: (threadId: string) => void
  getThreadById: (threadId: string) => ChatThread | undefined
  getMessagesForThread: (threadId: string) => ChatMessage[]
  /** True until the first messages fetch for this thread completes (success or error). */
  isMessagesLoadingForThread: (threadId: string) => boolean
  /** Whether older pages exist beyond the initial page-0 load (undefined while loading). */
  getThreadHasOlderMessages: (threadId: string) => boolean | undefined
  sendMessage: (threadId: string, text: string, payload?: any) => Promise<boolean>
  minimizedThreadIds: string[]
  markThreadRead: (threadId: string) => void
  threads: ChatThread[]
  callHistoryThreads: ChatThread[]
  setCallHistoryThreads: React.Dispatch<React.SetStateAction<ChatThread[]>>
  recentCallEntries: RecentCallEntry[]
  setRecentCallEntries: React.Dispatch<React.SetStateAction<RecentCallEntry[]>>
  recentCallsPage: number
  recentCallsHasMore: boolean
  recentCallsLoaded: boolean
  setRecentCallsPagination: (next: { page: number; hasMore: boolean; loaded: boolean }) => void
  setThreadArchived: (threadId: string, archived: boolean) => Promise<void>
  setThreadBlocked: (threadId: string, is_block: boolean) => Promise<void>
  setThreadPinned: (threadId: string, pinned: boolean) => Promise<void>
  setThreadMuted: (
    threadId: string,
    muted: boolean,
    duration?: '8h' | '1w' | 'always'
  ) => Promise<void>
  setThreadFavourite: (threadId: string, is_favourite: boolean) => Promise<void>
  setThreadDisappearingDuration: (threadId: string, durationSec: number) => Promise<void>
  clearMessagesForUser: (threadId: string, userId: string) => void
  markMessageDeletedForUser: (threadId: string, messageId: string, userId: string) => void
  setMessagesForThread: (threadId: string, messages: ChatMessage[]) => void
}

function parseCallSessionMetadata(raw: unknown): Record<string, any> {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw)
      return typeof p === 'object' && p && !Array.isArray(p) ? p : {}
    } catch {
      return {}
    }
  }
  return typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, any>) : {}
}

const ProductionChatContext = createContext<ProductionChatContextType | undefined>(undefined)

export const useProductionChat = () => {
  const context = useContext(ProductionChatContext)
  if (context === undefined) {
    throw new Error('useProductionChat must be used within a ProductionChatProvider')
  }
  return context
}

export const ProductionChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth()
  const pathname = usePathname()
  const isChatRoute = Boolean(pathname?.startsWith('/chat'))
  const { isThreadUnlocked, unlockedThreadKey } = useChatLock()
  usePresence()
  const [callRequests, setCallRequests] = useState<Record<string, CallRequest>>({})
  const [activeCallsByThread, setActiveCallsByThread] = useState<Record<string, ActiveCallInfo>>({})
  const [openThreads, setOpenThreads] = useState<string[]>([])
  const [threads, setThreads] = useState<ChatThread[]>([])
  const [callHistoryCache, setCallHistoryCache] = useState<{
    userId: string
    threads: ChatThread[]
    entries: RecentCallEntry[]
    page: number
    hasMore: boolean
    loaded: boolean
  } | null>(null)
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({})
  const [hasOlderByThread, setHasOlderByThread] = useState<Record<string, boolean>>({})
  const messagesRef = useRef<Record<string, ChatMessage[]>>({})
  const messagesLoadInFlightRef = useRef<Set<string>>(new Set())
  const threadsRef = useRef<ChatThread[]>([])
  const callRequestsRef = useRef<Record<string, CallRequest>>({})
  const callStartInFlightRef = useRef<Set<string>>(new Set())
  /** Dedupes poll + Realtime so we do not open two modals for the same call_id. */
  const dispatchedIncomingCallIdsRef = useRef<Set<string>>(new Set())
  /** Main window: pause any call poll while a call is active (accept is signaled via postMessage). */
  const pauseIncomingCallsPollRef = useRef(false)
  const messageCatchUpInFlightRef = useRef<Set<string>>(new Set())
  const focusedThreadId = useMemo(() => {
    if (!pathname?.startsWith('/chat/')) return null
    const raw = pathname.slice('/chat/'.length).split(/[/?#]/)[0] || ''
    if (!raw || raw === 'calls') return null
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }, [pathname])
  const focusedThreadIdRef = useRef<string | null>(focusedThreadId)
  useEffect(() => {
    focusedThreadIdRef.current = focusedThreadId
  }, [focusedThreadId])

  const userId = user?.id
  const userEmail = user?.email
  const userMetaFullName = user?.user_metadata?.full_name as string | undefined
  const userMetaFirstName = user?.user_metadata?.first_name as string | undefined
  const userMetaLastName = user?.user_metadata?.last_name as string | undefined
  const userMetaAvatar =
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined) ||
    (user?.user_metadata?.profile_image as string | undefined)

  const currentUser = useMemo((): ChatParticipant | null => {
    if (!userId) return null
    const displayName =
      userMetaFullName ||
      [userMetaFirstName, userMetaLastName].filter(Boolean).join(' ') ||
      userEmail
    return {
      id: userId,
      name: displayName || userEmail || 'User',
      avatarUrl: userMetaAvatar,
    }
  }, [userId, userEmail, userMetaFullName, userMetaFirstName, userMetaLastName, userMetaAvatar])

  useEffect(() => {
    if (!currentUser?.id || typeof window === 'undefined') return
    const requestsInFlight = new Set<string>()
    let active = true

    const refreshThreadDetails = async (threadId: string) => {
      const normalizedId = threadId.trim()
      if (!normalizedId || requestsInFlight.has(normalizedId)) return
      requestsInFlight.add(normalizedId)

      try {
        const thread = await supabaseMessagingService.fetchThreadDetail(currentUser.id, normalizedId)
        if (!active || !thread) return

        setThreads((previous) => {
          const index = previous.findIndex((item) => item.id === thread.id)
          if (index < 0) return [thread, ...previous]
          return previous.map((item) =>
            item.id === thread.id
              ? {
                  ...item,
                  ...thread,
                  participants: thread.participants.length
                    ? thread.participants
                    : item.participants,
                }
              : item
          )
        })
        window.dispatchEvent(
          new CustomEvent('chatThreadDetailsUpdated', { detail: { thread } })
        )
      } catch (error) {
        console.error('Could not refresh chat thread from notification:', error)
      } finally {
        requestsInFlight.delete(normalizedId)
      }
    }

    const onForegroundPush = (event: Event) => {
      const data = (event as CustomEvent<{ data?: Record<string, unknown> }>).detail?.data
      if (String(data?.type || '').toLowerCase() !== 'chat_message') return
      const threadId = data?.thread_id ?? data?.threadId ?? data?.chat_thread_id
      if (typeof threadId === 'string') void refreshThreadDetails(threadId)
    }

    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'CHAT_PUSH_RECEIVED') return
      const threadId = event.data?.threadId
      if (typeof threadId === 'string') void refreshThreadDetails(threadId)
    }

    window.addEventListener('fcm-foreground-message', onForegroundPush)
    navigator.serviceWorker?.addEventListener('message', onServiceWorkerMessage)
    return () => {
      active = false
      window.removeEventListener('fcm-foreground-message', onForegroundPush)
      navigator.serviceWorker?.removeEventListener('message', onServiceWorkerMessage)
    }
  }, [currentUser?.id])

  const callHistoryThreads =
    userId && callHistoryCache?.userId === userId ? callHistoryCache.threads : []
  const recentCallEntries =
    userId && callHistoryCache?.userId === userId ? callHistoryCache.entries : []
  const recentCallsPage =
    userId && callHistoryCache?.userId === userId ? callHistoryCache.page : -1
  const recentCallsHasMore =
    userId && callHistoryCache?.userId === userId ? callHistoryCache.hasMore : true
  const recentCallsLoaded =
    Boolean(userId && callHistoryCache?.userId === userId && callHistoryCache.loaded)
  const emptyCallHistoryCache = (id: string) => ({
    userId: id,
    threads: [] as ChatThread[],
    entries: [] as RecentCallEntry[],
    page: -1,
    hasMore: true,
    loaded: false,
  })
  const setCallHistoryThreads = useCallback<
    React.Dispatch<React.SetStateAction<ChatThread[]>>
  >(
    (nextThreads) => {
      if (!userId) return
      setCallHistoryCache((prev) => {
        const current =
          prev?.userId === userId ? prev : emptyCallHistoryCache(userId)
        return {
          ...current,
          threads:
            typeof nextThreads === 'function'
              ? nextThreads(current.threads)
              : nextThreads,
        }
      })
    },
    [userId]
  )
  const setRecentCallEntries = useCallback<
    React.Dispatch<React.SetStateAction<RecentCallEntry[]>>
  >(
    (nextEntries) => {
      if (!userId) return
      setCallHistoryCache((prev) => {
        const current =
          prev?.userId === userId ? prev : emptyCallHistoryCache(userId)
        return {
          ...current,
          entries:
            typeof nextEntries === 'function'
              ? nextEntries(current.entries)
              : nextEntries,
        }
      })
    },
    [userId]
  )
  const setRecentCallsPagination = useCallback(
    (next: { page: number; hasMore: boolean; loaded: boolean }) => {
      if (!userId) return
      setCallHistoryCache((prev) => {
        const current =
          prev?.userId === userId ? prev : emptyCallHistoryCache(userId)
        return {
          ...current,
          page: next.page,
          hasMore: next.hasMore,
          loaded: next.loaded,
        }
      })
    },
    [userId]
  )

  useEffect(() => {
    callRequestsRef.current = callRequests
  }, [callRequests])

  useEffect(() => {
    if (!currentUser?.id) return
    let cancelled = false
    void ensureCallDeviceRegistered().catch(() => {
      if (cancelled) return
    })
    return () => {
      cancelled = true
    }
  }, [currentUser?.id])

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    threadsRef.current = threads
  }, [threads])

  // Warm only lightweight call helpers after idle. Heavy VideoSDK/LiveKit bundles
  // load on demand when a call starts - preloading them on every authenticated page
  // competed with feed/chat for bandwidth and main-thread time.
  useEffect(() => {
    if (typeof window === 'undefined' || !userId) return
    let cancelled = false
    const windowWithIdle = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
      cancelIdleCallback?: (handle: number) => void
    }
    const preload = () => {
      if (cancelled) return
      void import('@/shared/utils/callWindow')
    }

    if (windowWithIdle.requestIdleCallback) {
      const idleId = windowWithIdle.requestIdleCallback(preload, { timeout: 8000 })
      return () => {
        cancelled = true
        try { windowWithIdle.cancelIdleCallback?.(idleId) } catch {}
      }
    }

    const timer = window.setTimeout(preload, 5000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [userId])

  const openThread = useCallback(async (threadId: string, seedThread?: ChatThread | null) => {
    supabaseMessagingService.allowRealtimeForThread(threadId)

    // Subscribe immediately - do not wait on detail fetch or realtime is delayed/missed.
    setOpenThreads((prev) => (prev.includes(threadId) ? prev : [...prev, threadId]))

    if (seedThread?.id === threadId) {
      setThreads((prev) => {
        if (prev.some((t) => t.id === threadId)) return prev
        return [...prev, seedThread]
      })
    }

    const haveThread =
      Boolean(seedThread?.id === threadId) ||
      threadsRef.current.some((t) => t.id === threadId)

    if (!haveThread && currentUser) {
      try {
        let thread = await supabaseMessagingService.fetchThreadDetail(currentUser.id, threadId)
        if (!thread) {
          const { threads: userThreads } = await supabaseMessagingService.getUserThreads(currentUser, {
            limit: 20,
            page: 0,
          })
          thread = userThreads.find((t) => t.id === threadId) ?? null
        }
        if (thread) {
          setThreads((prev) => {
            if (prev.some((t) => t.id === threadId)) return prev
            return [...prev, thread]
          })
        }
      } catch (error) {
        console.error('Error loading thread:', error)
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('openChatThread', { detail: { threadId } }))
    }
  }, [currentUser])

  const closeThread = useCallback((threadId: string) => {
    setOpenThreads(prev => prev.filter(id => id !== threadId))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('closeChatThread', { detail: { threadId } }))
    }
  }, [])

  const applyThreadPreviewFromMessage = useCallback(
    (threadId: string, message: ChatMessage, opts?: { isNew?: boolean }) => {
      if (!currentUser?.id) return
      const mt = message.message_type || ''
      if (SKIP_THREAD_PREVIEW_MESSAGE_TYPES.has(mt)) return

      const preview = previewFromChatMessage(message)
      const at = message.created_at || new Date().toISOString()
      const isOwn = message.sender_id === currentUser.id
      const isFocused = focusedThreadIdRef.current === threadId
      const bumpUnread =
        Boolean(opts?.isNew) &&
        !isOwn &&
        !isFocused &&
        !message.is_deleted &&
        !(currentUser.id && message.deleted_for?.includes(currentUser.id))

      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === threadId)
        if (idx < 0) return prev
        const existing = prev[idx]
        const nextUnread = bumpUnread
          ? (existing.unread_count ?? 0) + 1
          : existing.unread_count ?? 0
        const next: ChatThread = {
          ...existing,
          last_message_preview:
            preview !== null ? preview : existing.last_message_preview,
          last_message_at: at,
          updated_at: at,
          unread_count: nextUnread,
        }
        const without = [...prev.slice(0, idx), ...prev.slice(idx + 1)]
        return [next, ...without]
      })

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('chatThreadPreviewUpdated', {
            detail: {
              threadId,
              last_message_preview: preview,
              last_message_at: at,
              unreadDelta: bumpUnread ? 1 : 0,
              clearUnread: false,
            },
          })
        )
        if (bumpUnread) {
          void import('@/features/settings/sounds/messageToneService').then(({ playMessageTone }) => {
            void playMessageTone()
          })
        }
      }
    },
    [currentUser?.id]
  )

  const handleGroupChatLeft = useCallback(
    (e: Event) => {
      const tid = (e as CustomEvent<{ threadId?: string }>).detail?.threadId
      if (!tid) return
      supabaseMessagingService.denyRealtimeForThread(tid)
      closeThread(tid)
      setThreads((prev) => prev.filter((t) => t.id !== tid))
      setMessages((prev) => {
        const { [tid]: _removed, ...rest } = prev
        return rest
      })
    },
    [closeThread]
  )

  const handleChatThreadDeleted = useCallback(
    (e: Event) => {
      const tid = (e as CustomEvent<{ threadId?: string }>).detail?.threadId
      if (!tid) return
      supabaseMessagingService.denyRealtimeForThread(tid)
      closeThread(tid)
      setThreads((prev) => prev.filter((t) => t.id !== tid))
      setMessages((prev) => {
        const { [tid]: _removed, ...rest } = prev
        return rest
      })
    },
    [closeThread]
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handler = handleGroupChatLeft as EventListener
    window.addEventListener('groupChatLeft', handler)
    return () => window.removeEventListener('groupChatLeft', handler)
  }, [handleGroupChatLeft])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handler = handleChatThreadDeleted as EventListener
    window.addEventListener('chatThreadDeleted', handler)
    return () => window.removeEventListener('chatThreadDeleted', handler)
  }, [handleChatThreadDeleted])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onLockChanged = (event: Event) => {
      const thread = (event as CustomEvent<{ thread?: ChatThread }>).detail?.thread
      if (!thread?.id) return
      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === thread.id)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = { ...next[idx], ...thread }
          return next
        }
        return [...prev, thread]
      })
      if (thread.is_locked && !isThreadUnlocked(thread.id)) {
        closeThread(thread.id)
        setMessages((prev) => {
          if (!Object.prototype.hasOwnProperty.call(prev, thread.id)) return prev
          const { [thread.id]: _removed, ...rest } = prev
          return rest
        })
        setHasOlderByThread((prev) => {
          if (!Object.prototype.hasOwnProperty.call(prev, thread.id)) return prev
          const { [thread.id]: _removed, ...rest } = prev
          return rest
        })
      }
    }
    const onSessionEnded = () => {
      const lockedIds = new Set(
        threadsRef.current.filter((t) => t.is_locked).map((t) => t.id)
      )
      if (lockedIds.size === 0) return
      setOpenThreads((prev) => prev.filter((id) => !lockedIds.has(id)))
      setMessages((prev) => {
        let changed = false
        const next = { ...prev }
        for (const id of lockedIds) {
          if (Object.prototype.hasOwnProperty.call(next, id)) {
            delete next[id]
            changed = true
          }
        }
        return changed ? next : prev
      })
      setHasOlderByThread((prev) => {
        let changed = false
        const next = { ...prev }
        for (const id of lockedIds) {
          if (Object.prototype.hasOwnProperty.call(next, id)) {
            delete next[id]
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
    window.addEventListener(CHAT_LOCK_CHANGED_EVENT, onLockChanged as EventListener)
    window.addEventListener(CHAT_LOCK_SESSION_ENDED_EVENT, onSessionEnded)
    return () => {
      window.removeEventListener(CHAT_LOCK_CHANGED_EVENT, onLockChanged as EventListener)
      window.removeEventListener(CHAT_LOCK_SESSION_ENDED_EVENT, onSessionEnded)
    }
  }, [closeThread, isThreadUnlocked])

  useEffect(() => {
    if (!currentUser) return
    const lockedOpen = openThreads.filter((id) =>
      Boolean(threadsRef.current.find((t) => t.id === id && t.is_locked && isThreadUnlocked(id)))
    )
    if (lockedOpen.length === 0) return
    let cancelled = false
    void Promise.all(
      lockedOpen.map(async (threadId) => {
        const detail = await supabaseMessagingService.fetchThreadDetail(currentUser.id, threadId)
        if (!detail || cancelled) return
        setThreads((prev) => {
          const idx = prev.findIndex((t) => t.id === threadId)
          if (idx >= 0) {
            const next = [...prev]
            next[idx] = { ...next[idx], ...detail }
            return next
          }
          return [...prev, detail]
        })
      })
    )
    return () => {
      cancelled = true
    }
  }, [unlockedThreadKey, isThreadUnlocked, currentUser, openThreads])

  const getThreadById = useCallback((threadId: string) => {
    return threads.find(t => t.id === threadId)
  }, [threads])

  const getMessagesForThread = useCallback((threadId: string) => {
    return messages[threadId] || []
  }, [messages])

  const isMessagesLoadingForThread = useCallback((threadId: string) => {
    // Absence of a key means the initial fetch has not finished yet.
    // An explicit empty array means loaded with no messages.
    return !Object.prototype.hasOwnProperty.call(messages, threadId)
  }, [messages])

  const getThreadHasOlderMessages = useCallback((threadId: string) => {
    if (!Object.prototype.hasOwnProperty.call(hasOlderByThread, threadId)) return undefined
    return hasOlderByThread[threadId]
  }, [hasOlderByThread])

  const sendMessage = useCallback(async (threadId: string, text: string, payload?: any) => {
    if (!currentUser) {
      console.error('Cannot send message: no current user')
      return false
    }

    const skipContextOptimistic = payload?.skipContextOptimistic === true
    const eligibleForOptimistic =
      !shouldSkipOptimisticMessageSend(payload) && !skipContextOptimistic

    const clientSendIdFromPayload = readClientSendId(payload?.metadata)
    const clientSendId =
      eligibleForOptimistic
        ? newClientSendId()
        : clientSendIdFromPayload

    const removeOptimisticBySendId = (sendId: string | undefined) => {
      if (!sendId) return
      setMessages((prev) => {
        const current = prev[threadId] || []
        const next = current.filter(
          (m) =>
            !(
              m.id.startsWith('optimistic:') &&
              readClientSendId(m.metadata) === sendId
            )
        )
        if (next.length === current.length) return prev
        return { ...prev, [threadId]: next }
      })
    }

    if (eligibleForOptimistic && clientSendId) {
      const optimisticId = `optimistic:${clientSendId}`
      const optimisticMessage: ChatMessage = {
        id: optimisticId,
        thread_id: threadId,
        sender_id: currentUser.id,
        content: text,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        message_type: payload?.message_type ?? 'text',
        metadata: {
          ...(typeof payload?.metadata === 'object' && payload.metadata ? payload.metadata : {}),
          __clientSendId: clientSendId,
        },
        read_by: [currentUser.id],
        is_deleted: false,
        is_edited: false,
        is_forward: payload?.is_forward === true,
        view_once: payload?.view_once === true,
        view_once_opened: false,
        attachments: payload?.attachments,
        sender: {
          id: currentUser.id,
          name: currentUser.name || 'You',
          avatarUrl: currentUser.avatarUrl,
        },
        reply_to_id: payload?.reply_to_id,
        reactions: [],
      }
      setMessages((prev) => {
        const current = prev[threadId] || []
        if (current.some((m) => m.id === optimisticId)) return prev
        return {
          ...prev,
          [threadId]: sortChatMessagesByCreatedAt([...current, optimisticMessage]),
        }
      })
    }

    const metadataForApi = {
      ...(typeof payload?.metadata === 'object' && payload.metadata ? payload.metadata : {}),
      ...(clientSendId ? { __clientSendId: clientSendId } : {}),
    }

    try {
      const listed = threadsRef.current.find((thread) => thread.id === threadId)
      const participantIds = listed?.participants?.map((participant) => participant.id).filter(Boolean)
      const message = await supabaseMessagingService.sendMessage(
        threadId,
        {
          content: text,
          attachments: payload?.attachments,
          reply_to_id: payload?.reply_to_id,
          message_type: payload?.message_type,
          metadata: metadataForApi,
          is_forward: payload?.is_forward === true,
          view_once: payload?.view_once === true,
          participant_ids: participantIds,
        },
        currentUser
      )

      setMessages((prev) => {
        const current = prev[threadId] || []
        const sendId = readClientSendId(message.metadata) ?? clientSendId

        if (sendId) {
          const withoutOptimistic = current.filter(
            (m) =>
              !(
                m.id.startsWith('optimistic:') &&
                readClientSendId(m.metadata) === sendId
              )
          )
          const idx = withoutOptimistic.findIndex((m) => m.id === message.id)
          if (idx >= 0) {
            const next = [...withoutOptimistic]
            next[idx] = mergeChatMessageRealtime(withoutOptimistic[idx], message)
            return { ...prev, [threadId]: sortChatMessagesByCreatedAt(next) }
          }
          return {
            ...prev,
            [threadId]: sortChatMessagesByCreatedAt([...withoutOptimistic, message]),
          }
        }

        if (current.some((m) => m.id === message.id)) {
          const idx = current.findIndex((m) => m.id === message.id)
          const next = [...current]
          next[idx] = mergeChatMessageRealtime(current[idx], message)
          return { ...prev, [threadId]: next }
        }
        return { ...prev, [threadId]: sortChatMessagesByCreatedAt([...current, message]) }
      })
      applyThreadPreviewFromMessage(threadId, message, { isNew: true })
      return true
    } catch (error) {
      console.error('Error sending message:', error)
      removeOptimisticBySendId(clientSendId)
      if (isParentalRestrictedError(error)) {
        toast.error(
          error instanceof Error && error.message
            ? error.message
            : 'This action is restricted by your parent.'
        )
        return false
      }
      if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
        toast.error('You can no longer send messages in this chat')
        return false
      }
      if (!eligibleForOptimistic && !clientSendIdFromPayload) {
        const fallbackMessage: ChatMessage = {
          id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          thread_id: threadId,
          sender_id: currentUser.id,
          content: text,
          created_at: new Date().toISOString(),
          read_by: [currentUser.id],
          is_deleted: false,
          ...payload,
        }
        setMessages((prev) => {
          const current = prev[threadId] || []
          return { ...prev, [threadId]: [...current, fallbackMessage] }
        })
      } else {
        toast.error('Failed to send message')
      }
      return false
    }
  }, [currentUser, applyThreadPreviewFromMessage])

  const markThreadRead = useCallback(async (threadId: string) => {
    if (!currentUser) return

    const threadMessages = messagesRef.current[threadId] || []
    const unreadMessageIds = threadMessages
      .filter((msg: ChatMessage) => {
        if (!msg.id || String(msg.id).startsWith('optimistic:')) return false
        return (
          msg.sender_id !== currentUser.id &&
          (!msg.read_by || !msg.read_by.includes(currentUser.id))
        )
      })
      .map((msg: ChatMessage) => msg.id)

    const priorUnreadFromState = Math.max(
      0,
      Number(threadsRef.current.find((t) => t.id === threadId)?.unread_count) || 0
    )
    if (priorUnreadFromState > 0) {
      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === threadId)
        if (idx < 0) return prev
        const next = [...prev]
        next[idx] = { ...prev[idx], unread_count: 0 }
        return next
      })
    }

    const clearedCount = Math.max(priorUnreadFromState, unreadMessageIds.length)
    if (typeof window !== 'undefined' && clearedCount > 0) {
      window.dispatchEvent(
        new CustomEvent(CHAT_THREAD_MARKED_READ_EVENT, {
          detail: { threadId, clearedCount },
        })
      )
    }

    try {
      if (unreadMessageIds.length > 0) {
        await supabaseMessagingService.markMessagesAsRead(
          threadId,
          unreadMessageIds,
          currentUser.id
        )

        setMessages((prev) => {
          const current = prev[threadId] || []
          return {
            ...prev,
            [threadId]: current.map((msg: ChatMessage) => {
              if (!unreadMessageIds.includes(msg.id)) return msg
              const updatedReadBy = msg.read_by || []
              if (updatedReadBy.includes(currentUser.id)) return msg
              return { ...msg, read_by: [...updatedReadBy, currentUser.id] }
            }),
          }
        })
      } else if (priorUnreadFromState > 0) {
        await supabaseMessagingService.recalculateThreadUnreadForMe(threadId)
      }
      if (typeof window !== 'undefined' && clearedCount > 0) {
        window.dispatchEvent(
          new CustomEvent(CHAT_THREAD_MARKED_READ_EVENT, {
            detail: { threadId, clearedCount: 0 },
          })
        )
      }
    } catch (error) {
      console.error('Error marking thread as read:', error)
    }
  }, [currentUser])

  const minimizedThreadIds: string[] = []

  const setMessagesForThread = useCallback((threadId: string, nextMessages: ChatMessage[]) => {
    setMessages(prev => ({ ...prev, [threadId]: nextMessages }))
  }, [])

  const clearMessagesForUser = useCallback((threadId: string, _userId: string) => {
    setMessages(prev => ({ ...prev, [threadId]: [] }))
    setHasOlderByThread((prev) => ({ ...prev, [threadId]: false }))
  }, [])

  const markMessageDeletedForUser = useCallback((threadId: string, messageId: string, userId: string) => {
    setMessages(prev => {
      const current = prev[threadId] || []
      const next = current.map((m) => {
        if (m.id !== messageId) return m
        const deletedSet = new Set(Array.isArray(m.deleted_for) ? m.deleted_for : [])
        deletedSet.add(userId)
        return { ...m, deleted_for: Array.from(deletedSet) }
      })
      return { ...prev, [threadId]: next }
    })
  }, [])

  const startChatWithMembers = useCallback(async (
    participants: ChatParticipant[],
    options?: ThreadOptions
  ): Promise<string | null> => {
    if (!currentUser) {
      console.error('Cannot start chat: no current user')
      return null
    }

    try {
      const threadId = await supabaseMessagingService.createThread(currentUser, {
        participant_ids: options?.participant_ids || participants.map(p => p.id),
        type: options?.type,
        title: options?.name,
        name: options?.name,
        group_id: options?.group_id,
        metadata: options?.metadata,
      })

      if (!threadId) {
        console.error('Failed to create thread')
        return null
      }

      const createdThread =
        (await supabaseMessagingService.fetchThreadDetail(currentUser.id, threadId)) ?? null

      let threadToAdd: ChatThread | null = null

      if (createdThread) {
        threadToAdd = createdThread
        setThreads(prev => {
          const exists = prev.find(t => t.id === threadId)
          if (exists) return prev
          return [...prev, createdThread]
        })
      } else {
        const tempThread: ChatThread = {
          id: threadId,
          name: options?.name || participants.map(p => p.name).join(', ') || 'Chat',
          type: options?.type || (participants.length > 1 ? 'group' : 'direct'),
          participants: [currentUser, ...participants],
          last_message_preview: null,
          last_message_at: new Date().toISOString(),
          unread_count: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          group_id: options?.group_id ?? null,
        }
        threadToAdd = tempThread
        setThreads(prev => {
          const exists = prev.find(t => t.id === threadId)
          if (exists) return prev
          return [...prev, tempThread]
        })
      }

      const shouldOpen = options?.openInDock !== false
      if (shouldOpen && threadToAdd) {
        openThread(threadId)
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('chatThreadCreated', { 
          detail: { threadId, participants, options } 
        }))
      }

      return threadId
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start chat'
      toast.error(message)
      console.error('Failed to start chat:', error)
      return null
    }
  }, [currentUser, openThread])

  const joinCall = useCallback(async (threadId: string) => {
    if (!currentUser?.id) return
    const lockKey = `join:${threadId}`
    if (callStartInFlightRef.current.has(lockKey)) {
      throw new Error('Join is already in progress.')
    }
    if (callRequestsRef.current[threadId]) {
      throw new Error('You are already in this call.')
    }

    callStartInFlightRef.current.add(lockKey)
    try {
      const res = await apiClient.get<{ session: Record<string, unknown> | null }>(
        `/api/chat/threads/${threadId}/call-sessions`,
        { active: '1' },
      )
      const session = res?.session
      if (!session || session.status !== 'active') {
        throw new Error('No active call to join.')
      }

      const callId = String(session.call_id || '')
      const roomId = String(session.room_id || '')
      const callType = session.call_type === 'video' ? 'video' : 'audio'
      const meta = parseCallSessionMetadata(session.metadata)
      const isGroupCall = meta.isGroupCall === true

      if (!callId || !roomId) {
        throw new Error('Active call session is invalid.')
      }

      const { data: { session: authSession } } = await supabase.auth.getSession()
      if (!authSession?.access_token) {
        throw new Error('You must be signed in to join a call.')
      }
      // Pin to the provider the room was actually created on (persisted in
      // the session's own metadata) rather than letting this request
      // re-resolve independently.
      const sessionProvider =
        meta.provider === 'livekit' || meta.provider === 'videosdk' ? meta.provider : undefined
      const sealed = meta.e2ee === true || session.e2ee === true
      const e2eeKey = sealed ? await openOwnSealedCallKey(callId) : readCallE2eeKey(meta)
      const deviceFields = await callTokenDeviceFields()
      // Identity is derived server-side from the bearer token; do not send userId.
      const tokenRes = await fetch('/api/videosdk/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.access_token}`,
        },
        body: JSON.stringify({
          roomId,
          ...(sessionProvider ? { provider: sessionProvider } : {}),
          ...deviceFields,
        }),
      })
      if (!tokenRes.ok) {
        const payload = (await tokenRes.json().catch(() => ({}))) as { error?: string }
        throw new Error(payload.error || 'Failed to get call token.')
      }
      const tokenData = await tokenRes.json()
      const media = parseCallMediaResponse(tokenData as Record<string, unknown>)
      const token = media.token

      await apiClient.patch(`/api/chat/threads/${threadId}/call-sessions`, {
        call_id: callId,
        event: 'join',
      })

      const callRequest: CallRequest = {
        threadId,
        type: callType,
        callerId: currentUser.id,
        callerName: currentUser.name,
        roomId,
        token,
        callId,
        isGroupCall,
        isRejoin: true,
      }

      setCallRequests((prev) => ({ ...prev, [threadId]: callRequest }))

      if (typeof window !== 'undefined') {
        if (token && callId) {
          try {
            writeCallBootstrap(callId, {
              token,
              provider: media.provider,
              ...(media.wsUrl ? { wsUrl: media.wsUrl } : {}),
              ...(e2eeKey ? { e2eeKey } : {}),
              ...(sealed ? { e2eeSealed: true } : {}),
            })
          } catch { /* ignore */ }
        }
        const popup = openCallWindow({
          roomId,
          callType,
          threadId,
          isGroupCall,
          isIncoming: false,
          callerId: currentUser.id,
          callId,
        })
        if (!popup) {
          // Blocked (e.g. the async round-trips above outran the click's gesture
          // window). Fall back to the same tab rather than leaving the user with
          // no call UI at all.
          window.location.assign(
            buildCallUrl({ roomId, callType, threadId, isGroupCall, isIncoming: false, callerId: currentUser.id, callId })
          )
        }
      }
    } catch (error) {
      console.error('Failed to join call:', error)
      const msg = error instanceof Error ? error.message : 'Could not join the call.'
      toast.error(msg)
      throw error
    } finally {
      callStartInFlightRef.current.delete(lockKey)
    }
  }, [currentUser])

  const startCall = useCallback(async (
    threadId: string,
    type: 'audio' | 'video',
    targetUserId?: string,
    targetUserName?: string,
    targetUserAvatarUrl?: string,
    options?: { forceGroupCall?: boolean }
  ) => {
    const telemetryBase = {
      threadId,
      type,
      targetUserId: (targetUserId || '').trim() || undefined,
      targetUserName: (targetUserName || '').trim() || undefined,
      targetUserAvatarUrl: (targetUserAvatarUrl || '').trim() || undefined,
    }
    const markCallStartMetric = (event: string, extra?: Record<string, unknown>) => {
      console.info('[call-telemetry]', {
        event,
        ts: Date.now(),
        ...telemetryBase,
        ...extra,
      })
    }
    markCallStartMetric('t0_click_call')

    const lockKey = `${threadId}:${(targetUserId || '').trim() || 'auto'}`
    if (callStartInFlightRef.current.has(lockKey)) {
      throw new Error('Call is already starting. Please wait.')
    }

    const activeCallForThread = callRequestsRef.current[threadId]
    if (activeCallForThread) {
      throw new Error('A call is already active for this chat.')
    }

    // If a group call is already in progress, rejoin instead of starting a new one
    try {
      const activeRes = await apiClient.get<{ session: Record<string, unknown> | null }>(
        `/api/chat/threads/${threadId}/call-sessions`,
        { active: '1' },
      )
      if (activeRes?.session?.status === 'active') {
        const meta = parseCallSessionMetadata(activeRes.session.metadata)
        const participants = Array.isArray(activeRes.session.participants)
          ? (activeRes.session.participants as string[])
          : []
        const isActiveGroup =
          meta.isGroupCall === true || participants.length > 2
        if (isActiveGroup) {
          callStartInFlightRef.current.delete(lockKey)
          await joinCall(threadId)
          return
        }
      }
    } catch {
      /* proceed with new call */
    }

    callStartInFlightRef.current.add(lockKey)
    try {
      const callId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `call_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

      const thread = threads.find((t) => t.id === threadId)
      const cachedParticipantIds = (thread?.participants || [])
        .map((p: any) => p?.id)
        .filter((id: string | undefined) => Boolean(id && id !== currentUser?.id)) as string[]
      let isGroupCall =
        options?.forceGroupCall === true ||
        (thread?.participants?.length || 0) > 2 ||
        thread?.type === 'group'

      let resolvedTargetUserId = (targetUserId || '').trim()
      if (isGroupCall && resolvedTargetUserId) {
        // Group calls should broadcast to all members, not only a single target user.
        resolvedTargetUserId = ''
      }
      if (!isGroupCall && resolvedTargetUserId) {
        if (cachedParticipantIds.length > 0 && !cachedParticipantIds.includes(resolvedTargetUserId)) {
          throw new Error('Recipient ID not found in this chat. Call not sent.')
        }
      } else if (!isGroupCall && cachedParticipantIds.length === 1) {
        resolvedTargetUserId = cachedParticipantIds[0]
      } else if (!isGroupCall) {
        if (cachedParticipantIds.length > 1) {
          isGroupCall = true
          resolvedTargetUserId = ''
        } else if (cachedParticipantIds.length === 1) {
          resolvedTargetUserId = cachedParticipantIds[0]
        } else if (!resolvedTargetUserId) {
          throw new Error('Recipient ID not found. Call not sent.')
        }
      }

      // 1:1 calls require an accepted friendship (group calls are exempt).
      if (!isGroupCall && resolvedTargetUserId && resolvedTargetUserId !== currentUser?.id) {
        const statusRes = await apiClient
          .get<{ status: string; request_id: string | null }>(
            `/api/friends/status/${resolvedTargetUserId}`
          )
          .catch(() => {
            throw new Error('Could not verify friendship. Please try again.')
          })
        if (statusRes.status !== 'friends') {
          const status =
            statusRes.status === 'pending_sent' || statusRes.status === 'pending_received'
              ? statusRes.status
              : 'none'
          const err = new FriendsRequiredForCallError({
            targetUserId: resolvedTargetUserId,
            targetUserName: (targetUserName || '').trim() || undefined,
            status,
            requestId: statusRes.request_id,
          })
          dispatchFriendsRequiredForCall({
            targetUserId: err.targetUserId,
            targetUserName: err.targetUserName,
            status: err.status,
            requestId: err.requestId,
          })
          throw err
        }
      }

      const e2eeStatus = await apiClient.get<{ enabled?: boolean }>('/api/call-e2ee/status')
      if (!e2eeStatus || typeof e2eeStatus.enabled !== 'boolean') {
        throw new Error('Could not read call encryption status. Please try again.')
      }
      let sealedCallPayload:
        | {
            sender_device_id: string
            sealed_keys: Array<{
              recipient_user_id: string
              recipient_device_id: string
              sealed_key: string
            }>
          }
        | undefined
      let draftedE2eeKey: string | undefined
      let e2eeSealed = false
      if (e2eeStatus.enabled) {
        const prepared = await prepareSealedCall(threadId, callId)
        if (!prepared.senderDeviceId || !prepared.sealedKeys.length) {
          throw new Error('Encrypted call keys are missing. Update the app and try again.')
        }
        draftedE2eeKey = prepared.mediaKeyB64
        sealedCallPayload = {
          sender_device_id: prepared.senderDeviceId,
          sealed_keys: prepared.sealedKeys,
        }
        e2eeSealed = true
      }

      const { data: { session } } = await supabase.auth.getSession()
      const roomPayload = {
        ...(resolvedTargetUserId && !isGroupCall
          ? { check_user_ids: [resolvedTargetUserId] }
          : {}),
        include_participant_token: true,
        // LiveKit stamps these onto the participant at token-mint time; without
        // them every tile falls back to showing the raw user-id identity and no
        // photo instead of a name/avatar.
        ...(currentUser?.name ? { display_name: currentUser.name } : {}),
        ...(currentUser?.avatarUrl ? { avatar_url: currentUser.avatarUrl } : {}),
      }
      const roomResponse = await fetch('/api/videosdk/room', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify(roomPayload),
      })

      if (!roomResponse.ok) {
        const errBody = (await roomResponse.json().catch(() => ({}))) as {
          error?: string
          message?: string
        }
        const msg =
          typeof errBody.error === 'string'
            ? errBody.error
            : typeof errBody.message === 'string'
              ? errBody.message
              : 'Failed to create call room. Please try again.'
        throw new Error(msg)
      }

      const roomData = await roomResponse.json()
      const createdRoomId = roomData.roomId
      const media = parseCallMediaResponse(roomData as Record<string, unknown>)
      let token = media.token
      markCallStartMetric('room_created', { roomId: createdRoomId, provider: media.provider })
      
      if (!createdRoomId) {
        throw new Error('Failed to create call room. Please try again.')
      }

      if (e2eeSealed && media.provider !== 'livekit') {
        throw new Error('Encrypted calls require LiveKit.')
      }
      if (!e2eeSealed && media.provider === 'livekit') {
        draftedE2eeKey = generateCallE2eeKey()
      }

      // Persist call_sessions before opening the popup so end/missed/declined PATCH never hits 404.
      const persisted = await apiClient.post<{ session: Record<string, unknown> | null }>(
        `/api/chat/threads/${threadId}/call-sessions`,
        {
          call_id: callId,
          call_type: type,
          room_id: createdRoomId,
          target_user_id: resolvedTargetUserId || undefined,
          is_group_call: isGroupCall,
          caller_name: currentUser?.name || 'Unknown',
          caller_avatar_url: currentUser?.avatarUrl || '',
          provider: media.provider,
          ...(e2eeSealed && sealedCallPayload
            ? { e2ee: true, ...sealedCallPayload }
            : draftedE2eeKey
              ? { e2ee_key: draftedE2eeKey }
              : {}),
        },
      )

      const sessionRow = persisted?.session
      const roomId =
        typeof sessionRow?.room_id === 'string' && sessionRow.room_id.trim()
          ? sessionRow.room_id.trim()
          : createdRoomId
      const canonicalCallId =
        typeof sessionRow?.call_id === 'string' && sessionRow.call_id.trim()
          ? sessionRow.call_id.trim()
          : callId

      if (e2eeSealed && canonicalCallId !== callId) {
        const returnedMeta = parseCallSessionMetadata(sessionRow?.metadata)
        if (sessionRow?.e2ee === true || returnedMeta.e2ee === true) {
          draftedE2eeKey = await openOwnSealedCallKey(canonicalCallId)
        } else {
          // Never silently downgrade a sealed call to a server-visible shared key.
          throw new Error(
            'Unable to establish encrypted call.\nPlease leave and rejoin the call.',
          )
        }
      }

      if (e2eeSealed || roomId !== createdRoomId) {
        const deviceFields = await callTokenDeviceFields()
        const tokenRes = await fetch('/api/videosdk/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({
            roomId,
            provider: media.provider,
            ...deviceFields,
          }),
        })
        const tokenPayload = (await tokenRes.json().catch(() => ({}))) as { error?: string; token?: string }
        if (!tokenRes.ok) {
          if (e2eeSealed) {
            throw new Error(tokenPayload.error || 'Unable to establish encrypted call.\nPlease leave and rejoin the call.')
          }
        } else {
          const reminted = parseCallMediaResponse(tokenPayload as Record<string, unknown>)
          if (reminted.token) token = reminted.token
          else if (e2eeSealed) {
            throw new Error('Unable to establish encrypted call.\nPlease leave and rejoin the call.')
          }
        }
      }

      const callRequest: CallRequest = {
        threadId,
        type,
        callerId: currentUser?.id || '',
        callerName: currentUser?.name || 'Unknown',
        roomId,
        token,
        targetUserId: resolvedTargetUserId,
        callId: canonicalCallId,
        isGroupCall,
      }

      setCallRequests(prev => ({
        ...prev,
        [threadId]: callRequest
      }))

      if (typeof window !== 'undefined') {
        if (token && canonicalCallId) {
          const e2eeKey = e2eeSealed
            ? draftedE2eeKey
            : readCallE2eeKey(parseCallSessionMetadata(sessionRow?.metadata)) || draftedE2eeKey
          try {
            writeCallBootstrap(canonicalCallId, {
              token,
              provider: media.provider,
              ...(media.wsUrl ? { wsUrl: media.wsUrl } : {}),
              ...(e2eeKey ? { e2eeKey } : {}),
              ...(e2eeSealed ? { e2eeSealed: true } : {}),
            })
          } catch {
            /* ignore quota or private mode */
          }
        }

        const popup = openCallWindow({
          roomId,
          callType: type,
          threadId,
          isGroupCall,
          isIncoming: false,
          callerId: currentUser?.id,
          callId: canonicalCallId,
        })
        if (!popup) {
          window.location.assign(
            buildCallUrl({
              roomId,
              callType: type,
              threadId,
              isGroupCall,
              isIncoming: false,
              callerId: currentUser?.id,
              callId: canonicalCallId,
            })
          )
        }

        window.dispatchEvent(new CustomEvent('startCall', {
          detail: {
            threadId,
            type,
            meetingId: roomId,
            participantId: currentUser?.id,
            participantName: currentUser?.name,
            callId: canonicalCallId,
            telemetry: {
              t0ClickCallTs: Date.now(),
              roomCreatedTs: Date.now(),
            },
          }
        }))
      }
    } catch (error) {
      if (isFriendsRequiredForCallError(error)) {
        throw error
      }
      console.error('Failed to start call:', error)
      if (typeof window !== 'undefined') {
        const msg =
          error instanceof Error ? error.message : 'Could not start the call.'
        toast.error(msg)
      }
      throw error
    } finally {
      callStartInFlightRef.current.delete(lockKey)
    }
  }, [currentUser, threads, joinCall])

  const clearCallRequest = useCallback((threadId: string) => {
    setCallRequests(prev => {
      const existing = prev[threadId]
      if (existing?.callId) {
        const callId = existing.callId
        // Drop all dispatch keys for this call so a later re-invite can ring again.
        for (const key of [...dispatchedIncomingCallIdsRef.current]) {
          if (key === callId || key.startsWith(`${callId}:`)) {
            dispatchedIncomingCallIdsRef.current.delete(key)
          }
        }
      }
      const updated = { ...prev }
      delete updated[threadId]
      return updated
    })
  }, [])

  // Track active calls across threads for chat list indicators.
  // Only while on /chat - feed/settings/call window must not fan out ≤30 call-session GETs.
  useEffect(() => {
    if (!currentUser?.id || !isChatRoute || pathname?.startsWith('/call')) {
      setActiveCallsByThread({})
      return
    }

    const threadIds = threads.map((t) => t.id).filter(Boolean)
    if (threadIds.length === 0) return

    let cancelled = false
    const refresh = async () => {
      const next: Record<string, ActiveCallInfo> = {}
      await Promise.allSettled(
        threadIds.slice(0, 30).map(async (tid) => {
          try {
            const res = await apiClient.get<{ session: Record<string, unknown> | null }>(
              `/api/chat/threads/${tid}/call-sessions`,
              { active: '1' },
            )
            const row = res?.session
            if (!row || row.status !== 'active') return
            const participants = Array.isArray(row.participants) ? row.participants as string[] : []
            const meta = parseCallSessionMetadata(row.metadata)
            next[tid] = {
              threadId: tid,
              callId: String(row.call_id || ''),
              roomId: String(row.room_id || ''),
              callType: row.call_type === 'video' ? 'video' : 'audio',
              participantCount: participants.length,
              isGroupCall: meta.isGroupCall === true || participants.length > 2,
            }
          } catch { /* ignore */ }
        }),
      )
      if (!cancelled) setActiveCallsByThread(next)
    }

    void refresh()
    // Realtime below is primary; keep a slow fallback poll only.
    const interval = setInterval(() => void refresh(), 60_000)

    const channel = supabase
      .channel(`active_calls:${currentUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'call_sessions' },
        () => { void refresh() },
      )
      .subscribe()

    return () => {
      cancelled = true
      clearInterval(interval)
      try { supabase.removeChannel(channel) } catch { /* ignore */ }
    }
  }, [currentUser?.id, isChatRoute, pathname, threads])

  const setThreadArchived = useCallback(async (threadId: string, archived: boolean) => {
    if (!currentUser) return
    const updated = await supabaseMessagingService.setThreadArchived(threadId, currentUser.id, archived)
    if (!updated) return
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === threadId)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = updated
        return next
      }
      return [...prev, updated]
    })
  }, [currentUser])

  const setThreadBlocked = useCallback(async (threadId: string, is_block: boolean) => {
    if (!currentUser) return
    const updated = await supabaseMessagingService.setThreadBlocked(threadId, currentUser.id, is_block)
    if (!updated) return
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === threadId)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = updated
        return next
      }
      return [...prev, updated]
    })
  }, [currentUser])

  const setThreadPinned = useCallback(async (threadId: string, pinned: boolean) => {
    if (!currentUser) return
    const updated = await supabaseMessagingService.setThreadPinned(threadId, currentUser.id, pinned)
    if (!updated) return
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === threadId)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = updated
        return next
      }
      return [...prev, updated]
    })
  }, [currentUser])

  const setThreadMuted = useCallback(
    async (threadId: string, muted: boolean, duration?: '8h' | '1w' | 'always') => {
      if (!currentUser) return
      const updated = await supabaseMessagingService.setThreadMuted(
        threadId,
        currentUser.id,
        muted,
        duration
      )
      if (!updated) return
      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === threadId)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = updated
          return next
        }
        return [...prev, updated]
      })
    },
    [currentUser]
  )

  const setThreadFavourite = useCallback(async (threadId: string, is_favourite: boolean) => {
    if (!currentUser) return
    const updated = await supabaseMessagingService.setThreadFavourite(
      threadId,
      currentUser.id,
      is_favourite
    )
    if (!updated) return
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === threadId)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = updated
        return next
      }
      return [...prev, updated]
    })
  }, [currentUser])

  const setThreadDisappearingDuration = useCallback(async (threadId: string, durationSec: number) => {
    if (!currentUser) return
    const result = await supabaseMessagingService.setThreadDisappearingDuration(
      threadId,
      currentUser.id,
      durationSec
    )
    if (!result) return
    const { thread: updated, systemMessage } = result
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === threadId)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = updated
        return next
      }
      return [...prev, updated]
    })
    if (systemMessage) {
      setMessages((prev) => {
        const current = prev[threadId] || []
        if (current.some((m) => m.id === systemMessage.id)) return prev
        return {
          ...prev,
          [threadId]: sortChatMessagesByCreatedAt([...current, systemMessage]),
        }
      })
    }
  }, [currentUser])

  const tryDispatchIncomingFromCallSession = useCallback(
    (row: Record<string, any>) => {
      if (!currentUser) return
      if (row.created_by === currentUser.id) return

      const meta = parseCallSessionMetadata(row.metadata)
      const status = String(row.status)
      const isGroup = meta.isGroupCall === true

      // A call is one shared row with one status. In a 1:1 call `active` means
      // the only callee already answered, so a late row is not an invitation.
      // In a GROUP call `active` just means the FIRST invitee answered while
      // everyone else is still being rung -- rejecting `active` there is why a
      // group call fails to ring on any device whose realtime frame lands
      // after that first accept (asleep phone, backgrounded tab, reconnecting
      // socket, or just a later page load).
      const joinable = isGroup
        ? status === 'ringing' || status === 'initiated' || status === 'active'
        : status === 'ringing' || status === 'initiated'
      if (!joinable) return

      const invited: string[] = Array.isArray(meta.invitedUserIds)
        ? meta.invitedUserIds.filter((id: unknown): id is string => typeof id === 'string')
        : []
      const isInvitee =
        meta.targetUserId === currentUser.id ||
        meta.lastInvitedUserId === currentUser.id ||
        invited.includes(currentUser.id)

      // Targeted invite for someone else (unless this user is also listed).
      if (meta.targetUserId && meta.targetUserId !== currentUser.id && !isInvitee) return

      // Already in the call on this device, or already declined -- not an
      // invitation. These guards are what make widening the status check
      // above safe: without them a late-active dispatch would re-ring people
      // who are already on the call or who deliberately hung up.
      const participants: string[] = Array.isArray(row.participants) ? row.participants : []
      if (participants.includes(currentUser.id)) return
      const declined: string[] = Array.isArray(meta.declinedUserIds) ? meta.declinedUserIds : []
      if (declined.includes(currentUser.id)) return

      const roomId = (row.room_id as string) || (meta.roomId as string)
      const callType = (row.call_type as string) || (meta.callType as string)
      const callId = (row.call_id as string) || (meta.callId as string)
      if (!roomId || !callType || !callId) return

      // Re-invites reuse the same call_id; include lastInvitedAt so a second
      // invite after leave/decline can show the Accept UI again.
      const inviteStamp =
        typeof meta.lastInvitedAt === 'string' && meta.lastInvitedAt.trim()
          ? meta.lastInvitedAt.trim()
          : typeof meta.timestamp === 'string' && meta.timestamp.trim()
            ? meta.timestamp.trim()
            : ''
      const dispatchKey = inviteStamp ? `${callId}:${inviteStamp}` : callId

      const existing = callRequestsRef.current[row.thread_id]
      if (existing?.callId === callId && existing.roomId === roomId && !inviteStamp) return
      // Same invite attempt already showing - skip. A newer lastInvitedAt is a new ring.
      if (
        existing?.callId === callId &&
        existing.roomId === roomId &&
        inviteStamp &&
        dispatchedIncomingCallIdsRef.current.has(dispatchKey)
      ) {
        return
      }
      if (dispatchedIncomingCallIdsRef.current.has(dispatchKey)) return
      dispatchedIncomingCallIdsRef.current.add(dispatchKey)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('incomingCall', {
            detail: {
              threadId: row.thread_id,
              type: callType,
              callerId: row.created_by,
              callerName: (meta.callerName as string) || 'Unknown',
              callerAvatarUrl: meta.callerAvatarUrl as string | undefined,
              roomId,
              targetUserId: (meta.targetUserId as string | undefined) || currentUser.id,
              callId,
              isGroupCall: meta.isGroupCall === true,
              invitedAt: inviteStamp || undefined,
            },
          })
        )
      }
    },
    [currentUser]
  )

  // Keep latest dispatcher in a ref so visibility/online catch-up effect
  // does not remount when currentUser object identity changes.
  const tryDispatchIncomingRef = useRef(tryDispatchIncomingFromCallSession)
  useEffect(() => {
    tryDispatchIncomingRef.current = tryDispatchIncomingFromCallSession
  }, [tryDispatchIncomingFromCallSession])

  // Listen for incoming call requests (from WebSocket/Realtime)
  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleIncomingCall = (event: CustomEvent) => {
      const {
        threadId,
        type,
        callerId,
        callerName,
        callerAvatarUrl,
        roomId,
        targetUserId,
        callId,
        isGroupCall,
        invitedAt,
      } = event.detail
      if (targetUserId && currentUser?.id && targetUserId !== currentUser.id) return

      setCallRequests(prev => {
        const cur = prev[threadId]
        if (
          cur &&
          cur.callId === callId &&
          cur.roomId === roomId &&
          cur.callerId === callerId &&
          (cur.invitedAt || '') === (invitedAt || '')
        ) {
          return prev
        }
        return {
          ...prev,
          [threadId]: {
            threadId,
            type,
            callerId,
            callerName,
            callerAvatarUrl,
            roomId,
            targetUserId,
            callId,
            isGroupCall,
            ...(invitedAt ? { invitedAt } : {}),
          },
        }
      })
    }

    window.addEventListener('incomingCall', handleIncomingCall as EventListener)
    
    return () => {
      window.removeEventListener('incomingCall', handleIncomingCall as EventListener)
    }
  }, [currentUser?.id])

  useEffect(() => {
    const loadMessagesForThreads = async () => {
      if (!currentUser || openThreads.length === 0) return

      for (const threadId of openThreads) {
        const listed = threadsRef.current.find((t) => t.id === threadId)
        // Allow load before thread detail arrives; only skip known locked threads.
        if (listed?.is_locked && !isThreadUnlocked(threadId)) {
          continue
        }
        // Skip threads that already have an initial page loaded (avoid duplicate page=0).
        if (Object.prototype.hasOwnProperty.call(messagesRef.current, threadId)) {
          continue
        }
        if (messagesLoadInFlightRef.current.has(threadId)) {
          continue
        }
        messagesLoadInFlightRef.current.add(threadId)
        try {
          const { messages: threadMessages, hasMore } = await supabaseMessagingService.getThreadMessages(
            threadId,
            { limit: 20, page: 0 },
          )
          setHasOlderByThread((prev) => ({ ...prev, [threadId]: hasMore }))
          setMessages(prev => {
            const current = prev[threadId] || []
            if (current.length === 0) {
              return {
                ...prev,
                [threadId]: threadMessages,
              }
            }

            // Merge paged API load with realtime updates to avoid clobbering latest messages.
            const mergedMap = new Map<string, ChatMessage>()
            current.forEach((msg) => mergedMap.set(msg.id, msg))
            threadMessages.forEach((msg) => mergedMap.set(msg.id, msg))
            const merged = Array.from(mergedMap.values()).sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            )

            return {
              ...prev,
              [threadId]: merged,
            }
          })
        } catch (error) {
          if (isChatLockedError(error)) {
            continue
          }
          console.error(`Error loading messages for thread ${threadId}:`, error)
          // Mark as loaded so the UI does not spin forever on failure.
          setHasOlderByThread((prev) => ({ ...prev, [threadId]: false }))
          setMessages((prev) => {
            if (Object.prototype.hasOwnProperty.call(prev, threadId)) return prev
            return { ...prev, [threadId]: [] }
          })
        } finally {
          messagesLoadInFlightRef.current.delete(threadId)
        }
      }
    }

    loadMessagesForThreads()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, openThreads.join(','), unlockedThreadKey, threads.map((t) => `${t.id}:${t.is_locked ? 1 : 0}`).join('|')])

  useEffect(() => {
    if (!currentUser) return

    const unsubscribeCallbacks: (() => void)[] = []

    openThreads.forEach(threadId => {
      const listed = threadsRef.current.find((t) => t.id === threadId)
      // Subscribe as soon as the thread is open - waiting for detail fetch dropped realtime.
      if (listed?.is_locked && !isThreadUnlocked(threadId)) {
        return
      }
      const unsubscribe = supabaseMessagingService.subscribeToThread(threadId, (message) => {
        const cached = messagesRef.current[threadId] || []
        const incomingSendId = readClientSendId(message.metadata)
        const matchesOptimistic =
          Boolean(incomingSendId) &&
          cached.some(
            (m) =>
              m.id.startsWith('optimistic:') &&
              readClientSendId(m.metadata) === incomingSendId
          )
        const alreadyPresent = cached.some((m) => m.id === message.id)
        const isNewMessage = !alreadyPresent && !matchesOptimistic

        setMessages(prev => {
          const current = prev[threadId] || []
          if (incomingSendId) {
            const optIdx = current.findIndex(
              (m) =>
                m.id.startsWith('optimistic:') &&
                readClientSendId(m.metadata) === incomingSendId
            )
            if (optIdx >= 0) {
              const next = [...current]
              next[optIdx] = mergeChatMessageRealtime(current[optIdx], message)
              return { ...prev, [threadId]: sortChatMessagesByCreatedAt(next) }
            }
          }
          const idx = current.findIndex(m => m.id === message.id)
          if (idx >= 0) {
            const next = [...current]
            next[idx] = mergeChatMessageRealtime(current[idx], message)
            return { ...prev, [threadId]: next }
          }
          if (currentUser.id && message.deleted_for?.includes(currentUser.id)) {
            return prev
          }
          return { ...prev, [threadId]: sortChatMessagesByCreatedAt([...current, message]) }
        })

        applyThreadPreviewFromMessage(threadId, message, { isNew: isNewMessage })

        // Incoming calls use call_sessions + tryDispatchIncomingFromCallSession only (no chat_messages).
        // Clear call request when call finishes (missed or ended) so UI updates for both parties.
        const mt = toCallSessionStatusMessageType(message.message_type || '')
        if (mt === 'missed' || mt === 'ended' || mt === 'failed') {
          clearCallRequest(threadId)
        }
        if (mt === 'active') {
          const metadata = (message.metadata || {}) as any
          if (metadata?.acceptedBy && metadata.acceptedBy === currentUser.id) {
            clearCallRequest(threadId)
          }
        }
        if (mt === 'declined') {
          const metadata = (message.metadata || {}) as any
          if (metadata?.rejectedBy && metadata.rejectedBy === currentUser.id) {
            clearCallRequest(threadId)
          }
        }

        if (message.message_type === 'disappearing_messages') {
          const meta = (message.metadata || {}) as { disappearing_duration_sec?: number | null }
          const nextDuration =
            typeof meta.disappearing_duration_sec === 'number' &&
            Number.isFinite(meta.disappearing_duration_sec) &&
            meta.disappearing_duration_sec > 0
              ? meta.disappearing_duration_sec
              : null
          setThreads((prev) => {
            const idx = prev.findIndex((t) => t.id === threadId)
            if (idx < 0) return prev
            if ((prev[idx].disappearing_duration_sec ?? null) === nextDuration) return prev
            const next = [...prev]
            next[idx] = { ...prev[idx], disappearing_duration_sec: nextDuration }
            return next
          })
        }
      }, currentUser)
      unsubscribeCallbacks.push(unsubscribe)
    })

    return () => {
      unsubscribeCallbacks.forEach(unsubscribe => unsubscribe())
    }
    // Use threadsRef for lock checks - do not resubscribe when thread list metadata changes.
  }, [currentUser, openThreads, clearCallRequest, isThreadUnlocked, unlockedThreadKey, applyThreadPreviewFromMessage])

  useEffect(() => {
    if (!currentUser?.id) return
    let cancelled = false
    let stop = () => {}
    void (async () => {
      const { messageE2eeActive } = await import('@/lib/message-e2ee/client-status')
      if (cancelled || !(await messageE2eeActive())) return
      const { decryptStoredMessage, onMessageKeys } = await import('@/lib/message-e2ee/engine')
      if (cancelled) return
      stop = onMessageKeys(() => {
        const locked = Object.values(messagesRef.current)
          .flat()
          .filter((message) => message.e2ee_locked && message.ciphertext)
        if (locked.length === 0) return
        void (async () => {
          const updates = new Map<string, ChatMessage>()
          for (const message of locked) {
            const next = await decryptStoredMessage(message)
            if (!next.e2ee_locked) updates.set(message.id, next)
          }
          if (updates.size === 0) return
          setMessages((prev) => {
            const copy = { ...prev }
            for (const [threadId, list] of Object.entries(copy)) {
              copy[threadId] = list.map((message) => updates.get(message.id) ?? message)
            }
            return copy
          })
        })()
      })
    })()
    return () => {
      cancelled = true
      stop()
    }
  }, [currentUser?.id])

  useEffect(() => {
    if (!userId) return

    const channel = supabase
      .channel('message_reads_updates')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_reads'
        },
        async (payload) => {
          const readReceipt = payload.new as { message_id: string; user_id: string }
          if (!readReceipt?.message_id) return

          // Early exit: ignore receipts for messages not currently cached.
          let knownThreadId: string | null = null
          for (const [threadId, threadMessages] of Object.entries(messagesRef.current)) {
            if (threadMessages.some((m) => m.id === readReceipt.message_id)) {
              knownThreadId = threadId
              break
            }
          }
          if (!knownThreadId) return

          setMessages((prev) => {
            const threadMessages = prev[knownThreadId!]
            if (!threadMessages) return prev
            const messageIndex = threadMessages.findIndex((m) => m.id === readReceipt.message_id)
            if (messageIndex === -1) return prev
            const message = threadMessages[messageIndex]
            const updatedReadBy = message.read_by || []
            if (updatedReadBy.includes(readReceipt.user_id)) return prev
            const updatedMessage = {
              ...message,
              read_by: [...updatedReadBy, readReceipt.user_id],
            }
            return {
              ...prev,
              [knownThreadId!]: [
                ...threadMessages.slice(0, messageIndex),
                updatedMessage,
                ...threadMessages.slice(messageIndex + 1),
              ],
            }
          })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId])

  // Live thread list metadata (last message / title) for open + known threads.
  // Never trust stub unread_count (chat_threads aggregate ≠ per-user unread).
  useEffect(() => {
    if (!currentUser) return
    return supabaseMessagingService.subscribeToUserThreads(currentUser, (thread) => {
      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === thread.id)
        if (idx < 0) return prev
        const existing = prev[idx]
        const next: ChatThread = {
          ...existing,
          name: thread.name || existing.name,
          last_message_preview:
            thread.last_message_preview !== undefined
              ? thread.last_message_preview
              : existing.last_message_preview,
          last_message_at: thread.last_message_at || existing.last_message_at,
          updated_at: thread.updated_at || existing.updated_at,
          disappearing_duration_sec:
            thread.disappearing_duration_sec !== undefined
              ? thread.disappearing_duration_sec
              : existing.disappearing_duration_sec,
          banner_url:
            thread.banner_url !== undefined ? thread.banner_url : existing.banner_url,
        }
        const without = [...prev.slice(0, idx), ...prev.slice(idx + 1)]
        return [next, ...without]
      })

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('chatThreadPreviewUpdated', {
            detail: {
              threadId: thread.id,
              last_message_preview: thread.last_message_preview,
              last_message_at: thread.last_message_at,
              unreadDelta: 0,
              name: thread.name,
            },
          })
        )
      }
    })
  }, [currentUser])

  // Catch-up for missed chat_messages while backgrounded / reconnecting.
  useEffect(() => {
    if (!currentUser?.id) return

    const catchUpOpenThreads = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      const openIds = [...openThreads]
      for (const threadId of openIds) {
        const listed = threadsRef.current.find((t) => t.id === threadId)
        if (listed?.is_locked && !isThreadUnlocked(threadId)) continue
        if (messageCatchUpInFlightRef.current.has(threadId)) continue
        if (!Object.prototype.hasOwnProperty.call(messagesRef.current, threadId)) continue

        messageCatchUpInFlightRef.current.add(threadId)
        try {
          const { messages: latest } = await supabaseMessagingService.getThreadMessages(threadId, {
            limit: 30,
            page: 0,
          })
          if (latest.length === 0) continue
          const known = messagesRef.current[threadId] || []
          const knownIds = new Set(known.map((m) => m.id))
          const knownSendIds = new Set(
            known
              .map((m) => readClientSendId(m.metadata))
              .filter((id): id is string => Boolean(id))
          )
          const hadGap = latest.some((m) => {
            if (knownIds.has(m.id)) return false
            const sendId = readClientSendId(m.metadata)
            if (sendId && knownSendIds.has(sendId)) return false
            return true
          })
          setMessages((prev) => {
            const current = prev[threadId] || []
            const merged = mergeMessagesWithRealtimeDedupe(current, latest)
            const prevLast = current[current.length - 1]
            const nextLast = merged[merged.length - 1]
            if (
              current.length === merged.length &&
              prevLast?.id === nextLast?.id &&
              prevLast?.updated_at === nextLast?.updated_at &&
              (prevLast?.attachments?.length || 0) === (nextLast?.attachments?.length || 0)
            ) {
              return prev
            }
            return { ...prev, [threadId]: merged }
          })
          if (hadGap) {
            const newest = latest.reduce((best, msg) =>
              new Date(msg.created_at).getTime() > new Date(best.created_at).getTime() ? msg : best
            )
            applyThreadPreviewFromMessage(threadId, newest, { isNew: false })
          }
        } catch (error) {
          if (!isChatLockedError(error)) {
            console.warn(`Message catch-up failed for thread ${threadId}:`, error)
          }
        } finally {
          messageCatchUpInFlightRef.current.delete(threadId)
        }
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') void catchUpOpenThreads()
    }
    const onOnline = () => void catchUpOpenThreads()

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)

    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [currentUser?.id, openThreads, isThreadUnlocked, applyThreadPreviewFromMessage])

  useEffect(() => {
    if (!userId) return

    const channelName = `global-call-sessions:${userId}`
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'call_sessions' },
        (payload) => {
          const row = payload.new as Record<string, any>
          // RLS on call_sessions already limits events to threads this user participates in.
          tryDispatchIncomingRef.current(row)
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'call_sessions' },
        (payload) => {
          const row = payload.new as Record<string, any>
          const prev = (payload.old || {}) as Record<string, any>
          const meta = parseCallSessionMetadata(row.metadata)
          const st = String(row.status || '')
          const lsRaw = meta.last_signal as string | undefined
          const lsNorm = lsRaw ? toCallSessionStatusMessageType(String(lsRaw)) : ''
          if (meta.acceptedBy === userId && (st === 'active' || lsNorm === 'active')) {
            clearCallRequest(row.thread_id)
          }
          if (meta.rejectedBy === userId && (st === 'declined' || lsNorm === 'declined')) {
            clearCallRequest(row.thread_id)
          }
          if (
            st === 'ended' ||
            st === 'missed' ||
            st === 'failed' ||
            lsNorm === 'ended' ||
            lsNorm === 'missed' ||
            lsNorm === 'failed'
          ) {
            clearCallRequest(row.thread_id)
          }

          // Re-invite updates an existing row back to ringing (same call_id).
          // INSERT-only dispatch never sees this - surface Accept UI again.
          if (
            !['ended', 'missed', 'failed', 'declined'].includes(st) &&
            (st === 'ringing' || st === 'initiated') &&
            (lsNorm === 'ringing' ||
              meta.reinvited === true ||
              meta.last_signal === 'ringing' ||
              String(prev.status || '') !== st)
          ) {
            tryDispatchIncomingRef.current(row)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, clearCallRequest])

  // Pause poll while user is in an active call (popup notifies opener via CALL_STATUS).
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type === 'CALL_STATUS' && event.data?.status === 'active') {
        pauseIncomingCallsPollRef.current = true
      }
      if (event.data?.type === 'CALL_STATUS' && event.data?.status === 'ended') {
        pauseIncomingCallsPollRef.current = false
        const tid = typeof event.data?.threadId === 'string' ? event.data.threadId : ''
        if (tid) clearCallRequest(tid)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [clearCallRequest])

  // Reconciliation catch-up for missed realtime INSERTs.
  //
  // `postgres_changes` has no replay: a device asleep, backgrounded, or
  // mid-reconnect when a call session row is INSERTed never receives that
  // event, and nothing else previously re-checked current state. This is the
  // actual mechanism behind group calls not ringing on every device -- it is
  // not only the status gate inside tryDispatchIncomingFromCallSession, it is
  // that without a catch-up query there was no path back to a missed
  // invitation at all. Kept event-driven (mount + visibility/online restore),
  // not a continuous poll, and the endpoint bounds itself to a 90s window so
  // it can only ever surface calls still plausibly ringing.
  useEffect(() => {
    if (!userId) return
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/call/')) return
    let cancelled = false

    const tick = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (pauseIncomingCallsPollRef.current) return
      try {
        const res = await apiClient.get<{ sessions: Record<string, any>[] }>('/api/chat/calls/incoming')
        if (cancelled) return
        const sessions = res?.sessions ?? []
        for (const row of sessions) {
          tryDispatchIncomingRef.current(row)
        }
      } catch {
        /* ignore */
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    const onOnline = () => void tick()

    const initial = window.setTimeout(() => {
      void tick()
    }, 800)

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    // Do not listen to `focus`: tab/devtools focus churn remounted this catch-up
    // and looked like continuous polling. visibilitychange + online cover resume.

    return () => {
      cancelled = true
      window.clearTimeout(initial)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [userId])

  const value: ProductionChatContextType = {
    startChatWithMembers,
    openThread,
    startCall,
    joinCall,
    callRequests,
    activeCallsByThread,
    currentUser,
    clearCallRequest,
    openThreads,
    closeThread,
    getThreadById,
    getMessagesForThread,
    isMessagesLoadingForThread,
    getThreadHasOlderMessages,
    sendMessage,
    minimizedThreadIds,
    markThreadRead,
    threads,
    callHistoryThreads,
    setCallHistoryThreads,
    recentCallEntries,
    setRecentCallEntries,
    recentCallsPage,
    recentCallsHasMore,
    recentCallsLoaded,
    setRecentCallsPagination,
    setThreadArchived,
    setThreadBlocked,
    setThreadPinned,
    setThreadMuted,
    setThreadFavourite,
    setThreadDisappearingDuration,
    clearMessagesForUser,
    markMessageDeletedForUser,
    setMessagesForThread
  }

  return (
    <ProductionChatContext.Provider value={value}>
      {children}
    </ProductionChatContext.Provider>
  )
}
