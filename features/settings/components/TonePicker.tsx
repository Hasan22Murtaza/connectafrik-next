'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Pause, Play } from '@/shared/icons'
import { SOUND_TONES, type SoundTone, type SoundToneId } from '../sounds/soundCatalog'
import { previewTone, stopPreviewTone } from '../sounds/messageToneService'

type TonePickerProps = {
  label: string
  description: string
  value: SoundToneId
  onChange: (id: SoundToneId) => void
  /** Use looping call clip for preview; otherwise the short message clip. */
  previewMode?: 'call' | 'message'
}

type MenuPosition = {
  top: number
  left: number
  width: number
  maxHeight: number
  openUp: boolean
}

function previewUrlFor(tone: SoundTone, mode: 'call' | 'message') {
  return mode === 'call' ? tone.callUrl : tone.messageUrl
}

function measureMenuPosition(trigger: HTMLElement): MenuPosition {
  const rect = trigger.getBoundingClientRect()
  const gap = 8
  const viewportPadding = 12
  const estimatedMenuHeight = Math.min(288, SOUND_TONES.length * 44 + 8)
  const spaceBelow = window.innerHeight - rect.bottom - gap - viewportPadding
  const spaceAbove = rect.top - gap - viewportPadding
  const openUp = spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow
  const maxHeight = Math.max(120, Math.min(288, openUp ? spaceAbove : spaceBelow))

  return {
    top: openUp ? rect.top - gap : rect.bottom + gap,
    left: rect.left,
    width: rect.width,
    maxHeight,
    openUp,
  }
}

export function TonePicker({
  label,
  description,
  value,
  onChange,
  previewMode = 'message',
}: TonePickerProps) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null)
  const [portalReady, setPortalReady] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)

  const selected = SOUND_TONES.find((tone) => tone.id === value) ?? SOUND_TONES[0]

  const clearPreview = () => {
    stopRef.current?.()
    stopRef.current = null
    stopPreviewTone()
    setPlaying(false)
  }

  useEffect(() => {
    setPortalReady(true)
    return () => clearPreview()
  }, [])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setMenuPos(null)
      return
    }

    const update = () => {
      if (!triggerRef.current) return
      setMenuPos(measureMenuPosition(triggerRef.current))
    }

    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const handlePreview = async () => {
    if (playing) {
      clearPreview()
      return
    }
    clearPreview()
    setPlaying(true)
    const handle = await previewTone(previewUrlFor(selected, previewMode), {
      loop: previewMode === 'call',
      volume: previewMode === 'call' ? 0.65 : 0.75,
      onEnded: () => {
        stopRef.current = null
        setPlaying(false)
      },
    })
    stopRef.current = () => {
      handle.stop()
      setPlaying(false)
    }
  }

  const handleSelect = (id: SoundToneId) => {
    onChange(id)
    setOpen(false)
    clearPreview()
  }

  const menu =
    portalReady && open && menuPos
      ? createPortal(
          <ul
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={label}
            style={{
              position: 'fixed',
              top: menuPos.openUp ? undefined : menuPos.top,
              bottom: menuPos.openUp
                ? window.innerHeight - menuPos.top
                : undefined,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
            }}
            className="z-[80] overflow-auto rounded-[14px] border border-border-subtle bg-surface py-1 shadow-[0_12px_40px_rgba(15,23,42,0.12)]"
          >
            {SOUND_TONES.map((tone) => {
              const isSelected = tone.id === selected.id
              return (
                <li key={tone.id} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => handleSelect(tone.id)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[15px] transition-colors duration-150 ${
                      isSelected
                        ? 'bg-surface-secondary font-medium text-content'
                        : 'text-content hover:bg-surface-hover'
                    }`}
                  >
                    <span>{tone.label}</span>
                    {isSelected ? (
                      <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <span className="h-4 w-4 shrink-0" aria-hidden />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>,
          document.body
        )
      : null

  return (
    <div className="px-4 py-4 sm:px-5">
      <div className="mb-3">
        <div className="text-[15px] font-semibold tracking-tight text-content">{label}</div>
        <p className="mt-0.5 text-sm leading-5 text-content-secondary">{description}</p>
      </div>

      <div ref={rootRef} className="relative flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((prev) => !prev)}
            className={`${open ? 'border-primary shadow-[0_0_0_3px_var(--interactive-focus-ring)]' : 'border-border'} flex min-h-12 w-full items-center justify-between gap-3 rounded-[14px] border bg-surface-input px-4 text-left text-[15px] text-content transition-[border-color,box-shadow] duration-200 hover:bg-surface focus:outline-none`}
          >
            <span className="truncate font-medium">{selected.label}</span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-content-secondary transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handlePreview()}
          aria-label={playing ? `Stop ${selected.label} preview` : `Preview ${selected.label}`}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-border bg-surface-input text-content transition-colors duration-200 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {playing ? (
            <Pause className="h-5 w-5" aria-hidden />
          ) : (
            <Play className="h-5 w-5" aria-hidden />
          )}
        </button>
      </div>

      {menu}
    </div>
  )
}
