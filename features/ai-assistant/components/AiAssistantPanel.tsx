'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Minimize2,
  SendHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import Portal from '@/shared/components/ui/Portal'
import Logo from '@/shared/components/ui/Logo'
import { useAiAssistantUi } from '@/features/ai-assistant/AiAssistantContext'
import { useAiAssistantChat } from '@/features/ai-assistant/hooks/useAiAssistantChat'
import {
  AI_ASSISTANT_SUGGESTED_PROMPTS,
  AI_ASSISTANT_WELCOME_TITLE,
} from '@/features/ai-assistant/constants'
import { linkifyAssistantText } from '@/features/ai-assistant/utils/linkifyAssistantText'

export default function AiAssistantPanel() {
  const { open, closeAssistant, minimizeAssistant } = useAiAssistantUi()
  const {
    messages,
    hydrated,
    sending,
    sendMessage,
    clearHistory,
    stop,
  } = useAiAssistantChat()

  const [input, setInput] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAssistant()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, closeAssistant])

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => inputRef.current?.focus(), 180)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open || !listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [open, messages, sending])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`
  }, [input])

  if (!open) return null

  const showWelcome = hydrated && messages.length === 0

  const onSubmit = async () => {
    const value = input.trim()
    if (!value || sending) return
    setInput('')
    await sendMessage(value)
  }

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[190] flex items-end justify-end bg-black/40 p-0 backdrop-blur-[2px] animate-[chatFadeIn_160ms_ease-out] sm:bg-black/20 sm:p-5 sm:backdrop-blur-[1px] md:bg-transparent md:backdrop-blur-none"
        role="presentation"
        onClick={closeAssistant}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="CribsTalk AI Assistant"
          className="flex h-[min(100dvh,100%)] w-full max-w-full flex-col overflow-hidden border border-border-subtle bg-white shadow-[0_20px_60px_rgba(0,0,0,0.22)] animate-[chatSheetIn_220ms_ease-out] dark:bg-surface-elevated sm:mb-0 sm:h-[min(82vh,700px)] sm:max-w-[400px] sm:rounded-2xl md:mr-1"
          onClick={(e) => e.stopPropagation()}
        >
          {/* White header with brand logo */}
          <header className="flex items-center gap-3 border-b border-border-subtle bg-white px-4 py-3.5 dark:bg-surface-elevated">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface-secondary">
              <Logo variant="icon" size="md" className="justify-center" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[15px] font-semibold tracking-tight text-content-primary">
                CribsTalk AI
              </h2>
              <p className="truncate text-[12px] text-content-secondary">
                {sending ? 'Thinking…' : 'Your platform assistant'}
              </p>
            </div>
            <div className="flex items-center gap-0.5">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearHistory()}
                  className="rounded-lg p-2 text-content-secondary transition hover:bg-surface-hover hover:text-content-primary"
                  aria-label="Clear conversation"
                  title="Clear conversation"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={minimizeAssistant}
                className="rounded-lg p-2 text-content-secondary transition hover:bg-surface-hover hover:text-content-primary"
                aria-label="Minimize"
                title="Minimize"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closeAssistant}
                className="rounded-lg p-2 text-content-secondary transition hover:bg-surface-hover hover:text-content-primary"
                aria-label="Close"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div
            ref={listRef}
            className="flex-1 space-y-3.5 overflow-y-auto bg-surface-canvas px-3 py-4 sm:px-4"
          >
            {showWelcome && (
              <div className="mx-auto max-w-[340px] space-y-5 pt-3">
                <div className="text-center">
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-border-subtle bg-white shadow-sm dark:bg-surface-primary">
                    <Logo variant="icon" size="lg" className="justify-center" />
                  </div>
                  <h3 className="text-[17px] font-semibold text-content-primary">
                    {AI_ASSISTANT_WELCOME_TITLE}
                  </h3>
                 
                </div>
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-content-tertiary">
                    Suggested
                  </p>
                  <div className="flex flex-col gap-2">
                    {AI_ASSISTANT_SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={sending}
                        onClick={() => sendMessage(prompt)}
                        className="rounded-xl border border-border-subtle bg-white px-3.5 py-2.5 text-left text-[13px] font-medium text-content-primary shadow-sm transition hover:border-primary-300 hover:bg-primary-50 dark:bg-surface-primary dark:hover:border-primary-500/40 dark:hover:bg-primary-600/10"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {messages.map((message) => {
              const isUser = message.role === 'user'
              return (
                <div
                  key={message.id}
                  className={`flex gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-subtle bg-white dark:bg-surface-primary">
                      <img
                        src="/assets/logo.png"
                        alt=""
                        aria-hidden
                        className="h-4 w-4 object-contain"
                        draggable={false}
                      />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                      isUser
                        ? 'rounded-br-md bg-primary-600 text-white shadow-sm'
                        : message.error
                          ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300'
                          : 'rounded-bl-md border border-border-subtle bg-white text-content-primary shadow-sm dark:bg-surface-primary'
                    }`}
                  >
                    <div className="whitespace-pre-wrap break-words">
                      {message.content
                        ? isUser
                          ? message.content
                          : linkifyAssistantText(message.content, {
                              onNavigate: closeAssistant,
                            })
                        : message.pending ? (
                          <span className="inline-flex items-center gap-1.5 py-0.5 text-content-tertiary">
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary-500 [animation-delay:0ms]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary-500 [animation-delay:120ms]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary-500 [animation-delay:240ms]" />
                          </span>
                        ) : (
                          ''
                        )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="border-t border-border-subtle bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:bg-surface-elevated">
            <div className="flex items-end gap-1.5 rounded-2xl bg-surface-secondary px-2.5 py-1.5 transition-colors focus-within:bg-surface-input">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void onSubmit()
                  }
                }}
                rows={1}
                placeholder="Ask anything about CribsTalk…"
                className="max-h-28 min-h-[40px] flex-1 resize-none bg-transparent px-1.5 py-2 text-[14px] leading-5 text-content-primary outline-none placeholder:text-content-tertiary"
              />
              {sending ? (
                <button
                  type="button"
                  onClick={stop}
                  className="mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-tertiary text-content-primary transition hover:bg-surface-hover"
                  aria-label="Stop generating"
                  title="Stop"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSubmit()}
                  disabled={!input.trim()}
                  className="mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Send message"
                  title="Send"
                >
                  <SendHorizontal className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  )
}
