'use client'

import React, { useEffect, useRef } from 'react'
import { Globe } from '@/shared/icons'
import {
  MESSAGE_TRANSLATION_LANGUAGES,
  type MessageTranslationLanguageCode,
} from '@/features/chat/constants/messageTranslationLanguages'

interface ChatTranslationMenuProps {
  value: MessageTranslationLanguageCode
  onChange: (language: MessageTranslationLanguageCode) => void
  disabled?: boolean
}

export default function ChatTranslationMenu({
  value,
  onChange,
  disabled = false,
}: ChatTranslationMenuProps) {
  const [open, setOpen] = React.useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const root = rootRef.current
      if (root && event.target instanceof Node && root.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((prev) => !prev)
        }}
        className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
          value !== 'off'
            ? 'text-content hover:bg-surface-hover'
            : ' text-content-tertiary transition duration-200 hover:bg-surface-hover hover:text-content dark:text-content-secondary'
        } disabled:cursor-not-allowed disabled:opacity-40`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Translate into another language"
        title="Translate messages"
      >
        <Globe className="h-5 w-5" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 max-h-72 w-56 overflow-y-auto rounded-2xl border border-border/70 bg-surface-elevated py-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]"
        >
          <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-content-tertiary">
            Translate into…
          </p>
          {MESSAGE_TRANSLATION_LANGUAGES.map((language) => {
            const selected = value === language.code
            return (
              <button
                key={language.code}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onChange(language.code)
                  setOpen(false)
                }}
                className={`w-full px-3 py-1.5 text-left text-sm transition hover:bg-surface-hover ${
                  selected ? 'font-medium text-content' : 'text-content'
                }`}
              >
                {language.label}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
