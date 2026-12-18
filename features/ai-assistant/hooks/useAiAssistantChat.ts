'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getAccessToken } from '@/lib/auth-session-cache'
import { apiClient } from '@/lib/api-client'
import type { AiAssistantMode, AiChatMessage } from '@/lib/ai/types'
import {
  AI_ASSISTANT_HISTORY_LIMIT,
  AI_ASSISTANT_STORAGE_KEY,
} from '@/features/ai-assistant/constants'

export type UiAssistantMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  mode?: AiAssistantMode
  pending?: boolean
  error?: boolean
}

type AiAssistantRequestTone =
  | 'professional'
  | 'friendly'
  | 'casual'
  | 'informative'
  | 'formal'
  | 'creative'

type ConversationPayload = {
  conversation: { id: string } | null
  messages: Array<{
    id: string
    role: 'user' | 'assistant'
    content: string
    mode?: AiAssistantMode | null
    status?: string
    error?: boolean
  }>
}

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function loadSessionCache(): {
  conversationId: string | null
  messages: UiAssistantMessage[]
} {
  if (typeof window === 'undefined') {
    return { conversationId: null, messages: [] }
  }
  try {
    const raw = sessionStorage.getItem(AI_ASSISTANT_STORAGE_KEY)
    if (!raw) return { conversationId: null, messages: [] }
    const parsed = JSON.parse(raw) as {
      conversationId?: string | null
      messages?: UiAssistantMessage[]
    }
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string'
          )
          .map((m) => ({ ...m, pending: false }))
          .slice(-AI_ASSISTANT_HISTORY_LIMIT)
      : []
    return {
      conversationId:
        typeof parsed.conversationId === 'string' ? parsed.conversationId : null,
      messages,
    }
  } catch {
    return { conversationId: null, messages: [] }
  }
}

function persistSessionCache(
  conversationId: string | null,
  messages: UiAssistantMessage[]
) {
  try {
    const toStore = messages
      .filter((m) => !m.pending && m.content.trim())
      .slice(-AI_ASSISTANT_HISTORY_LIMIT)
    sessionStorage.setItem(
      AI_ASSISTANT_STORAGE_KEY,
      JSON.stringify({ conversationId, messages: toStore })
    )
  } catch {
    /* ignore quota */
  }
}

function detectMode(text: string): AiAssistantMode {
  const lower = text.toLowerCase()
  if (
    /\b(summariz|summary|tl;dr|recap)\b/.test(lower) ||
    lower.includes('summarise')
  ) {
    return 'summarize'
  }
  if (
    /\b(write|draft|caption|rewrite|improve|grammar|tone|post about)\b/.test(
      lower
    )
  ) {
    return 'write'
  }
  if (
    /\b(how (do|can|to)|where (do|can|is)|explain|feature|help me (use|find|navigate))\b/.test(
      lower
    )
  ) {
    return 'help'
  }
  return 'general'
}

function toHistory(messages: UiAssistantMessage[]): AiChatMessage[] {
  return messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .filter((m) => !m.pending && m.content.trim() && !m.error)
    .map((m) => ({ role: m.role, content: m.content }))
}

async function parseSseStream(
  response: Response,
  onToken: (token: string) => void,
  onMeta?: (meta: {
    conversationId?: string
    userMessageId?: string
    assistantMessageId?: string
  }) => void
): Promise<{
  content: string
  model?: string
  conversationId?: string
  userMessageId?: string
  assistantMessageId?: string
}> {
  if (!response.body) {
    throw new Error('No response stream')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  let model: string | undefined
  let conversationId: string | undefined
  let userMessageId: string | undefined
  let assistantMessageId: string | undefined
  let streamError: string | null = null

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''

    for (const chunk of chunks) {
      const lines = chunk.split('\n')
      let event = 'message'
      let dataLine = ''
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) dataLine += line.slice(5).trim()
      }
      if (!dataLine) continue

      let data: Record<string, unknown>
      try {
        data = JSON.parse(dataLine) as Record<string, unknown>
      } catch {
        continue
      }

      if (event === 'token' && typeof data.token === 'string') {
        content += data.token
        onToken(data.token)
      } else if (event === 'status' || event === 'done') {
        if (typeof data.conversationId === 'string') {
          conversationId = data.conversationId
        }
        if (typeof data.userMessageId === 'string') {
          userMessageId = data.userMessageId
        }
        if (typeof data.assistantMessageId === 'string') {
          assistantMessageId = data.assistantMessageId
        }
        onMeta?.({ conversationId, userMessageId, assistantMessageId })
        if (event === 'done') {
          if (typeof data.content === 'string' && data.content) {
            content = data.content
          }
          if (typeof data.model === 'string') model = data.model
        }
      } else if (event === 'error') {
        streamError =
          typeof data.message === 'string'
            ? data.message
            : 'AI request failed'
      }
    }
  }

  if (streamError) throw new Error(streamError)
  if (!content.trim()) throw new Error('Empty AI response')
  return { content, model, conversationId, userMessageId, assistantMessageId }
}

