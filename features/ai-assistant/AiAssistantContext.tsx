'use client'

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

type AiAssistantUiState = {
  open: boolean
  minimized: boolean
  openAssistant: () => void
  closeAssistant: () => void
  minimizeAssistant: () => void
  restoreAssistant: () => void
  toggleAssistant: () => void
}

const AiAssistantContext = createContext<AiAssistantUiState | null>(null)

export function AiAssistantProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [minimized, setMinimized] = useState(false)

  const openAssistant = useCallback(() => {
    setOpen(true)
    setMinimized(false)
  }, [])

  const closeAssistant = useCallback(() => {
    setOpen(false)
    setMinimized(false)
  }, [])

  const minimizeAssistant = useCallback(() => {
    setMinimized(true)
    setOpen(false)
  }, [])

  const restoreAssistant = useCallback(() => {
    setOpen(true)
    setMinimized(false)
  }, [])

  const toggleAssistant = useCallback(() => {
    setOpen((prev) => {
      if (prev) return false
      setMinimized(false)
      return true
    })
  }, [])

  const value = useMemo(
    () => ({
      open,
      minimized,
      openAssistant,
      closeAssistant,
      minimizeAssistant,
      restoreAssistant,
      toggleAssistant,
    }),
    [
      open,
      minimized,
      openAssistant,
      closeAssistant,
      minimizeAssistant,
      restoreAssistant,
      toggleAssistant,
    ]
  )

  return (
    <AiAssistantContext.Provider value={value}>
      {children}
    </AiAssistantContext.Provider>
  )
}

export function useAiAssistantUi() {
  const ctx = useContext(AiAssistantContext)
  if (!ctx) {
    throw new Error('useAiAssistantUi must be used within AiAssistantProvider')
  }
  return ctx
}
