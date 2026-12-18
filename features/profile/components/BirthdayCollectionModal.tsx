'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import Portal from '@/shared/components/ui/Portal'
import { Calendar, X } from '@/shared/icons'
import { meetsSignupMinAge, SIGNUP_AGE_ERROR } from '@/lib/family/age'

type BirthdayCollectionModalProps = {
  open: boolean
  submitting?: boolean
  error?: string | null
  onClose?: () => void
  onSubmit: (birthday: string) => void | Promise<void>
}

function isValidPastBirthday(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return false
  const [year, month, day] = value.split('-').map(Number)
  if (
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day
  ) {
    return false
  }
  const today = new Date()
  today.setHours(23, 59, 59, 999)
  return date <= today
}

export default function BirthdayCollectionModal({
  open,
  submitting = false,
  error = null,
  onClose,
  onSubmit,
}: BirthdayCollectionModalProps) {
  const titleId = useId()
  const descriptionId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [birthday, setBirthday] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const maxBirthday = new Date().toISOString().split('T')[0]
  const canSubmit = isValidPastBirthday(birthday) && !submitting
  const displayError = localError || error

  const openDatePicker = () => {
    const input = inputRef.current
    if (!input || submitting) return
    input.focus()
    try {
      // Opens the native calendar UI (Chrome/Edge/Safari); ignored where unsupported.
      input.showPicker?.()
    } catch {
      // showPicker can throw if not triggered by a user gesture; focus still helps.
    }
  }

  useEffect(() => {
    if (!open) {
      setBirthday('')
      setLocalError(null)
      return
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onClose && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose, submitting])

  if (!open) return null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setLocalError(null)
    if (!isValidPastBirthday(birthday)) {
      setLocalError('Enter a valid birthdate.')
      return
    }
    if (!meetsSignupMinAge(birthday)) {
      setLocalError(SIGNUP_AGE_ERROR)
      return
    }
    await onSubmit(birthday)
  }

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[10055] flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-onboarding-block="true"
      >
        <div className="relative w-full max-w-[420px] overflow-hidden rounded-[28px] border border-border bg-surface px-6 pb-7 pt-8 shadow-dropdown sm:px-8">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-content-secondary transition-colors hover:bg-surface-secondary hover:text-content disabled:opacity-50"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}

          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center text-[40px] leading-none" aria-hidden>
            🎂
          </div>

          <h2
            id={titleId}
            className="text-center text-[26px] font-bold leading-tight tracking-tight text-content"
          >
            Enter your birthdate
          </h2>

          <p
            id={descriptionId}
            className="mt-3 text-center text-[15px] leading-6 text-content-secondary"
          >
            To help keep CribsTalk safe, we now require your birthdate. Your birthdate also helps us
            provide more personalized recommendations. We won&apos;t share this information without
            your permission and it won&apos;t be visible on your profile.
          </p>

          <form onSubmit={handleSubmit} className="mt-6">
            <label htmlFor="birthday-collection-input" className="sr-only">
              Birthdate
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id="birthday-collection-input"
                type="date"
                value={birthday}
                max={maxBirthday}
                onChange={(event) => {
                  setBirthday(event.target.value)
                  setLocalError(null)
                }}
                onClick={openDatePicker}
                disabled={submitting}
                className="w-full min-h-12 cursor-pointer appearance-none rounded-full border border-border bg-surface px-5 pr-12 text-[15px] text-content placeholder:text-content-tertiary transition-[border-color,box-shadow] duration-200 focus:border-primary focus:outline-none focus:shadow-[0_0_0_3px_var(--interactive-focus-ring)] disabled:cursor-not-allowed disabled:opacity-60 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                aria-invalid={Boolean(displayError)}
              />
              <button
                type="button"
                onClick={openDatePicker}
                disabled={submitting}
                className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-content-tertiary transition-colors hover:bg-surface-secondary hover:text-content disabled:opacity-50"
                aria-label="Open date picker"
                tabIndex={-1}
              >
                <Calendar className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <p className="mt-2.5 text-center text-[13px] leading-5 text-content-tertiary">
              Use your own birthday, even if this is a business account
            </p>

            {displayError ? (
              <p className="mt-3 text-center text-sm text-red-600" role="alert">
                {displayError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!canSubmit}
              className={`mt-5 inline-flex w-full min-h-12 items-center justify-center rounded-full px-5 text-[16px] font-semibold transition-colors ${
                canSubmit
                  ? 'bg-primary text-white hover:bg-primary-600'
                  : 'cursor-not-allowed bg-surface-secondary text-content-secondary'
              }`}
            >
              {submitting ? 'Saving…' : 'Add birthdate'}
            </button>
          </form>
        </div>
      </div>
    </Portal>
  )
}