export function useAiAssistantChat() {
  const [messages, setMessages] = useState<UiAssistantMessage[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [sending, setSending] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const messagesRef = useRef<UiAssistantMessage[]>([])
  const conversationIdRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function hydrate() {
      const cached = loadSessionCache()
      if (!cancelled && cached.messages.length) {
        messagesRef.current = cached.messages
        conversationIdRef.current = cached.conversationId
        setMessages(cached.messages)
        setConversationId(cached.conversationId)
      }

      try {
        const data = await apiClient.get<ConversationPayload>(
          '/api/ai/conversations',
          undefined,
          { bypassCache: true }
        )
        if (cancelled) return

        if (data.conversation?.id) {
          const mapped: UiAssistantMessage[] = (data.messages ?? [])
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content || '',
              mode: m.mode ?? undefined,
              pending: m.status === 'pending',
              error: Boolean(m.error) || m.status === 'error',
            }))
            .slice(-AI_ASSISTANT_HISTORY_LIMIT)

          messagesRef.current = mapped
          conversationIdRef.current = data.conversation.id
          setMessages(mapped)
          setConversationId(data.conversation.id)
          persistSessionCache(data.conversation.id, mapped)
        } else if (!cached.messages.length) {
          messagesRef.current = []
          conversationIdRef.current = null
          setMessages([])
          setConversationId(null)
        }
      } catch {
        // Keep session cache if DB is unavailable (e.g. migration not applied yet).
      } finally {
        if (!cancelled) setHydrated(true)
      }
    }

    void hydrate()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    messagesRef.current = messages
    conversationIdRef.current = conversationId
    if (!hydrated) return
    persistSessionCache(conversationId, messages)
  }, [messages, conversationId, hydrated])

  const clearHistory = useCallback(async () => {
    abortRef.current?.abort()
    abortRef.current = null
    setMessages([])
    messagesRef.current = []
    setConversationId(null)
    conversationIdRef.current = null
    try {
      sessionStorage.removeItem(AI_ASSISTANT_STORAGE_KEY)
    } catch {
      /* ignore */
    }
    try {
      await apiClient.delete('/api/ai/conversations')
    } catch {
      /* ignore if tables missing */
    }
  }, [])

  const stop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setSending(false)
    setMessages((prev) =>
      prev.map((m) =>
        m.pending
          ? {
              ...m,
              pending: false,
              content: m.content.trim() || 'Stopped.',
            }
          : m
      )
    )
  }, [])

  const runRequest = useCallback(
    async (params: {
      message: string
      mode: AiAssistantMode
      history: AiChatMessage[]
      localUserId: string
      localAssistantId: string
      sourceText?: string
      tone?: AiAssistantRequestTone
    }) => {
      setSending(true)
      const controller = new AbortController()
      abortRef.current = controller

      try {
        const accessToken = await getAccessToken()
        if (!accessToken) throw new Error('Please sign in to use CribsTalk AI.')

        const response = await fetch('/api/ai/assistant?stream=1', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            message: params.message,
            mode: params.mode,
            conversationId: conversationIdRef.current || undefined,
            history: params.history.slice(-12),
            sourceText: params.sourceText,
            tone: params.tone,
          }),
          signal: controller.signal,
        })

        if (!response.ok) {
          let msg = `Request failed (${response.status})`
          try {
            const json = (await response.json()) as { message?: string }
            if (json.message) msg = json.message
          } catch {
            /* ignore */
          }
          throw new Error(msg)
        }

        const contentType = response.headers.get('content-type') || ''
        let finalContent = ''
        let meta: {
          conversationId?: string
          userMessageId?: string
          assistantMessageId?: string
        } = {}

        if (contentType.includes('text/event-stream')) {
          const result = await parseSseStream(
            response,
            (token) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === params.localAssistantId
                    ? { ...m, content: m.content + token }
                    : m
                )
              )
            },
            (next) => {
              meta = { ...meta, ...next }
              if (next.conversationId) {
                conversationIdRef.current = next.conversationId
                setConversationId(next.conversationId)
              }
              if (next.userMessageId || next.assistantMessageId) {
                setMessages((prev) =>
                  prev.map((m) => {
                    if (
                      next.userMessageId &&
                      m.id === params.localUserId
                    ) {
                      return { ...m, id: next.userMessageId! }
                    }
                    if (
                      next.assistantMessageId &&
                      m.id === params.localAssistantId
                    ) {
                      return { ...m, id: next.assistantMessageId! }
                    }
                    return m
                  })
                )
              }
            }
          )
          finalContent = result.content
          meta = {
            conversationId: result.conversationId ?? meta.conversationId,
            userMessageId: result.userMessageId ?? meta.userMessageId,
            assistantMessageId:
              result.assistantMessageId ?? meta.assistantMessageId,
          }
        } else {
          const json = (await response.json()) as {
            success?: boolean
            data?: {
              content?: string
              conversationId?: string
              userMessageId?: string
              assistantMessageId?: string
            }
            message?: string
          }
          if (!json.success || !json.data?.content) {
            throw new Error(json.message || 'AI request failed')
          }
          finalContent = json.data.content
          meta = {
            conversationId: json.data.conversationId,
            userMessageId: json.data.userMessageId,
            assistantMessageId: json.data.assistantMessageId,
          }
        }

        if (meta.conversationId) {
          conversationIdRef.current = meta.conversationId
          setConversationId(meta.conversationId)
        }

        setMessages((prev) =>
          prev.map((m) => {
            if (meta.userMessageId && m.id === params.localUserId) {
              return { ...m, id: meta.userMessageId! }
            }
            if (
              m.id === params.localAssistantId ||
              (meta.assistantMessageId && m.id === meta.assistantMessageId)
            ) {
              return {
                ...m,
                id: meta.assistantMessageId || m.id,
                content: finalContent,
                pending: false,
              }
            }
            return m
          })
        )
      } catch (err) {
        if (controller.signal.aborted) return
        const messageText =
          err instanceof Error ? err.message : 'Something went wrong'
        setMessages((prev) =>
          prev.map((m) =>
            m.id === params.localAssistantId
              ? {
                  ...m,
                  content: messageText,
                  pending: false,
                  error: true,
                }
              : m
          )
        )
      } finally {
        if (abortRef.current === controller) abortRef.current = null
        setSending(false)
      }
    },
    []
  )

  const sendMessage = useCallback(
    async (
      text: string,
      options?: {
        mode?: AiAssistantMode
        sourceText?: string
        tone?: AiAssistantRequestTone
      }
    ) => {
      const trimmed = text.trim()
      if (!trimmed || sending) return

      const mode = options?.mode ?? detectMode(trimmed)
      const localUserId = newId()
      const localAssistantId = newId()
      const userMessage: UiAssistantMessage = {
        id: localUserId,
        role: 'user',
        content: trimmed,
        mode,
      }
      const assistantPlaceholder: UiAssistantMessage = {
        id: localAssistantId,
        role: 'assistant',
        content: '',
        mode,
        pending: true,
      }

      const history = toHistory(messagesRef.current)
      setMessages((prev) => [...prev, userMessage, assistantPlaceholder])

      await runRequest({
        message: trimmed,
        mode,
        history,
        localUserId,
        localAssistantId,
        sourceText: options?.sourceText,
        tone: options?.tone,
      })
    },
    [sending, runRequest]
  )

  const regenerate = useCallback(
    async (assistantMessageId: string) => {
      if (sending) return
      const current = messagesRef.current
      const idx = current.findIndex((m) => m.id === assistantMessageId)
      if (idx < 0) return
      const prior = current.slice(0, idx)
      const lastUser = [...prior].reverse().find((m) => m.role === 'user')
      if (!lastUser) return
      await sendMessage(lastUser.content, { mode: lastUser.mode })
    },
    [sending, sendMessage]
  )

  return {
    messages,
    conversationId,
    hydrated,
    sending,
    sendMessage,
    regenerate,
    clearHistory,
    stop,
  }
}
