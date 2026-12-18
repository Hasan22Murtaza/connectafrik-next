import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiAssistantMode } from '@/lib/ai/types'

export type AiMessageStatus = 'pending' | 'completed' | 'error' | 'cancelled'

export type AiPersistedMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  mode: AiAssistantMode | null
  status: AiMessageStatus
  model: string | null
  error_message: string | null
  created_at: string
}

export type AiPersistedConversation = {
  id: string
  title: string | null
  last_mode: AiAssistantMode
  message_count: number
  last_message_at: string | null
  created_at: string
  updated_at: string
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  )
}

export async function getOrCreateConversation(
  client: SupabaseClient,
  userId: string,
  conversationId?: string | null,
  mode: AiAssistantMode = 'general'
): Promise<AiPersistedConversation> {
  if (conversationId && isUuid(conversationId)) {
    const { data, error } = await client
      .from('ai_conversations')
      .select(
        'id, title, last_mode, message_count, last_message_at, created_at, updated_at'
      )
      .eq('id', conversationId)
      .eq('user_id', userId)
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (data) return data as AiPersistedConversation
  }

  const { data, error } = await client
    .from('ai_conversations')
    .insert({
      user_id: userId,
      last_mode: mode,
    })
    .select(
      'id, title, last_mode, message_count, last_message_at, created_at, updated_at'
    )
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create AI conversation')
  }
  return data as AiPersistedConversation
}

export async function getLatestConversation(
  client: SupabaseClient,
  userId: string
): Promise<AiPersistedConversation | null> {
  const { data, error } = await client
    .from('ai_conversations')
    .select(
      'id, title, last_mode, message_count, last_message_at, created_at, updated_at'
    )
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return (data as AiPersistedConversation | null) ?? null
}

export async function listConversationMessages(
  client: SupabaseClient,
  userId: string,
  conversationId: string,
  limit = 80
): Promise<AiPersistedMessage[]> {
  const { data, error } = await client
    .from('ai_messages')
    .select(
      'id, role, content, mode, status, model, error_message, created_at'
    )
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(limit)

  if (error) throw new Error(error.message)
  return (data ?? []) as AiPersistedMessage[]
}

export async function insertAiMessage(
  client: SupabaseClient,
  params: {
    conversationId: string
    userId: string
    role: 'user' | 'assistant'
    content: string
    mode?: AiAssistantMode
    status?: AiMessageStatus
    model?: string | null
    errorMessage?: string | null
    promptTokens?: number | null
    completionTokens?: number | null
  }
): Promise<AiPersistedMessage> {
  const { data, error } = await client
    .from('ai_messages')
    .insert({
      conversation_id: params.conversationId,
      user_id: params.userId,
      role: params.role,
      content: params.content,
      mode: params.mode ?? null,
      status: params.status ?? 'completed',
      model: params.model ?? null,
      error_message: params.errorMessage ?? null,
      prompt_tokens: params.promptTokens ?? null,
      completion_tokens: params.completionTokens ?? null,
    })
    .select(
      'id, role, content, mode, status, model, error_message, created_at'
    )
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Failed to save AI message')
  }
  return data as AiPersistedMessage
}

export async function updateAiMessage(
  client: SupabaseClient,
  params: {
    messageId: string
    userId: string
    content?: string
    status?: AiMessageStatus
    model?: string | null
    errorMessage?: string | null
    promptTokens?: number | null
    completionTokens?: number | null
  }
): Promise<void> {
  const patch: Record<string, unknown> = {}
  if (params.content !== undefined) patch.content = params.content
  if (params.status !== undefined) patch.status = params.status
  if (params.model !== undefined) patch.model = params.model
  if (params.errorMessage !== undefined) patch.error_message = params.errorMessage
  if (params.promptTokens !== undefined) patch.prompt_tokens = params.promptTokens
  if (params.completionTokens !== undefined) {
    patch.completion_tokens = params.completionTokens
  }

  const { error } = await client
    .from('ai_messages')
    .update(patch)
    .eq('id', params.messageId)
    .eq('user_id', params.userId)

  if (error) throw new Error(error.message)
}

export async function logAiUsage(
  client: SupabaseClient,
  params: {
    userId: string
    conversationId?: string | null
    messageId?: string | null
    requestType: AiAssistantMode
    status: 'started' | 'completed' | 'error' | 'cancelled' | 'rate_limited'
    model?: string | null
    promptTokens?: number | null
    completionTokens?: number | null
    errorMessage?: string | null
  }
): Promise<void> {
  const { error } = await client.from('ai_usage_events').insert({
    user_id: params.userId,
    conversation_id: params.conversationId ?? null,
    message_id: params.messageId ?? null,
    request_type: params.requestType,
    status: params.status,
    model: params.model ?? null,
    prompt_tokens: params.promptTokens ?? null,
    completion_tokens: params.completionTokens ?? null,
    error_message: params.errorMessage
      ? params.errorMessage.slice(0, 2000)
      : null,
  })

  if (error) {
    // Usage tracking should not break the assistant response.
    console.error('[ai_usage_events]', error.message)
  }
}

export async function clearConversation(
  client: SupabaseClient,
  userId: string,
  conversationId: string
): Promise<void> {
  const { error } = await client
    .from('ai_conversations')
    .delete()
    .eq('id', conversationId)
    .eq('user_id', userId)

  if (error) throw new Error(error.message)
}

export async function clearAllConversations(
  client: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await client
    .from('ai_conversations')
    .delete()
    .eq('user_id', userId)

  if (error) throw new Error(error.message)
}

export async function insertAiFeedback(
  client: SupabaseClient,
  params: {
    userId: string
    conversationId?: string | null
    messageId?: string | null
    rating: 'up' | 'down'
    comment?: string | null
  }
): Promise<void> {
  const { error } = await client.from('ai_feedback').insert({
    user_id: params.userId,
    conversation_id: params.conversationId ?? null,
    message_id: params.messageId ?? null,
    rating: params.rating,
    comment: params.comment?.trim() || null,
  })

  if (error) throw new Error(error.message)
}
