export type AiAssistantMode = 'general' | 'help' | 'write' | 'summarize'

export type AiChatRole = 'system' | 'user' | 'assistant'

export type AiChatMessage = {
  role: Exclude<AiChatRole, 'system'>
  content: string
}

export type AiAssistantRequest = {
  message: string
  mode?: AiAssistantMode
  /** Existing conversation id when continuing a thread. */
  conversationId?: string
  /** Prior turns for context (excluding the current message). Max enforced server-side. */
  history?: AiChatMessage[]
  /** Optional draft text for write/improve flows. */
  sourceText?: string
  /** Writing tone preference. */
  tone?:
    | 'professional'
    | 'friendly'
    | 'casual'
    | 'informative'
    | 'formal'
    | 'creative'
}

export const AI_ASSISTANT_MODES: readonly AiAssistantMode[] = [
  'general',
  'help',
  'write',
  'summarize',
] as const

export function isAiAssistantMode(value: unknown): value is AiAssistantMode {
  return typeof value === 'string' && (AI_ASSISTANT_MODES as readonly string[]).includes(value)
}
