'use client'

import { useAiAssistantUi } from '@/features/ai-assistant/AiAssistantContext'

export default function AiAssistantFab() {
  const { open, minimized, openAssistant, restoreAssistant } = useAiAssistantUi()

  if (open) return null

  const label = minimized ? 'Restore CribsTalk AI' : 'Ask CribsTalk AI'

  return (
    <button
      type="button"
      onClick={() => (minimized ? restoreAssistant() : openAssistant())}
      aria-label={label}
      title={label}
      className="group fixed bottom-5 right-4 z-[180] flex h-14 items-center gap-0 overflow-hidden rounded-full border border-border-subtle bg-white pl-2.5 pr-2.5 text-content-primary shadow-[0_10px_28px_rgba(0,0,0,0.14)] transition-all duration-300 hover:gap-2 hover:border-primary-200 hover:pr-4 hover:shadow-[0_14px_32px_rgba(234,88,12,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/70 focus-visible:ring-offset-2 active:scale-[0.97] dark:bg-surface-elevated sm:bottom-6 sm:right-6"
    >
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-50 dark:bg-primary-600/15">
        <img
          src="/assets/logo.png"
          alt=""
          aria-hidden
          className="h-5 w-5 object-contain transition duration-300 group-hover:scale-110"
          draggable={false}
        />
        {minimized && (
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#16a34a] ring-2 ring-white dark:ring-[#1c1c1e]" />
        )}
      </span>
      <span className="max-w-0 overflow-hidden whitespace-nowrap text-[13px] font-semibold tracking-tight text-content-primary opacity-0 transition-all duration-300 group-hover:max-w-[7rem] group-hover:opacity-100">
        {minimized ? 'Continue' : 'Ask AI'}
      </span>
    </button>
  )
}
