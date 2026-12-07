'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import {
  isScheduledCallDue,
  isScheduledCallJoinWindow,
  isScheduledCallUpcoming,
  parseScheduledAtMs,
  SCHEDULED_CALL_JOIN_EARLY_MS,
} from '@/lib/chat/scheduledCallTiming'
import type { ScheduledCallRow } from '@/features/chat/components/ViewScheduleModal'

function normalizeCalls(raw: unknown): ScheduledCallRow[] {
  if (Array.isArray(raw)) return raw as ScheduledCallRow[]
  if (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)) {
    return (raw as { data: ScheduledCallRow[] }).data
  }
  return []
}

/**
 * Tracks the next scheduled call for a thread and whether Join should be available
 * (WhatsApp-style: open shortly before start, due at scheduled_at).
 */
export function useUpcomingScheduledCall(threadId: string | null | undefined) {
  const [calls, setCalls] = useState<ScheduledCallRow[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [loading, setLoading] = useState(false)
  const dueToastShownRef = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    if (!threadId) {
      setCalls([])
      return
    }
    setLoading(true)
    try {
      const res = await apiClient.get<{ data: ScheduledCallRow[] } | ScheduledCallRow[]>(
        `/api/chat/threads/${threadId}/scheduled-calls`,
        undefined,
        { bypassCache: true }
      )
      setCalls(normalizeCalls(res))
    } catch {
      setCalls([])
    } finally {
      setLoading(false)
    }
  }, [threadId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const nextCall = useMemo(() => {
    const upcoming = calls
      .filter((c) => isScheduledCallUpcoming(c.scheduled_at, c.status, now))
      .sort(
        (a, b) =>
          (parseScheduledAtMs(a.scheduled_at) || 0) -
          (parseScheduledAtMs(b.scheduled_at) || 0)
      )
    return upcoming[0] || null
  }, [calls, now])

  const canJoinScheduled = Boolean(
    nextCall && isScheduledCallJoinWindow(nextCall.scheduled_at, nextCall.status, now)
  )
  const isDue = Boolean(
    nextCall && isScheduledCallDue(nextCall.scheduled_at, nextCall.status, now)
  )

  // Tick while a call is near / inside the join window so Join flips on at the right second.
  useEffect(() => {
    if (!nextCall) return
    const startMs = parseScheduledAtMs(nextCall.scheduled_at)
    if (startMs == null) return
    const earlyAt = startMs - SCHEDULED_CALL_JOIN_EARLY_MS
    const lateAt = startMs + 2 * 60 * 60_000
    if (now > lateAt) return

    const delayUntilEarly = earlyAt - Date.now()
    let intervalId: ReturnType<typeof setInterval> | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null

    const startTicking = () => {
      setNow(Date.now())
      intervalId = setInterval(() => setNow(Date.now()), 1000)
    }

    if (delayUntilEarly <= 0) {
      startTicking()
    } else {
      timeoutId = setTimeout(startTicking, Math.min(delayUntilEarly, 60_000))
      // Re-check at least every minute before the window opens
      intervalId = setInterval(() => {
        const t = Date.now()
        setNow(t)
        if (t >= earlyAt) {
          if (intervalId) clearInterval(intervalId)
          startTicking()
        }
      }, 30_000)
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId)
      if (intervalId) clearInterval(intervalId)
    }
  }, [nextCall?.id, nextCall?.scheduled_at])

  const markCompleted = useCallback(
    async (scheduledCallId: string) => {
      if (!threadId || !scheduledCallId) return
      try {
        await apiClient.patch(`/api/chat/threads/${threadId}/scheduled-calls`, {
          id: scheduledCallId,
          status: 'completed',
        })
        setCalls((prev) =>
          prev.map((c) =>
            c.id === scheduledCallId ? { ...c, status: 'completed' } : c
          )
        )
      } catch {
        /* non-blocking */
      }
    },
    [threadId]
  )

  return {
    loading,
    calls,
    nextCall,
    canJoinScheduled,
    isDue,
    refresh,
    markCompleted,
    dueToastShownRef,
  }
}
