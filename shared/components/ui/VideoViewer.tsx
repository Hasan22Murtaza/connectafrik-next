'use client'

import React, { useEffect } from 'react'
import { X } from '@/shared/icons'
import CdnVideoPlayer from '@/shared/components/ui/CdnVideoPlayer'

interface VideoViewerProps {
  src: string | null
  isOpen: boolean
  onClose: () => void
}

const VideoViewer: React.FC<VideoViewerProps> = ({ src, isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  if (!isOpen || !src) return null

  return (
    <div className="fixed inset-0 z-[9999] flex" onClick={(e) => e.stopPropagation()}>
      <div
        className="absolute inset-0 bg-black/95 backdrop-blur-sm"
        onClick={onClose}
      />

      <button
        type="button"
        onClick={onClose}
        className="absolute top-3 right-3 z-10 p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-all"
        title="Close (Esc)"
        aria-label="Close video"
      >
        <X className="w-6 h-6" />
      </button>

      <div className="relative flex h-full w-full items-center justify-center p-4">
        <CdnVideoPlayer
          key={src}
          src={src}
          controls
          autoPlay
          fill
          surface="detail"
          className="max-h-[90vh] max-w-[95vw] rounded-lg shadow-2xl"
          style={{ width: 'min(95vw, 960px)', height: 'min(90vh, 540px)', aspectRatio: '16 / 9' }}
        />
      </div>
    </div>
  )
}

export default VideoViewer
