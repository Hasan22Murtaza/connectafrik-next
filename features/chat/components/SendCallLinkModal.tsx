'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { apiClient } from '@/lib/api-client'
import { Link2, X } from '@/shared/icons'

interface SendCallLinkModalProps {
  isOpen: boolean
  threadId: string
  onClose: () => void
  onSendInChat?: (url: string, callType: 'audio' | 'video') => void | Promise<void>
}

export function SendCallLinkModal({
  isOpen,
  threadId,
  onClose,
  onSendInChat,
}: SendCallLinkModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [callType, setCallType] = useState<'audio' | 'video'>('audio')
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setUrl(null)
    setCallType('audio')
    setBusy(false)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus()
    })
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = prev
    }
  }, [isOpen])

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

  const createLink = async () => {
    if (busy) return
    setBusy(true)
    try {
      const res = await apiClient.post<{
        data: { url: string; call_type: 'audio' | 'video'; expires_at: string }
      }>(`/api/chat/threads/${threadId}/call-link`, {
        call_type: callType,
        expires_in_hours: 24,
      })
      setUrl(res.data.url)
      toast.success('Call link created')
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: string }).message)
          : 'Could not create call link'
      toast.error(msg)
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied')
    } catch {
      toast.error('Could not copy link')
    }
  }

  const shareLink = async () => {
    if (!url) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'CribsTalk call',
          text: 'Join my CribsTalk call',
          url,
        })
        return
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name: string }).name === 'AbortError'
        ) {
          return
        }
      }
    }
    await copyLink()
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
        className="w-full max-w-[22rem] overflow-hidden rounded-t-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.18)] outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-4 pb-2 pt-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
            <Link2 className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-[17px] font-semibold leading-tight text-content">
              Send call link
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
          Create a secure invitation. Only chat participants can join, and the link expires in 24
          hours.
        </p>

        <div className="space-y-4 px-4 pb-5">
          <div
            className="flex gap-1 rounded-xl bg-surface-secondary p-1"
            role="group"
            aria-label="Call type"
          >
            {(['audio', 'video'] as const).map((t) => (
              <button
                key={t}
                type="button"
                disabled={busy || Boolean(url)}
                onClick={() => setCallType(t)}
                className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium capitalize transition disabled:opacity-50 ${
                  callType === t
                    ? 'bg-surface text-content shadow-sm'
                    : 'text-content-secondary hover:text-content'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {!url ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void createLink()}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? 'Generating…' : 'Generate link'}
            </button>
          ) : (
            <div className="space-y-3">
              <p className="break-all rounded-xl bg-surface-secondary px-3.5 py-3 text-[12px] leading-relaxed text-content-secondary">
                {url}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 py-2.5 text-[15px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => void shareLink()}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 py-2.5 text-[15px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content"
                >
                  Share
                </button>
              </div>
              {onSendInChat ? (
                <button
                  type="button"
                  onClick={() => void onSendInChat(url, callType)}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-primary-700"
                >
                  Send in chat
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
