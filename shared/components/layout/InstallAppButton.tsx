'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Download } from '@/shared/icons'
import { usePwaInstall } from '@/shared/hooks/usePwaInstall'

const InstallAppButton: React.FC = () => {
  const { canInstall, isIosGuide, install } = usePwaInstall()
  const [showHelp, setShowHelp] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showHelp) return

    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setShowHelp(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowHelp(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [showHelp])

  if (!canInstall) return null

  const handleClick = async () => {
    const outcome = await install()
    if (outcome === 'accepted') {
      setShowHelp(false)
      return
    }
    if (outcome === 'dismissed') return
    setShowHelp((open) => !open)
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => {
          void handleClick()
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#F97316] bg-transparent px-2.5 py-1 text-sm font-semibold text-[#F97316] transition-colors hover:bg-[#F97316]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 sm:px-3 sm:py-1.5"
        aria-label="Install CribsTalk"
        aria-expanded={showHelp}
      >
        <Download className="h-4 w-4" strokeWidth={2.25} aria-hidden />
        <span>Install</span>
      </button>

      {showHelp && (
        <div
          role="dialog"
          aria-label="Install CribsTalk"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-lg border border-border bg-surface-elevated p-3 text-left shadow-dropdown"
        >
          <p className="text-sm font-semibold text-content">Install CribsTalk</p>
          <p className="mt-1 text-xs leading-5 text-content-secondary">
            {isIosGuide ? (
              <>
                Tap the Share button in Safari, then choose{' '}
                <span className="font-medium text-content">Add to Home Screen</span>.
              </>
            ) : (
              <>
                Use Chrome or Edge, then choose{' '}
                <span className="font-medium text-content">Install app</span> from the address bar.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  )
}

export default InstallAppButton
