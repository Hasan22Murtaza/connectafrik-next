'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { apiClient } from '@/lib/api-client'
import { readCallBootstrap } from '@/lib/call-media/bootstrap'
import { readCallE2eeKey } from '@/lib/call-media/e2ee-key'
import type { CallMediaProviderName } from '@/lib/call-media/types'
import { parseProviderName } from '@/lib/call-media/resolve'
import { buildCallUrl, parseCallSearchParams } from '@/shared/utils/callWindow'

const CallModal = dynamic(() => import('@/features/video/CallModal'), {
  ssr: false,
})

function notifyParentCallEnded(threadId: string, callId?: string) {
  if (typeof window !== 'undefined' && threadId && window.opener) {
    try {
      window.opener.postMessage(
        { type: 'CALL_STATUS', status: 'ended', threadId, ...(callId ? { callId } : {}) },
        window.location.origin
      )
    } catch {}
  }
}

/**
 * `window.close()` only works on a window the SCRIPT opened (i.e. `window.opener`
 * is set, matching the `window.open()` popup path). When this page was reached
 * via a same-tab navigation instead -- the in-page fallback for a blocked call
 * popup, or an outgoing call whose popup was blocked -- there is no opener, and
 * a browser refuses to close such a tab, silently no-op'ing `window.close()`
 * and stranding the user on the "Call ended" screen forever. Redirect back to
 * the conversation (or the feed) in that case instead.
 */
function closeCallWindowOrRedirect(
  threadId: string,
  router: ReturnType<typeof useRouter>,
) {
  if (typeof window === 'undefined') return
  if (window.opener && !window.opener.closed) {
    window.close()
    return
  }
  router.replace(threadId ? `/chat?thread=${threadId}` : '/feed')
}

type CallDisplay = {
  callerName: string
  recipientName: string
  callerAvatarUrl: string
  recipientAvatarUrl: string
}

function parseSessionMetadata(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>
  }
  return {}
}

/** Outgoing call: one-time read of token staged by the opener tab (avoids a duplicate /token round-trip). */
function readAndRemoveCallBootstrap(callId: string): {
  token?: string
  provider?: CallMediaProviderName
  wsUrl?: string
  e2eeKey?: string
  e2eeSealed?: boolean
} | undefined {
  const payload = readCallBootstrap(callId)
  if (!payload) return undefined
  return payload
}

