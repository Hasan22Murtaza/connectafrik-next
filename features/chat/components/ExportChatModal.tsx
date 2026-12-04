'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { Download, X } from '@/shared/icons'

interface ExportChatModalProps {
  isOpen: boolean
  exporting?: boolean
  onClose: () => void
  onExport: (includeMedia: boolean) => void | Promise<void>
}

export function ExportChatModal({
  isOpen,
  exporting = false,
  onClose,
  onExport,
}: ExportChatModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState<'with' | 'without' | null>(null)
  const busy = exporting || pending !== null

  useEffect(() => {
    if (!isOpen) return
    setPending(null)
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

  const run = async (mode: 'with' | 'without') => {
    if (busy) return
    setPending(mode)
    try {
      await onExport(mode === 'with')
    } finally {
      setPending(null)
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
        className="w-full max-w-[22rem] overflow-hidden rounded-t-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.18)] outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-4 pb-2 pt-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
            <Download className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-[17px] font-semibold leading-tight text-content">
              Save chat history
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
          Export uses messages already decrypted on this device. Encryption keys are never
          included. Media links expire according to storage policy.
        </p>

        <div className="mx-4 mb-5 overflow-hidden rounded-xl border border-border bg-surface">
          <button
            type="button"
            disabled={busy}
            onClick={() => void run('without')}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-[15px] text-content transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>Without media</span>
            {pending === 'without' ? (
              <span className="text-xs text-content-tertiary">Exporting…</span>
            ) : null}
          </button>
          <div className="border-t border-border" role="separator" />
          <button
            type="button"
            disabled={busy}
            onClick={() => void run('with')}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-[15px] text-content transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>Include media</span>
            {pending === 'with' ? (
              <span className="text-xs text-content-tertiary">Exporting…</span>
            ) : null}
          </button>
        </div>
      </div>
    </div>
  )
}
