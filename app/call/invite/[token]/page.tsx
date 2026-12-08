'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { apiClient } from '@/lib/api-client'
import { useProductionChat } from '@/contexts/ProductionChatContext'
import { Loader2 } from '@/shared/icons'

export default function CallInvitePage() {
  const params = useParams<{ token: string }>()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { startCall, openThread } = useProductionChat()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const token = params?.token
      if (!token) {
        setError('Invalid invitation')
        return
      }
      try {
        const res = await apiClient.get<{
          data: { thread_id: string; call_type: 'audio' | 'video' }
        }>(`/api/chat/call-invites/${encodeURIComponent(token)}`)
        if (cancelled) return
        const threadId = res.data.thread_id
        const callType =
          res.data.call_type === 'video' || searchParams.get('callType') === 'video'
            ? 'video'
            : 'audio'
        openThread(threadId)
        await startCall(threadId, callType, undefined, undefined, undefined, {
          forceGroupCall: true,
        })
        router.replace(`/chat/${encodeURIComponent(threadId)}`)
      } catch (e: unknown) {
        if (cancelled) return
        const msg =
          e && typeof e === 'object' && 'message' in e
            ? String((e as { message: string }).message)
            : 'Could not join this call invitation'
        setError(msg)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [params?.token, openThread, router, searchParams, startCall])

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
      {error ? (
        <>
          <p className="text-base font-medium text-content">{error}</p>
          <button
            type="button"
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white"
            onClick={() => router.push('/chat')}
          >
            Back to chats
          </button>
        </>
      ) : (
        <>
          <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
          <p className="text-sm text-content-secondary">Joining call…</p>
        </>
      )}
    </div>
  )
}
