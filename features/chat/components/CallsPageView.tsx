'use client'

import React, { useMemo, useEffect, useState, useRef, useCallback } from 'react'
import { format, isToday, isYesterday, isThisWeek } from 'date-fns'
import { useRouter } from 'next/navigation'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Phone,
  Video,
  Loader2,
  ArrowLeft,
  Search,
  X,
  MessageCircle,
  MoreVertical,
  UserRoundPlus,
  ChevronDown,
} from '@/shared/icons'
import { useProductionChat } from '@/contexts/ProductionChatContext'
import { useParentalControls } from '@/features/family/hooks/useParentalControls'
import { useHeaderInboxCounts } from '@/shared/hooks/useHeaderInboxCounts'
import toast from 'react-hot-toast'
import { ChatParticipant } from '@/shared/types/chat'
import {
  supabaseMessagingService,
  ChatThread,
  RecentCallEntry,
  RecentCallParticipant,
} from '@/features/chat/services/supabaseMessagingService'
import { CHAT_THREAD_MARKED_READ_EVENT } from '@/features/chat/threadReadEvents'
import { ChatDropdownShimmer } from '@/shared/components/ui/ShimmerLoaders'
import UserAvatar from '@/shared/components/ui/UserAvatar'
import { CH } from '@/features/chat/constants/chatLayout'
import Link from 'next/link'

const PAGE_SIZE = 20

type EnrichedCall = RecentCallEntry & {
  name: string
  avatarUrl?: string
  id: string
  isGroup: boolean
  displayParticipants: RecentCallParticipant[]
  otherParticipants: RecentCallParticipant[]
  groupKey: string
}

type CallContactGroup = {
  key: string
  name: string
  isGroup: boolean
  avatarUrl?: string
  otherParticipants: RecentCallParticipant[]
  displayParticipants: RecentCallParticipant[]
  calls: EnrichedCall[]
  latest: EnrichedCall
  threadId: string
  contactId?: string
}

function directionWord(dir?: EnrichedCall['call_direction']) {
  if (dir === 'outgoing') return 'Outgoing'
  if (dir === 'missed') return 'Missed'
  return 'Incoming'
}

function matchesSearchWords(fields: Array<string | null | undefined>, words: string[]) {
  if (words.length === 0) return true
  const searchableText = fields.filter(Boolean).join(' ').toLocaleLowerCase()
  return words.every((word) => searchableText.includes(word))
}

function formatListDay(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  if (isToday(d)) return format(d, 'HH:mm')
  if (isYesterday(d)) return 'Yesterday'
  if (isThisWeek(d, { weekStartsOn: 1 })) return format(d, 'EEEE')
  return format(d, 'dd/MM/yyyy')
}

function daySectionLabel(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  if (isToday(d)) return 'Today'
  if (isYesterday(d)) return 'Yesterday'
  if (isThisWeek(d, { weekStartsOn: 1 })) return format(d, 'EEEE')
  return format(d, 'MMM d, yyyy')
}

function callEventLabel(call: EnrichedCall) {
  const time = format(new Date(call.created_at), 'HH:mm')
  const kind = call.call_type === 'video' ? 'video call' : 'voice call'
  const dir = call.call_direction ?? 'incoming'
  if (dir === 'outgoing') return `Outgoing ${kind} at ${time}`
  if (dir === 'missed') return `Missed ${kind} at ${time}`
  return `Incoming ${kind} at ${time}`
}

function formatDuration(seconds?: number | null) {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return ''
  const s = Math.floor(seconds)
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (rem === 0) return `${m} minute${m === 1 ? '' : 's'}`
  return `${m} minute${m === 1 ? '' : 's'} ${rem} second${rem === 1 ? '' : 's'}`
}

function ParticipantAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string
  avatarUrl?: string | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const sizeClass =
    size === 'lg' ? 'h-12 w-12 text-base' : size === 'sm' ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm'
  return <UserAvatar name={name} imageUrl={avatarUrl} className={sizeClass} />
}

function SplitHalfAvatar({
  name,
  avatarUrl,
  textClass,
}: {
  name: string
  avatarUrl?: string | null
  textClass: string
}) {
  const [failed, setFailed] = useState(false)
  const url = avatarUrl?.trim()

  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    )
  }

  return (
    <UserAvatar
      name={name}
      className={`h-full w-full ${textClass}`}
      roundedClassName="rounded-none"
    />
  )
}

