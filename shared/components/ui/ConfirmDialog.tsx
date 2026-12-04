'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Portal from '@/shared/components/ui/Portal'

export type ConfirmDialogOptions = {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'primary'
}

type ConfirmDialogProps = ConfirmDialogOptions & {
  open: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  if (!open) return null

  const confirmClass =
    variant === 'danger'
      ? 'inline-flex min-h-10 items-center justify-center rounded-xl bg-red-600 px-4 py-2.5 text-[14px] font-semibold text-white transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 active:scale-[0.99]'
      : 'inline-flex min-h-10 items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-[14px] font-semibold text-white transition hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/50 active:scale-[0.99]'

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[10050] flex items-end justify-center bg-black/45 p-0 backdrop-blur-[3px] animate-[chatFadeIn_160ms_ease-out] sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={onCancel}
      >
        <div
          className="mx-0 w-full max-w-md overflow-hidden rounded-t-[1.25rem] bg-surface p-5 shadow-[0_20px_56px_rgba(11,20,26,0.22)] ring-1 ring-black/[0.04] animate-[chatSheetIn_240ms_cubic-bezier(0.22,1,0.36,1)] dark:ring-white/[0.06] sm:mx-4 sm:rounded-2xl sm:p-6"
          onClick={(event) => event.stopPropagation()}
        >
          <h3
            id="confirm-dialog-title"
            className="text-[17px] font-semibold tracking-tight text-content"
          >
            {title}
          </h3>
          <p className="mt-2 text-[14px] leading-relaxed text-content-secondary">
            {message}
          </p>
          <div className="mt-6 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2.5 text-[14px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/30"
            >
              {cancelLabel}
            </button>
            <button type="button" onClick={onConfirm} className={confirmClass}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  )
}

type ConfirmState = ConfirmDialogOptions & { open: boolean }

export function useConfirmDialog() {
  const resolverRef = useRef<((value: boolean) => void) | null>(null)
  const [state, setState] = useState<ConfirmState>({
    open: false,
    title: '',
    message: '',
  })

  const close = useCallback((result: boolean) => {
    resolverRef.current?.(result)
    resolverRef.current = null
    setState((current) => ({ ...current, open: false }))
  }, [])

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    resolverRef.current?.(false)
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve
      setState({ ...options, open: true })
    })
  }, [])

  const handleConfirm = useCallback(() => close(true), [close])
  const handleCancel = useCallback(() => close(false), [close])

  const dialog = (
    <ConfirmDialog
      open={state.open}
      title={state.title}
      message={state.message}
      confirmLabel={state.confirmLabel}
      cancelLabel={state.cancelLabel}
      variant={state.variant}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
    />
  )

  return { confirm, dialog }
}
