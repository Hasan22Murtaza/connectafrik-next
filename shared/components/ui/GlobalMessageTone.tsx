'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { playMessageTone } from '@/features/settings/sounds/messageToneService'

function focusedChatThreadId(pathname: string | null): string | null {
  if (!pathname?.startsWith('/chat/')) return null
  const raw = pathname.slice('/chat/'.length).split(/[/?#]/)[0] || ''
  if (!raw || raw === 'calls') return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/**
 * Plays the selected message tone for foreground FCM chat pushes
 * (covers threads that are not currently subscribed via openThread).
 * Deduped with realtime path inside playMessageTone().
 */
export default function GlobalMessageTone() {
  const pathname = usePathname()

  useEffect(() => {
    const onFcm = (event: Event) => {
      const detail = (event as CustomEvent<{ data?: Record<string, unknown> }>).detail
      const data = detail?.data
      if (!data || typeof data !== 'object') return

      const type = String(data.type || data.notification_type || '')
        .trim()
        .toLowerCase()
      if (type !== 'chat_message' && type !== 'message') return

      // Skip while the document is hidden — the OS/notification sound covers that case.
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return

      const threadId = String(data.thread_id || data.threadId || '').trim()
      const focused = focusedChatThreadId(pathname)
      if (threadId && focused && threadId === focused) return

      void playMessageTone()
    }

    window.addEventListener('fcm-foreground-message', onFcm as EventListener)
    return () => {
      window.removeEventListener('fcm-foreground-message', onFcm as EventListener)
    }
  }, [pathname])

  return null
}