function SplitCircleAvatar({
  participants,
  size = 'md',
  fallbackName,
  fallbackAvatarUrl,
}: {
  participants: RecentCallParticipant[]
  size?: 'sm' | 'md' | 'lg'
  fallbackName?: string
  fallbackAvatarUrl?: string | null
}) {
  const sizeClass = size === 'lg' ? 'w-12 h-12' : size === 'sm' ? 'w-9 h-9' : 'w-11 h-11'
  const textClass = size === 'lg' ? 'text-sm' : size === 'sm' ? 'text-[9px]' : 'text-xs'
  const visible = participants.slice(0, 2)

  if (visible.length === 0) {
    return (
      <ParticipantAvatar name={fallbackName || '?'} avatarUrl={fallbackAvatarUrl} size={size} />
    )
  }
  if (visible.length === 1) {
    return (
      <ParticipantAvatar
        name={visible[0].name || fallbackName || '?'}
        avatarUrl={visible[0].avatar_url || fallbackAvatarUrl}
        size={size}
      />
    )
  }

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden shrink-0 flex border border-border-subtle`}
      aria-hidden
    >
      {visible.map((p, index) => (
        <div
          key={p.id || `${p.name}-${index}`}
          className="relative h-full w-1/2 overflow-hidden"
          style={index === 1 ? { borderLeft: '1px solid rgba(255,255,255,0.85)' } : undefined}
        >
          <SplitHalfAvatar name={p.name} avatarUrl={p.avatar_url} textClass={textClass} />
        </div>
      ))}
    </div>
  )
}

function ParticipantMenu({
  participant,
  onVideo,
  onAudio,
  onMessage,
  busy,
}: {
  participant: RecentCallParticipant
  onVideo: () => void
  onAudio: () => void
  onMessage: () => void
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-8 items-center justify-center rounded-full text-content-tertiary hover:bg-surface-secondary disabled:opacity-50"
        aria-label={`More actions for ${participant.name}`}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-20 w-40 overflow-hidden rounded-lg border border-border bg-surface-elevated py-1 shadow-lg">
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
            onClick={() => {
              setOpen(false)
              onMessage()
            }}
          >
            <MessageCircle className="h-4 w-4" /> Message
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
            onClick={() => {
              setOpen(false)
              onVideo()
            }}
          >
            <Video className="h-4 w-4" /> Video call
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
            onClick={() => {
              setOpen(false)
              onAudio()
            }}
          >
            <Phone className="h-4 w-4" /> Voice call
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Calls page: one sidebar row per call + call info card (1:1 and group).
 */
export default function CallsPageView() {
  const router = useRouter()
  const {
    startCall,
    startChatWithMembers,
    currentUser,
    threads: contextThreads,
    callHistoryThreads: threads,
    setCallHistoryThreads: setThreads,
    recentCallEntries,
    setRecentCallEntries,
    recentCallsPage,
    recentCallsHasMore,
    recentCallsLoaded,
    setRecentCallsPagination,
  } = useProductionChat()
  const parental = useParentalControls()
  const { markCallsViewed } = useHeaderInboxCounts()

  const [recentCallsLoading, setRecentCallsLoading] = useState(!recentCallsLoaded)
  const [callsLoadingMore, setCallsLoadingMore] = useState(false)
  const [callsHasMore, setCallsHasMore] = useState(recentCallsHasMore)
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const [startingCallKey, setStartingCallKey] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'audio' | 'video'>('all')
  const [searchLoading, setSearchLoading] = useState(false)
  const recentCallEntriesRef = useRef(recentCallEntries)
  recentCallEntriesRef.current = recentCallEntries
  const recentCallsLoadedRef = useRef(recentCallsLoaded)
  recentCallsLoadedRef.current = recentCallsLoaded
  const recentCallsPageRef = useRef(recentCallsPage)
  recentCallsPageRef.current = recentCallsPage
  const recentCallsHasMoreRef = useRef(recentCallsHasMore)
  recentCallsHasMoreRef.current = recentCallsHasMore
  const listScrollRef = useRef<HTMLDivElement>(null)
  const callsPageRef = useRef(recentCallsLoaded ? recentCallsPage : -1)
  const callsHasMoreRef = useRef(recentCallsHasMore)
  const loadedCallPagesRef = useRef<Set<number>>(
    recentCallsLoaded
      ? new Set(Array.from({ length: Math.max(recentCallsPage, 0) + 1 }, (_, page) => page))
      : new Set()
  )
  const callsPageRequestRef = useRef<Promise<boolean> | null>(null)
  const callsLoadFailedRef = useRef(false)
  const scrollLoadArmedRef = useRef(true)
  const initialLoadDoneRef = useRef(recentCallsLoaded)
  const searchWords = useMemo(
    () => search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean),
    [search]
  )

  useEffect(() => {
    markCallsViewed()
  }, [markCallsViewed])

  useEffect(() => {
    const onMarkedRead = (event: Event) => {
      const tid = (event as CustomEvent<{ threadId?: string }>).detail?.threadId
      if (!tid) return
      setThreads((prev) => prev.map((t) => (t.id === tid ? { ...t, unread_count: 0 } : t)))
    }
    window.addEventListener(CHAT_THREAD_MARKED_READ_EVENT, onMarkedRead as EventListener)
    return () =>
      window.removeEventListener(CHAT_THREAD_MARKED_READ_EVENT, onMarkedRead as EventListener)
  }, [setThreads])

  useEffect(() => {
    const loadThreads = async () => {
      if (!currentUser) return
      const { threads: userThreads } = await supabaseMessagingService.getUserThreads(
        { id: currentUser.id, name: currentUser.name || '' },
        { limit: PAGE_SIZE, page: 0 }
      )
      setThreads((prev) => {
        const byId = new Map(prev.map((thread) => [thread.id, thread]))
        for (const thread of userThreads) {
          byId.set(thread.id, { ...byId.get(thread.id), ...thread })
        }
        return [...byId.values()]
      })
    }
    loadThreads()
  }, [currentUser, setThreads])

  const mergeCallEntries = useCallback(
    (incoming: RecentCallEntry[]) => {
      setRecentCallEntries((prev) => {
        const byId = new Map(prev.map((entry) => [entry.session_id, entry]))
        for (const entry of incoming) {
          byId.set(entry.session_id, { ...byId.get(entry.session_id), ...entry })
        }
        return [...byId.values()].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
      })
    },
    [setRecentCallEntries]
  )

  const loadMoreCalls = useCallback((): Promise<boolean> => {
    if (!currentUser?.id || !callsHasMoreRef.current || !initialLoadDoneRef.current) {
      return Promise.resolve(false)
    }
    if (callsPageRequestRef.current) return callsPageRequestRef.current

    const nextPage = callsPageRef.current + 1
    if (loadedCallPagesRef.current.has(nextPage)) {
      callsPageRef.current = nextPage
      return Promise.resolve(callsHasMoreRef.current)
    }

    setCallsLoadingMore(true)
    const request = (async () => {
      try {
        const { entries, hasMore } = await supabaseMessagingService.getRecentCalls(
          currentUser.id,
          PAGE_SIZE,
          nextPage
        )
        const existingIds = new Set(recentCallEntriesRef.current.map((call) => call.session_id))
        const freshEntries = entries.filter((entry) => {
          if (!entry.session_id || existingIds.has(entry.session_id)) return false
          existingIds.add(entry.session_id)
          return true
        })
        if (freshEntries.length > 0) {
          mergeCallEntries(freshEntries)
          recentCallEntriesRef.current = [...recentCallEntriesRef.current, ...freshEntries]
        }
        const nextHasMore = Boolean(hasMore) && freshEntries.length > 0
        loadedCallPagesRef.current.add(nextPage)
        callsPageRef.current = nextPage
        callsHasMoreRef.current = nextHasMore
        setCallsHasMore(nextHasMore)
        setRecentCallsPagination({ page: nextPage, hasMore: nextHasMore, loaded: true })
        callsLoadFailedRef.current = false
        return nextHasMore
      } catch {
        callsLoadFailedRef.current = true
        return false
      } finally {
        callsPageRequestRef.current = null
        setCallsLoadingMore(false)
      }
    })()
    callsPageRequestRef.current = request
    return request
  }, [currentUser?.id, mergeCallEntries, setRecentCallsPagination])

  useEffect(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query && typeFilter === 'all') {
      setSearchLoading(false)
      return
    }
    if (!currentUser?.id || recentCallsLoading || !initialLoadDoneRef.current) {
      setSearchLoading(false)
      return
    }

    const hasCachedMatch = recentCallEntriesRef.current.some((entry) => {
      if (typeFilter !== 'all' && entry.call_type !== typeFilter) return false
      return matchesSearchWords(
        [
          entry.contact_name,
          entry.thread_name,
          ...(entry.participants || []).map((participant) => participant.name),
        ],
        searchWords
      )
    })
    if (hasCachedMatch || !callsHasMoreRef.current) {
      setSearchLoading(false)
      return
    }

    let cancelled = false
    setSearchLoading(true)
    const timeout = setTimeout(() => {
      void (async () => {
        try {
          while (!cancelled && callsHasMoreRef.current) {
            const hasMore = await loadMoreCalls()
            if (!hasMore) break
          }
        } catch {
          if (!cancelled) toast.error('Unable to search all calls. Please try again.')
        } finally {
          if (!cancelled) setSearchLoading(false)
        }
      })()
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [
    search,
    searchWords,
    typeFilter,
    currentUser?.id,
    recentCallsLoading,
    loadMoreCalls,
  ])

  useEffect(() => {
    let cancelled = false
    const loadRecentCalls = async () => {
      if (!currentUser?.id) {
        setRecentCallsLoading(false)
        return
      }

      if (recentCallsLoadedRef.current) {
        const cachedPage = Math.max(recentCallsPageRef.current, 0)
        const cachedCount = recentCallEntriesRef.current.length
        const paginationOvershot =
          cachedPage > 0 && cachedCount > 0 && cachedCount <= cachedPage * PAGE_SIZE
        const restoredHasMore = paginationOvershot ? false : recentCallsHasMoreRef.current
        callsPageRef.current = cachedPage
        callsHasMoreRef.current = restoredHasMore
        loadedCallPagesRef.current = new Set(
          Array.from({ length: cachedPage + 1 }, (_, page) => page)
        )
        initialLoadDoneRef.current = true
        scrollLoadArmedRef.current = true
        setCallsHasMore(restoredHasMore)
        if (paginationOvershot) {
          setRecentCallsPagination({ page: cachedPage, hasMore: false, loaded: true })
        }
        setRecentCallsLoading(false)
        return
      }

      if (loadedCallPagesRef.current.has(0) || callsPageRequestRef.current) {
        return
      }

      setRecentCallsLoading(true)
      initialLoadDoneRef.current = false
      try {
        const { entries, hasMore } = await supabaseMessagingService.getRecentCalls(
          currentUser.id,
          PAGE_SIZE,
          0
        )
        if (cancelled) return
        setRecentCallEntries(
          [...entries].sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          )
        )
        loadedCallPagesRef.current.add(0)
        callsHasMoreRef.current = hasMore
        setCallsHasMore(hasMore)
        callsPageRef.current = 0
        initialLoadDoneRef.current = true
        setRecentCallsPagination({ page: 0, hasMore, loaded: true })
      } catch {
        if (!cancelled) toast.error('Unable to load calls. Please try again.')
      } finally {
        if (!cancelled) setRecentCallsLoading(false)
      }
    }
    loadRecentCalls()
    return () => {
      cancelled = true
    }
  }, [currentUser?.id, setRecentCallEntries, setRecentCallsPagination])

  // Only fill the sidebar when the loaded page does not overflow. Stop once it can scroll.
  useEffect(() => {
    if (recentCallsLoading || !initialLoadDoneRef.current) return
    if (!callsHasMore || callsLoadingMore || callsLoadFailedRef.current) return

    const el = listScrollRef.current
    if (!el || el.clientHeight <= 0) return

    const needsMore = el.scrollHeight <= el.clientHeight + 8
    if (needsMore) {
      void loadMoreCalls()
    }
  }, [
    recentCallsLoading,
    callsHasMore,
    callsLoadingMore,
    recentCallEntries.length,
    loadMoreCalls,
  ])

  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
      const distanceFromBottom = scrollHeight - scrollTop - clientHeight
      if (distanceFromBottom >= 120) {
        scrollLoadArmedRef.current = true
        return
      }
      if (!scrollLoadArmedRef.current || !callsHasMoreRef.current || callsPageRequestRef.current) {
        return
      }
      scrollLoadArmedRef.current = false
      callsLoadFailedRef.current = false
      void loadMoreCalls()
    },
    [loadMoreCalls]
  )

  const mergedThreads = useMemo(() => {
    const map = new Map<string, ChatThread>()
    for (const t of threads) map.set(t.id, t)
    for (const t of contextThreads) map.set(t.id, t)
    return Array.from(map.values())
  }, [threads, contextThreads])

  const sortedRecentCalls = useMemo((): EnrichedCall[] => {
    return recentCallEntries
      .map((entry) => {
        const thread = mergedThreads.find((t) => t.id === entry.thread_id)
        const otherParticipants = thread
          ? thread.participants.filter((p: ChatParticipant) => p.id !== currentUser?.id)
          : []
        const primary = otherParticipants[0] ?? (thread ? thread.participants[0] : null)
        const multiFromApi =
          (entry.participants?.filter((p) => !p.is_self && p.id !== currentUser?.id).length ??
            0) > 1
        const isGroup = thread
          ? thread.type === 'group' ||
            Boolean(thread.group_id) ||
            otherParticipants.length > 1 ||
            Boolean((thread as { isGroup?: boolean }).isGroup) ||
            entry.metadata?.isGroupCall === true ||
            entry.metadata?.isGroupCall === 'true' ||
            multiFromApi
          : entry.thread_type === 'group' ||
            entry.metadata?.isGroupCall === true ||
            entry.metadata?.isGroupCall === 'true' ||
            multiFromApi

        const fallbackName = entry.contact_name || entry.thread_name || 'Unknown'
        const fallbackId = entry.contact_id || entry.thread_id

        const apiParticipants = entry.participants?.length
          ? entry.participants
          : otherParticipants.map((p: ChatParticipant) => ({
              id: p.id,
              name: p.name || 'Unknown',
              avatar_url: p.avatarUrl || null,
              joined: true,
              is_self: p.id === currentUser?.id,
              is_friend: false,
            }))

        const othersForDisplay = apiParticipants.filter(
          (p) => !p.is_self && p.id !== currentUser?.id
        )
        const useMultiPartyTitle = othersForDisplay.length >= 2
        const multiPartyTitle = useMultiPartyTitle
          ? `${othersForDisplay[0]?.name || 'Unknown'}${
              othersForDisplay.length > 1
                ? ` & ${othersForDisplay.length - 1} other${
                    othersForDisplay.length - 1 === 1 ? '' : 's'
                  }`
                : ''
            }`
          : null

        const groupIsMulti = isGroup || useMultiPartyTitle
        const groupKey = groupIsMulti
          ? `group:${entry.thread_id}`
          : `dm:${entry.contact_id || primary?.id || entry.thread_id}`

        return {
          ...entry,
          name: useMultiPartyTitle
            ? multiPartyTitle || fallbackName
            : isGroup && (thread?.name || entry.thread_name) && thread?.type === 'group'
              ? thread?.name || entry.thread_name || fallbackName
              : primary?.name || thread?.name || fallbackName,
          avatarUrl:
            othersForDisplay[0]?.avatar_url ||
            primary?.avatarUrl ||
            entry.contact_avatar_url ||
            undefined,
          id: primary?.id || fallbackId || '',
          isGroup: groupIsMulti,
          displayParticipants: apiParticipants,
          otherParticipants: othersForDisplay,
          groupKey,
        }
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [recentCallEntries, mergedThreads, currentUser?.id])

  const contactGroups = useMemo((): CallContactGroup[] => {
    const map = new Map<string, CallContactGroup>()
    for (const call of sortedRecentCalls) {
      const existing = map.get(call.groupKey)
      if (existing) {
        existing.calls.push(call)
        continue
      }
      map.set(call.groupKey, {
        key: call.groupKey,
        name: call.name,
        isGroup: call.isGroup,
        avatarUrl: call.avatarUrl,
        otherParticipants: call.otherParticipants,
        displayParticipants: call.displayParticipants,
        calls: [call],
        latest: call,
        threadId: call.thread_id,
        contactId: call.contact_id || call.id,
      })
    }
    return [...map.values()].sort(
      (a, b) =>
        new Date(b.latest.created_at).getTime() - new Date(a.latest.created_at).getTime()
    )
  }, [sortedRecentCalls])

  const filteredCalls = useMemo(
    () =>
      sortedRecentCalls.filter((call) => {
        if (typeFilter !== 'all' && call.call_type !== typeFilter) return false
        return matchesSearchWords(
          [
            call.name,
            call.contact_name,
            call.thread_name,
            ...call.displayParticipants.map((participant) => participant.name),
          ],
          searchWords
        )
      }),
    [sortedRecentCalls, typeFilter, searchWords]
  )

  const selectedCall = useMemo(
    () => filteredCalls.find((call) => call.session_id === selectedSessionId) ?? null,
    [filteredCalls, selectedSessionId]
  )

  const selectedGroup = useMemo(() => {
    if (!selectedCall) return null
    const group = contactGroups.find((g) => g.key === selectedCall.groupKey)
    if (!group) return null
    const calls = group.calls.filter((call) => {
      if (typeFilter !== 'all' && call.call_type !== typeFilter) return false
      return matchesSearchWords(
        [
          call.name,
          call.contact_name,
          call.thread_name,
          ...call.displayParticipants.map((participant) => participant.name),
        ],
        searchWords
      )
    })
    const latest = calls[0] ?? selectedCall
    return { ...group, calls: calls.length > 0 ? calls : [selectedCall], latest }
  }, [contactGroups, selectedCall, typeFilter, searchWords])

  const selectedCallsByDay = useMemo(() => {
    if (!selectedGroup) return [] as { label: string; calls: EnrichedCall[] }[]
    const sections: { label: string; calls: EnrichedCall[] }[] = []
    for (const call of selectedGroup.calls) {
      const label = daySectionLabel(call.created_at)
      const last = sections[sections.length - 1]
      if (last && last.label === label) last.calls.push(call)
      else sections.push({ label, calls: [call] })
    }
    return sections
  }, [selectedGroup])

  const handleStartCall = async (
    threadId: string,
    type: 'audio' | 'video',
    targetUserId?: string,
    targetUserName?: string,
    targetUserAvatarUrl?: string,
    options?: { forceGroupCall?: boolean }
  ) => {
    const isGroup = options?.forceGroupCall === true || !targetUserId
    const allowed = isGroup
      ? type === 'video'
        ? parental.canGroupVideoCall
        : parental.canGroupAudioCall
      : type === 'video'
        ? parental.canVideoCall
        : parental.canAudioCall
    if (!allowed) {
      toast.error(
        type === 'video'
          ? 'Video calls are restricted by your parent.'
          : 'Audio calls are restricted by your parent.'
      )
      return
    }
    const lockKey = `${threadId}:${type}:${targetUserId || 'group'}`
    if (startingCallKey) return
    setStartingCallKey(lockKey)
    try {
      await startCall(threadId, type, targetUserId, targetUserName, targetUserAvatarUrl, options)
    } catch {
      /* startCall shows toast */
    } finally {
      setStartingCallKey(null)
    }
  }

  const handleStartOneToOneCall = async (
    participant: RecentCallParticipant,
    type: 'audio' | 'video'
  ) => {
    if (!participant.id || participant.is_self || startingCallKey) return
    const allowed = type === 'video' ? parental.canVideoCall : parental.canAudioCall
    if (!allowed) {
      toast.error(
        type === 'video'
          ? 'Video calls are restricted by your parent.'
          : 'Audio calls are restricted by your parent.'
      )
      return
    }
    const lockKey = `1to1:${participant.id}:${type}`
    setStartingCallKey(lockKey)
    try {
      const chatParticipant: ChatParticipant = {
        id: participant.id,
        name: participant.name || 'Unknown',
        avatarUrl: participant.avatar_url || undefined,
      }
      const threadId = await startChatWithMembers([chatParticipant], {
        participant_ids: [chatParticipant.id],
        openInDock: true,
      })
      if (!threadId) return
      await startCall(
        threadId,
        type,
        chatParticipant.id,
        chatParticipant.name,
        chatParticipant.avatarUrl
      )
    } catch {
      /* toast from startCall */
    } finally {
      setStartingCallKey(null)
    }
  }

  const openChatWithParticipant = async (participant: RecentCallParticipant) => {
    if (!participant.id || participant.is_self) return
    const chatParticipant: ChatParticipant = {
      id: participant.id,
      name: participant.name || 'Unknown',
      avatarUrl: participant.avatar_url || undefined,
    }
    const threadId = await startChatWithMembers([chatParticipant], {
      participant_ids: [chatParticipant.id],
      openInDock: false,
    })
    if (threadId) router.push(`/chat/${encodeURIComponent(threadId)}`)
  }

  const listLoading = recentCallsLoading && recentCallEntries.length === 0

  const callList = (
    <div className="flex h-full w-full flex-col border-r border-gray-200 bg-surface sm:w-[310px] sm:shrink-0">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h1 className="text-xl font-semibold text-content">Calls</h1>
        <Link
          href="/friends"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-white transition hover:bg-orange-600"
          title="New call"
          aria-label="New call"
        >
          <UserRoundPlus className="h-4 w-4" />
        </Link>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or username"
            className="w-full rounded-full border-0 bg-surface py-2 pl-9 pr-9 text-sm text-content placeholder:text-content-secondary outline-none ring-1 ring-border-subtle focus:ring-border-subtle"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-content-tertiary transition hover:bg-surface-hover hover:text-content"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="mt-2 flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'audio', label: 'Audio' },
              { key: 'video', label: 'Video' },
            ] as const
          ).map((chip) => {
            const active = typeFilter === chip.key
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setTypeFilter(chip.key)}
                className={`inline-flex shrink-0 items-center rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  active
                    ? 'bg-surface-tertiary text-content border border-border'
                    : 'border border-border text-content-secondary hover:bg-surface-hover'
                }`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      <div
        ref={listScrollRef}
        className="min-h-0 flex-1 overflow-y-auto custom-scrollbar px-2 pb-2"
        onScroll={handleScroll}
      >
        {listLoading ? (
          <div className="px-2 py-2">
            <ChatDropdownShimmer mode="call" count={8} />
          </div>
        ) : searchLoading && filteredCalls.length === 0 ? (
          <div className="p-4 text-sm text-content-secondary">Searching calls...</div>
        ) : filteredCalls.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-600">
              <Phone className="h-6 w-6" strokeWidth={1.5} />
            </div>
            <p className="text-sm font-medium text-content">
              {search.trim() || typeFilter !== 'all' ? 'No matching calls' : 'No calls yet'}
            </p>
            <p className="mt-1 text-xs text-content-secondary">
              {search.trim() || typeFilter !== 'all'
                ? 'Try a different name, username, or call type.'
                : 'Your call history will show up here.'}
            </p>
          </div>
        ) : (
          <>
            {filteredCalls.map((call) => {
              const dir = call.call_direction ?? 'incoming'
              const missed = dir === 'missed'
              const ArrowIcon = dir === 'outgoing' ? ArrowUpRight : ArrowDownLeft
              const arrowClass =
                dir === 'outgoing' || dir === 'incoming' ? 'text-emerald-600' : 'text-red-500'
              const isActive = selectedSessionId === call.session_id
              const dirLabel = directionWord(dir)

              return (
                <button
                  key={call.session_id}
                  type="button"
                  onClick={() => setSelectedSessionId(call.session_id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${
                    isActive
                      ? 'bg-surface-secondary text-content hover:bg-surface-hover'
                      : 'hover:bg-surface-hover'
                  }`}
                >
                  <SplitCircleAvatar
                    participants={call.otherParticipants}
                    size="md"
                    fallbackName={call.name}
                    fallbackAvatarUrl={call.avatarUrl}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p
                        className={`truncate text-[15px] font-medium ${
                          missed ? 'text-red-600' : 'text-content'
                        }`}
                      >
                        {call.name}
                      </p>
                      <span className="shrink-0 text-[11px] text-content-tertiary">
                        {formatListDay(call.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[13px] text-content-secondary">
                      <ArrowIcon className={`h-3.5 w-3.5 shrink-0 ${arrowClass}`} aria-hidden />
                      <span className="truncate">{dirLabel}</span>
                      {isActive && (
                        <ChevronDown className="ml-0.5 h-3.5 w-3.5 shrink-0 text-content-tertiary" />
                      )}
                    </p>
                  </div>
                </button>
              )
            })}
            {callsLoadingMore && (
              <div className="flex justify-center py-3">
                <Loader2 className="h-5 w-5 animate-spin text-content-tertiary" />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )

  const detailPane = selectedGroup ? (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedSessionId(null)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-content-secondary hover:bg-surface-hover sm:hidden"
            aria-label="Back to calls"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="text-[15px] font-semibold text-content">Call info</h2>
        </div>
        <button
          type="button"
          onClick={() => setSelectedSessionId(null)}
          className="hidden h-8 w-8 items-center justify-center rounded-full text-content-secondary hover:bg-surface-hover sm:flex"
          aria-label="Close call info"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4">
        <div className="mx-auto w-full max-w-xl overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          {/* Contact / group header */}
          <div className="flex items-center gap-3 px-4 py-3">
            <SplitCircleAvatar
              participants={selectedGroup.otherParticipants}
              size="lg"
              fallbackName={selectedGroup.name}
              fallbackAvatarUrl={selectedGroup.avatarUrl}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-content">{selectedGroup.name}</p>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {!selectedGroup.isGroup && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedGroup.threadId) {
                      router.push(`/chat/${encodeURIComponent(selectedGroup.threadId)}`)
                    }
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-content-secondary hover:bg-surface-hover"
                  title="Message"
                  aria-label="Message"
                >
                  <MessageCircle className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(startingCallKey)}
                onClick={() =>
                  handleStartCall(
                    selectedGroup.threadId,
                    'video',
                    selectedGroup.isGroup ? undefined : selectedGroup.contactId,
                    selectedGroup.isGroup ? undefined : selectedGroup.name,
                    selectedGroup.isGroup ? undefined : selectedGroup.avatarUrl,
                    selectedGroup.isGroup ? { forceGroupCall: true } : undefined
                  )
                }
                className="flex h-9 w-9 items-center justify-center rounded-full text-content-secondary hover:bg-surface-hover disabled:opacity-50"
                title="Video call"
                aria-label="Video call"
              >
                <Video className="h-5 w-5" />
              </button>
              <button
                type="button"
                disabled={Boolean(startingCallKey)}
                onClick={() =>
                  handleStartCall(
                    selectedGroup.threadId,
                    'audio',
                    selectedGroup.isGroup ? undefined : selectedGroup.contactId,
                    selectedGroup.isGroup ? undefined : selectedGroup.name,
                    selectedGroup.isGroup ? undefined : selectedGroup.avatarUrl,
                    selectedGroup.isGroup ? { forceGroupCall: true } : undefined
                  )
                }
                className="flex h-9 w-9 items-center justify-center rounded-full text-content-secondary hover:bg-surface-hover disabled:opacity-50"
                title="Voice call"
                aria-label="Voice call"
              >
                <Phone className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="border-t border-border-subtle px-4 py-3">
            {selectedCallsByDay.map((section) => (
              <div key={section.label} className="mb-3 last:mb-0">
                <p className="mb-1.5 text-[12px] font-medium text-content-tertiary">
                  {section.label}
                </p>
                <ul className="space-y-2">
                  {section.calls.map((call) => {
                    const missed = call.call_direction === 'missed'
                    const duration = formatDuration(call.duration_seconds)
                    return (
                      <li
                        key={call.session_id}
                        className="flex items-start gap-2.5 text-[13px]"
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-content-secondary">
                          {call.call_type === 'video' ? (
                            <Video className="h-4 w-4" />
                          ) : (
                            <Phone className="h-4 w-4" />
                          )}
                        </span>
                        <span
                          className={`min-w-0 flex-1 leading-snug ${
                            missed ? 'text-red-600' : 'text-content'
                          }`}
                        >
                          {callEventLabel(call)}
                        </span>
                        {duration ? (
                          <span className="shrink-0 text-content-tertiary">{duration}</span>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>

          {selectedGroup.isGroup && (
            <div className="border-t border-border-subtle px-4 py-3">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-content-tertiary">
                Participants
              </p>
              <ul className="space-y-1">
                {selectedGroup.displayParticipants.map((p) => {
                  const isSelf = Boolean(p.is_self) || p.id === currentUser?.id
                  const busy =
                    startingCallKey === `1to1:${p.id}:video` ||
                    startingCallKey === `1to1:${p.id}:audio`
                  return (
                    <li key={p.id} className="flex items-center gap-2.5 rounded-lg py-1.5">
                      <ParticipantAvatar name={p.name} avatarUrl={p.avatar_url} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-content">
                          {isSelf ? 'You' : p.name}
                        </p>
                        <p className="text-[11px] text-content-secondary">
                          {p.joined === false ? 'Invited' : 'Joined'}
                        </p>
                      </div>
                      {!isSelf && (
                        <ParticipantMenu
                          participant={p}
                          busy={busy}
                          onVideo={() => handleStartOneToOneCall(p, 'video')}
                          onAudio={() => handleStartOneToOneCall(p, 'audio')}
                          onMessage={() => openChatWithParticipant(p)}
                        />
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  ) : (
    <div className="flex h-full w-full flex-col items-center justify-center  px-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-secondary text-content-secondary shadow-sm ring-1 ring-border">
        <Phone className="h-6 w-6" strokeWidth={1.5} />
      </div>
      <p className="mt-3 text-base font-semibold text-content">Calls</p>
      <p className="mt-1 max-w-[16rem] text-center text-xs text-content-secondary">
        Select a call to see details.
      </p>
    </div>
  )

  return (
    <div className={`${CH.pageShell} !border-0`}>
      <div
        className={`h-full shrink-0 ${
          selectedSessionId ? 'hidden sm:flex' : 'flex'
        }`}
      >
        {callList}
      </div>

      <main
        className={`min-w-0 flex-1 ${
          selectedSessionId ? 'flex' : 'hidden sm:flex'
        }`}
      >
        {detailPane}
      </main>
    </div>
  )
}
