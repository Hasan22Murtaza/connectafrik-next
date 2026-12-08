'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Calendar, X } from '@/shared/icons'

export type ScheduleCallDraft = {
  call_type: 'audio' | 'video'
  scheduled_at: string
  timezone: string
  title?: string
}

interface ScheduleCallModalProps {
  isOpen: boolean
  saving?: boolean
  defaultCallType?: 'audio' | 'video'
  /** When set, modal opens in edit mode prefilled from this call */
  editCall?: {
    id: string
    call_type?: string | null
    scheduled_at: string
    timezone?: string | null
    title?: string | null
  } | null
  onClose: () => void
  onSchedule: (input: ScheduleCallDraft) => void | Promise<void>
  onUpdate?: (
    id: string,
    input: ScheduleCallDraft
  ) => void | Promise<void>
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function splitLocal(date: Date) {
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  }
}

function formatPreview(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr) return null
  const parsed = new Date(`${dateStr}T${timeStr}`)
  if (!Number.isFinite(parsed.getTime())) return null
  return parsed.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function ScheduleCallModal({
  isOpen,
  saving = false,
  defaultCallType = 'audio',
  editCall = null,
  onClose,
  onSchedule,
  onUpdate,
}: ScheduleCallModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const isEditing = Boolean(editCall?.id)
  const timezone = useMemo(
    () =>
      (editCall?.timezone && editCall.timezone.trim()) ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      'UTC',
    [isOpen, editCall?.timezone]
  )
  const minParts = useMemo(
    () => splitLocal(new Date(Date.now() + 5 * 60_000)),
    [isOpen]
  )

  const [callType, setCallType] = useState<'audio' | 'video'>(defaultCallType)
  const [datePart, setDatePart] = useState(minParts.date)
  const [timePart, setTimePart] = useState(minParts.time)
  const [title, setTitle] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    if (editCall?.scheduled_at) {
      const parsed = new Date(editCall.scheduled_at)
      const next = Number.isFinite(parsed.getTime())
        ? splitLocal(parsed)
        : splitLocal(new Date(Date.now() + 60 * 60_000))
      setCallType(editCall.call_type === 'video' ? 'video' : 'audio')
      setDatePart(next.date)
      setTimePart(next.time)
      setTitle(editCall.title?.trim() || '')
    } else {
      const next = splitLocal(new Date(Date.now() + 60 * 60_000))
      setCallType(defaultCallType)
      setDatePart(next.date)
      setTimePart(next.time)
      setTitle('')
    }
    setSubmitting(false)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus()
    })
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = prev
    }
  }, [isOpen, defaultCallType, editCall])

  const busy = saving || submitting
  const preview = formatPreview(datePart, timePart)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, busy, onClose])

  if (!isOpen) return null

  const submit = async () => {
    if (busy) return
    const parsed = new Date(`${datePart}T${timePart}`)
    if (!Number.isFinite(parsed.getTime()) || parsed.getTime() < Date.now()) {
      return
    }
    setSubmitting(true)
    try {
      const payload: ScheduleCallDraft = {
        call_type: callType,
        scheduled_at: parsed.toISOString(),
        timezone,
        title: title.trim() || undefined,
      }
      if (isEditing && editCall?.id && onUpdate) {
        await onUpdate(editCall.id, payload)
      } else {
        await onSchedule(payload)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        e.stopPropagation()
        if (!busy && e.target === e.currentTarget) onClose()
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
        <div className="flex items-start gap-3 px-4 pb-2 pt-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
            <Calendar className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-[17px] font-semibold leading-tight text-content">
              {isEditing ? 'Edit event' : 'Schedule call'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-full p-1.5 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-40"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="px-4 pb-4 text-[13px] leading-relaxed text-content-secondary">
          {isEditing
            ? 'Update the time or details for this scheduled call.'
            : 'Choose how you’ll connect, then set the moment.'}
        </p>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Call type">
            {(
              [
                { value: 'audio' as const, label: 'Audio', hint: 'Voice only' },
                { value: 'video' as const, label: 'Video', hint: 'Face to face' },
              ] as const
            ).map((option) => {
              const active = callType === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={busy}
                  onClick={() => setCallType(option.value)}
                  className={`rounded-xl border px-3 py-3 text-left transition disabled:opacity-50 ${
                    active
                      ? 'border-primary-400 bg-primary-50 text-content dark:bg-primary-500/15'
                      : 'border-border bg-surface hover:bg-surface-hover'
                  }`}
                >
                  <span className="block text-[15px] font-semibold">{option.label}</span>
                  <span className="mt-0.5 block text-[11px] text-content-tertiary">
                    {option.hint}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="overflow-hidden rounded-xl border border-border">
            <div className="border-b border-border bg-surface-secondary px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-content-tertiary">
                When
              </p>
              <p className="mt-1 text-[15px] font-medium text-content">
                {preview || 'Select a date and time'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 p-4">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-content-secondary">
                  Date
                </span>
                <input
                  type="date"
                  min={minParts.date}
                  value={datePart}
                  onChange={(e) => setDatePart(e.target.value)}
                  disabled={busy}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-content outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-content-secondary">
                  Time
                </span>
                <input
                  type="time"
                  value={timePart}
                  onChange={(e) => setTimePart(e.target.value)}
                  disabled={busy}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-content outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                />
              </label>
            </div>
            <p className="border-t border-border px-4 py-2.5 text-[11px] text-content-tertiary">
              Local timezone · {timezone.replace(/_/g, ' ')}
            </p>
          </div>

          <label className="block">
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-medium text-content-secondary">Title</span>
              <span className="text-[11px] text-content-tertiary">Optional</span>
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              disabled={busy}
              placeholder="Family catch-up"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-content outline-none placeholder:text-content-tertiary focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
            />
          </label>
        </div>

        <div className="border-t border-border px-4 py-3">
          {preview ? (
            <p className="mb-2 text-center text-[12px] text-content-tertiary">
              {callType === 'video' ? 'Video' : 'Audio'} · {preview}
            </p>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy
              ? isEditing
                ? 'Saving…'
                : 'Scheduling…'
              : isEditing
                ? 'Save changes'
                : 'Schedule call'}
          </button>
        </div>
      </div>
    </div>
  )
}
