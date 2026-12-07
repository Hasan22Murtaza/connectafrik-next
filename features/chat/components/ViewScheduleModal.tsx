'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { apiClient } from '@/lib/api-client'
import { formatScheduledCallWhen } from '@/lib/chat/scheduledCallMessages'
import {
  isScheduledCallEnded,
  isScheduledCallJoinWindow,
  isScheduledCallUpcoming,
} from '@/lib/chat/scheduledCallTiming'
import { Bell, Calendar, Loader2, Pencil, Video, X } from '@/shared/icons'

export type ScheduledCallRow = {
  id: string
  thread_id: string
  created_by: string
  call_type: 'audio' | 'video' | string
  title: string | null
  scheduled_at: string
  timezone: string | null
  status: string
  participant_ids?: string[] | null
}

interface ViewScheduleModalProps {
  isOpen: boolean
  threadId: string
  currentUserId?: string | null
  /** Prefer this scheduled call when opening from a chat card */
  focusScheduledCallId?: string | null
  canJoinActiveCall?: boolean
  onClose: () => void
  onJoin: (call: ScheduledCallRow) => void | Promise<void>
  onEdit?: (call: ScheduledCallRow) => void
}

export function ViewScheduleModal({
  isOpen,
  threadId,
  currentUserId,
  focusScheduledCallId = null,
  canJoinActiveCall = false,
  onClose,
  onJoin,
  onEdit,
}: ViewScheduleModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(false)
  const [calls, setCalls] = useState<ScheduledCallRow[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!isOpen) return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [isOpen])

  const load = useCallback(async () => {
    if (!threadId) return
    setLoading(true)
    try {
      const res = await apiClient.get<{ data: ScheduledCallRow[] } | ScheduledCallRow[]>(
        `/api/chat/threads/${threadId}/scheduled-calls`,
        undefined,
        { bypassCache: true }
      )
      const rows = Array.isArray(res)
        ? res
        : Array.isArray((res as { data?: ScheduledCallRow[] }).data)
          ? (res as { data: ScheduledCallRow[] }).data
          : []
      setCalls(rows)
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: string }).message)
          : 'Could not load schedule'
      toast.error(msg)
      setCalls([])
    } finally {
      setLoading(false)
    }
  }, [threadId])

  useEffect(() => {
    if (!isOpen) return
    void load()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus()
    })
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = prev
    }
  }, [isOpen, load])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  const upcoming = useMemo(
    () =>
      calls
        .filter((c) => isScheduledCallUpcoming(c.scheduled_at, c.status, now))
        .sort(
          (a, b) =>
            Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at)
        ),
    [calls, now]
  )

  useEffect(() => {
    if (!isOpen) {
      setSelectedId(null)
      return
    }
    if (focusScheduledCallId) {
      setSelectedId(focusScheduledCallId)
      return
    }
    if (upcoming[0]?.id) {
      setSelectedId(upcoming[0].id)
    } else if (calls[0]?.id) {
      setSelectedId(calls[0].id)
    }
  }, [isOpen, focusScheduledCallId, upcoming, calls])

  const selected =
    calls.find((c) => c.id === selectedId) ||
    upcoming[0] ||
    calls[0] ||
    null

  if (!isOpen) return null

  const callTypeLabel =
    selected?.call_type === 'video' ? 'Video call' : 'Voice call'
  const whenLabel = selected
    ? formatScheduledCallWhen(selected.scheduled_at, selected.timezone)
    : null
  const ended = selected
    ? isScheduledCallEnded(selected.scheduled_at, selected.status, now)
    : false
  const canJoin =
    !!selected &&
    !ended &&
    (canJoinActiveCall ||
      isScheduledCallJoinWindow(selected.scheduled_at, selected.status, now))
  const isOrganizer =
    !!selected && !!currentUserId && selected.created_by === currentUserId
  const title =
    selected?.title?.trim() ||
    (selected?.call_type === 'video' ? 'Scheduled video call' : 'Scheduled voice call')

  const handleJoin = async () => {
    if (joining || !canJoin || !selected) return
    setJoining(true)
    try {
      await onJoin(selected)
      onClose()
    } finally {
      setJoining(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[min(92dvh,40rem)] w-full max-w-[22rem] flex-col overflow-hidden rounded-t-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.18)] outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
          <h2 id={titleId} className="flex-1 text-[17px] font-semibold text-content">
            Event
          </h2>
          {isOrganizer && selected && onEdit && !ended ? (
            <button
              type="button"
              onClick={() => onEdit(selected)}
              className="rounded-full p-1.5 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content"
              aria-label="Edit event"
            >
              <Pencil className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-4 py-16 text-content-secondary">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading schedule…</span>
            </div>
          ) : !selected ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
                <Calendar className="h-6 w-6" aria-hidden />
              </div>
              <p className="text-[15px] font-semibold text-content">No scheduled calls</p>
              <p className="mt-1 text-[13px] text-content-secondary">
                Use Schedule call to plan the next one.
              </p>
            </div>
          ) : (
            <div className="px-4 pb-4 pt-5">
              <h3 className="text-[22px] font-semibold leading-tight text-content">{title}</h3>

              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-content-secondary">
                    <Calendar className="h-4 w-4" aria-hidden />
                  </div>
                  <div className="min-w-0 pt-1">
                    <p className="text-[15px] font-medium text-content">{whenLabel}</p>
                    {ended ? (
                      <p className="mt-1 text-[13px] text-content-tertiary">Event has ended</p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-content-secondary">
                    <Video className="h-4 w-4" aria-hidden />
                  </div>
                  <div className="flex min-w-0 flex-1 items-start justify-between gap-2 pt-1">
                    <div>
                      <p className="text-[15px] font-medium text-content">{callTypeLabel}</p>
                      <p className="mt-0.5 text-[13px] text-content-secondary">
                        {selected.call_type === 'video' ? 'Video' : 'Audio'} · scheduled
                      </p>
                    </div>
                    {canJoin ? (
                      <button
                        type="button"
                        disabled={joining}
                        onClick={() => void handleJoin()}
                        className="shrink-0 rounded-full bg-primary-600 px-4 py-1.5 text-[13px] font-semibold text-white transition hover:bg-primary-700 disabled:opacity-50"
                      >
                        {joining ? 'Joining…' : 'Join'}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-content-secondary">
                    <Bell className="h-4 w-4" aria-hidden />
                  </div>
                  <div className="min-w-0 pt-1">
                    <p className="text-[15px] font-medium text-content">Reminder</p>
                    <p className="mt-0.5 text-[13px] text-content-secondary">
                      15 minutes before
                    </p>
                  </div>
                </div>
              </div>

              {upcoming.length > 1 ? (
                <div className="mt-6 border-t border-border pt-4">
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-content-tertiary">
                    Upcoming
                  </p>
                  <ul className="space-y-1">
                    {upcoming.map((call) => {
                      const active = call.id === selected.id
                      return (
                        <li key={call.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedId(call.id)}
                            className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                              active
                                ? 'bg-primary-50 dark:bg-primary-500/15'
                                : 'hover:bg-surface-hover'
                            }`}
                          >
                            <p className="truncate text-[14px] font-medium text-content">
                              {call.title?.trim() ||
                                (call.call_type === 'video'
                                  ? 'Video call'
                                  : 'Voice call')}
                            </p>
                            <p className="mt-0.5 text-[12px] text-content-secondary">
                              {formatScheduledCallWhen(call.scheduled_at, call.timezone)}
                            </p>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {selected && canJoin ? (
          <div className="border-t border-border px-4 py-3">
            <button
              type="button"
              disabled={joining}
              onClick={() => void handleJoin()}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {joining ? 'Joining…' : 'Join'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