export default function CallWindowPage() {
  const params = useParams()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()

  const [callDisplay, setCallDisplay] = useState<CallDisplay | null>(null)
  /** Pre-issued call JWT for outgoing calls (from sessionStorage). */
  const [joinTokenHint, setJoinTokenHint] = useState<string | undefined>(undefined)
  const [mediaProviderHint, setMediaProviderHint] = useState<CallMediaProviderName | undefined>(
    undefined,
  )
  const [wsUrlHint, setWsUrlHint] = useState<string | undefined>(undefined)
  const [e2eeKeyHint, setE2eeKeyHint] = useState<string | undefined>(undefined)
  const [e2eeSealedHint, setE2eeSealedHint] = useState(false)
  /** From the session row: the URL's callerId is also set for somebody joining from the chat. */
  const [startedByMe, setStartedByMe] = useState(false)
  /** True once the same user answered this call on another device - close this ringing window. */
  const [answeredElsewhere, setAnsweredElsewhere] = useState(false)
  /** Guards against terminating when the call was accepted on THIS device. */
  const acceptedLocallyRef = useRef(false)
  const outgoingBootstrapCallIdRef = useRef<string | null>(null)
  const outgoingBootstrapPayloadRef = useRef<
    { token?: string; provider?: CallMediaProviderName; wsUrl?: string; e2eeKey?: string; e2eeSealed?: boolean } | undefined
  >(undefined)

  const roomId = params?.roomId as string
  const callQuery = useMemo(
    () => parseCallSearchParams(searchParams ?? new URLSearchParams()),
    [searchParams],
  )
  const isOpen = callQuery.call
  const callType = callQuery.callType
  const threadId = callQuery.threadId
  const isGroupCallHint = callQuery.isGroupCall
  const isIncoming = callQuery.isIncoming
  const callId = callQuery.callId

  const currentUserName = useMemo(() => {
    if (!user) return 'You'
    return (
      user.user_metadata?.full_name ||
      [user.user_metadata?.first_name, user.user_metadata?.last_name].filter(Boolean).join(' ') ||
      user.email ||
      'You'
    )
  }, [user])

  const localAvatarFromAuth = useMemo(() => {
    if (!user) return ''
    const md = user.user_metadata || {}
    return (
      (typeof md.avatar_url === 'string' && md.avatar_url) ||
      (typeof md.picture === 'string' && md.picture) ||
      ''
    )
      .trim()
  }, [user])

  useEffect(() => {
    if (!threadId || !user?.id || authLoading) return
    let cancelled = false

    const localName = currentUserName
    const localAvatar = localAvatarFromAuth

    if (outgoingBootstrapCallIdRef.current !== callId) {
      outgoingBootstrapCallIdRef.current = callId
      outgoingBootstrapPayloadRef.current = undefined
    }

    if (!isIncoming && callId.trim() && outgoingBootstrapPayloadRef.current === undefined) {
      outgoingBootstrapPayloadRef.current = readAndRemoveCallBootstrap(callId.trim())
    }

    const bootstrap = !isIncoming && callId.trim() ? outgoingBootstrapPayloadRef.current : undefined
    setJoinTokenHint(bootstrap?.token)
    setMediaProviderHint(bootstrap?.provider)
    setWsUrlHint(bootstrap?.wsUrl)
    setE2eeKeyHint(bootstrap?.e2eeKey)
    setE2eeSealedHint(bootstrap?.e2eeSealed === true)

    if (!callId.trim()) {
      setCallDisplay({
        callerName: isIncoming ? 'Unknown' : localName,
        recipientName: isIncoming ? localName : 'Unknown',
        callerAvatarUrl: isIncoming ? '' : localAvatar,
        recipientAvatarUrl: isIncoming ? localAvatar : '',
      })
      return
    }

    ;(async () => {
      type ThreadData = {
        name?: string | null
        title?: string | null
        chat_participants?: Array<{
          user?: {
            id?: string
            full_name?: string | null
            username?: string | null
            avatar_url?: string | null
          }
        }>
      }

      const loadThread = () =>
        apiClient.get<{ data: ThreadData; meta?: unknown }>(`/api/chat/threads/${threadId}`)

      try {
        if (isIncoming) {
          const { session: row } = await apiClient.get<{ session: Record<string, unknown> | null }>(
            `/api/chat/threads/${threadId}/call-sessions`,
            { call_id: callId }
          )
          if (cancelled) return

          const meta = parseSessionMetadata(row?.metadata)
          const sessionKey = readCallE2eeKey(meta)
          if (sessionKey) setE2eeKeyHint(sessionKey)
          // Sealed E2EE sessions strip plaintext e2eeKey from metadata - pin
          // sealedHint from the session flag so join cannot silently go clear.
          if (row?.e2ee === true || meta.e2ee === true) {
            setE2eeSealedHint(true)
          }
          // Pin to whichever provider the room was actually created on
          // (persisted server-side) so this callee's token request can't
          // silently resolve to a different provider than the caller's.
          const providerFromMeta = parseProviderName(meta.provider as string | undefined)
          if (providerFromMeta) setMediaProviderHint(providerFromMeta)
          const callerNameMeta = typeof meta.callerName === 'string' ? meta.callerName : ''
          let callerAvatarMeta = typeof meta.callerAvatarUrl === 'string' ? meta.callerAvatarUrl : ''
          const createdBy = typeof row?.created_by === 'string' ? row.created_by : ''
          let recipientAv = localAvatar
          callerAvatarMeta = (callerAvatarMeta || '').trim()
          const needsThread =
            (!callerAvatarMeta && !!createdBy) || (!recipientAv.trim() && !!user.id)

          if (needsThread) {
            const threadBundle = await loadThread()
            if (cancelled) return
            const participants = threadBundle.data?.chat_participants || []
            const users = participants.map((p) => p?.user).filter(Boolean) as NonNullable<
              (typeof participants)[0]['user']
            >[]

            if (!callerAvatarMeta && createdBy) {
              callerAvatarMeta = (users.find((u) => u.id === createdBy)?.avatar_url || '').trim()
            }
            if (!recipientAv.trim() && user.id) {
              recipientAv = (users.find((u) => u.id === user.id)?.avatar_url || '').trim()
            }
          }

          setCallDisplay({
            callerName: callerNameMeta || 'Unknown',
            recipientName: localName,
            callerAvatarUrl: callerAvatarMeta,
            recipientAvatarUrl: recipientAv,
          })
          return
        }

        const [{ session: row }, threadBundle] = await Promise.all([
          apiClient.get<{ session: Record<string, unknown> | null }>(
            `/api/chat/threads/${threadId}/call-sessions`,
            { call_id: callId }
          ),
          loadThread(),
        ])
        if (cancelled) return

        setStartedByMe(row?.created_by === user.id)
        const meta = parseSessionMetadata(row?.metadata)
        const sessionKey = readCallE2eeKey(meta)
        if (sessionKey) setE2eeKeyHint(sessionKey)
        const targetUserId = typeof meta.targetUserId === 'string' ? meta.targetUserId.trim() : ''
        const isGroupFromMeta = meta.isGroupCall === true

        const group = isGroupCallHint || isGroupFromMeta

        const t = threadBundle.data

        const participants = t?.chat_participants || []
        const users = participants.map((p) => p?.user).filter(Boolean) as NonNullable<
          (typeof participants)[0]['user']
        >[]
        const selfUser = users.find((u) => u.id === user.id)
        const localAvatarResolved = (
          localAvatar ||
          (selfUser?.avatar_url || '').trim() ||
          ''
        ).trim()

        if (group) {
          const groupLabel = (t?.name || t?.title || 'Group Call').toString()
          setCallDisplay({
            callerName: localName,
            recipientName: groupLabel,
            callerAvatarUrl: localAvatarResolved,
            recipientAvatarUrl: '',
          })
          return
        }

        let other = users.find((u) => u.id && u.id === targetUserId && u.id !== user.id)
        if (!other) {
          other = users.find((u) => u.id && u.id !== user.id)
        }

        const rName = other?.full_name || other?.username || 'Unknown'
        const rAvatar = (other?.avatar_url || '').trim()

        setCallDisplay({
          callerName: localName,
          recipientName: rName,
          callerAvatarUrl: localAvatarResolved,
          recipientAvatarUrl: rAvatar,
        })
      } catch {
        if (!cancelled) {
          setCallDisplay({
            callerName: isIncoming ? 'Unknown' : localName,
            recipientName: isIncoming ? localName : 'Unknown',
            callerAvatarUrl: isIncoming ? '' : localAvatar,
            recipientAvatarUrl: isIncoming ? localAvatar : '',
          })
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    threadId,
    callId,
    user?.id,
    authLoading,
    isIncoming,
    isGroupCallHint,
    currentUserName,
    localAvatarFromAuth,
  ])

  const handleCallEnd = () => {
    notifyParentCallEnded(threadId, callId || undefined)
    const endedUrl = new URL(
      buildCallUrl({
        roomId,
        callType,
        threadId,
        isGroupCall: isGroupCallHint,
        isIncoming,
        callerId: callQuery.callerId || undefined,
        callId: callId || undefined,
        call: false,
      }),
    )
    router.replace(`${endedUrl.pathname}${endedUrl.search}`)
    setTimeout(() => {
      closeCallWindowOrRedirect(threadId, router)
    }, 1500)
  }

  useEffect(() => {
    const onBeforeUnload = () => notifyParentCallEnded(threadId, callId || undefined)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [threadId, callId])

  // Cross-device accept: when the same user answers this incoming call on another
  // device (e.g. mobile), the "call accepted" push fans out to this device too
  // (the accepting device is skipped server-side via device_session_id). The SW
  // broadcasts CALL_STATUS:active and FCM foreground dispatches fcm-foreground-message.
  // We listen for that signal here and close this stale ringing window.
  useEffect(() => {
    if (!isIncoming || !threadId) return

    const matchesThisCall = (payloadThreadId?: string, payloadCallId?: string) => {
      const tid = (payloadThreadId || '').trim()
      if (!tid || tid !== threadId) return false
      const pcid = (payloadCallId || '').trim()
      if (callId && pcid) return pcid === callId
      return true
    }

    const terminateAnsweredElsewhere = (payloadThreadId?: string, payloadCallId?: string) => {
      if (acceptedLocallyRef.current || answeredElsewhere) return
      if (!matchesThisCall(payloadThreadId, payloadCallId)) return
      setAnsweredElsewhere(true)
      setTimeout(() => {
        closeCallWindowOrRedirect(threadId, router)
      }, 1500)
    }

    const terminateIncomingCall = (payloadThreadId?: string, payloadCallId?: string) => {
      if (acceptedLocallyRef.current || answeredElsewhere) return
      if (!matchesThisCall(payloadThreadId, payloadCallId)) return
      handleCallEnd()
    }

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const data = event.data
      if (!data || data.type !== 'CALL_STATUS') return
      if (data.status === 'active') {
        terminateAnsweredElsewhere(data.threadId, data.callId)
        return
      }
      if (data.status === 'ended') {
        terminateIncomingCall(data.threadId, data.callId)
      }
    }

    const handleFcmForeground = (event: Event) => {
      const detail = (event as CustomEvent<{ data?: Record<string, string> }>).detail
      const data = detail?.data
      if (!data || typeof data !== 'object') return
      const type = String(data.type || data.status || data.call_status || '').trim().toLowerCase()
      const last = String(data.last_signal || '').trim().toLowerCase()
      const tid = String(data.thread_id || data.threadId || data.chat_thread_id || '').trim()
      const cidRaw = data.call_id || data.callId || ''
      const cid = typeof cidRaw === 'string' ? cidRaw.trim() : ''

      if (type === 'active' || last === 'active') {
        terminateAnsweredElsewhere(tid, cid)
        return
      }
      if (
        type === 'declined' ||
        last === 'declined' ||
        type === 'missed' ||
        last === 'missed' ||
        type === 'ended' ||
        last === 'ended'
      ) {
        terminateIncomingCall(tid, cid)
      }
    }

    // The modal posts CALL_STATUS:active to this same window the instant Accept is
    // tapped here. Use it to mark a local accept so the cross-device path never
    // terminates the device that actually answered.
    const handleWindowMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      const data = event.data
      if (!data || data.type !== 'CALL_STATUS' || data.status !== 'active') return
      if (matchesThisCall(data.threadId, data.callId)) {
        acceptedLocallyRef.current = true
      }
    }

    if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage)
    }
    window.addEventListener('message', handleWindowMessage)
    window.addEventListener('fcm-foreground-message', handleFcmForeground)

    return () => {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage)
      }
      window.removeEventListener('message', handleWindowMessage)
      window.removeEventListener('fcm-foreground-message', handleFcmForeground)
    }
  }, [isIncoming, threadId, callId, answeredElsewhere, handleCallEnd, router])

  const showCallUi = callDisplay !== null && !authLoading && user?.id

  if (answeredElsewhere) {
    return (
      <div className="w-full h-screen bg-black overflow-hidden">
        <div className="flex flex-col items-center justify-center h-full text-white gap-2 px-4 text-center">
          <p className="text-base sm:text-lg font-medium">Answered on another device</p>
          <p className="text-sm text-white/70">This call was picked up elsewhere.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full h-screen bg-black overflow-hidden">
      {isOpen ? (
        showCallUi ? (
          <CallModal
            isOpen={true}
            onClose={handleCallEnd}
            callType={callType}
            callerName={callDisplay.callerName}
            recipientName={callDisplay.recipientName}
            callerAvatarUrl={callDisplay.callerAvatarUrl}
            recipientAvatarUrl={callDisplay.recipientAvatarUrl}
            isGroupCallHint={isGroupCallHint}
            isIncoming={isIncoming}
            onAccept={() => {
              acceptedLocallyRef.current = true
            }}
            onReject={handleCallEnd}
            onCallEnd={handleCallEnd}
            threadId={threadId}
            currentUserId={user?.id}
            roomIdHint={roomId}
            tokenHint={joinTokenHint}
            callIdHint={callId}
            startedByMe={startedByMe}
            mediaProviderHint={mediaProviderHint}
            wsUrlHint={wsUrlHint}
            e2eeKeyHint={e2eeKeyHint}
            e2eeSealedHint={e2eeSealedHint}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-white gap-3 px-4 text-center">
            <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            <p className="text-sm text-white/80">
              {!user?.id && !authLoading ? 'Sign in to join this call.' : 'Loading call…'}
            </p>
          </div>
        )
      ) : (
        <div className="flex items-center justify-center h-full text-white text-sm sm:text-base md:text-lg px-4 text-center">
          Call ended
        </div>
      )}
    </div>
  )
}
