import { NextRequest } from 'next/server'
import {
  createAuthenticatedClient,
  getAuthenticatedUser,
} from '@/lib/supabase-server'
import { errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { assertRateLimit } from '@/lib/message-e2ee/rate-limit'
import { DeepSeekError } from '@/lib/deepseek'
import {
  ASSISTANT_LIMITS,
  runAssistantCompletion,
} from '@/lib/ai/assistantService'
import {
  getOrCreateConversation,
  insertAiMessage,
  logAiUsage,
  updateAiMessage,
} from '@/lib/ai/persistence'
import {
  isAiAssistantMode,
  type AiAssistantMode,
  type AiAssistantRequest,
  type AiChatMessage,
} from '@/lib/ai/types'

const RATE_LIMIT = 30
const RATE_WINDOW_MS = 60_000

function encodeSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

function isMissingRelationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return (
    /could not find the table/i.test(message) ||
    /relation .* does not exist/i.test(message) ||
    /schema cache/i.test(message)
  )
}

type PersistCtx = {
  conversationId: string | null
  userMessageId: string | null
  assistantMessageId: string | null
  enabled: boolean
}

async function tryPersistStart(
  client: ReturnType<typeof createAuthenticatedClient>,
  userId: string,
  conversationId: string | undefined,
  mode: AiAssistantMode,
  message: string
): Promise<PersistCtx> {
  try {
    const conversation = await getOrCreateConversation(
      client,
      userId,
      conversationId,
      mode
    )
    const userRow = await insertAiMessage(client, {
      conversationId: conversation.id,
      userId,
      role: 'user',
      content: message,
      mode,
      status: 'completed',
    })
    const assistantRow = await insertAiMessage(client, {
      conversationId: conversation.id,
      userId,
      role: 'assistant',
      content: '',
      mode,
      status: 'pending',
    })
    await logAiUsage(client, {
      userId,
      conversationId: conversation.id,
      messageId: assistantRow.id,
      requestType: mode,
      status: 'started',
    })
    return {
      conversationId: conversation.id,
      userMessageId: userRow.id,
      assistantMessageId: assistantRow.id,
      enabled: true,
    }
  } catch (error) {
    if (isMissingRelationError(error)) {
      console.warn(
        '[ai/assistant] DB tables missing — run supabase/migrations/20261217120000_ai_assistant.sql'
      )
      return {
        conversationId: null,
        userMessageId: null,
        assistantMessageId: null,
        enabled: false,
      }
    }
    throw error
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const client = createAuthenticatedClient(request)

    try {
      assertRateLimit({
        key: `ai-assistant:${user.id}`,
        limit: RATE_LIMIT,
        windowMs: RATE_WINDOW_MS,
      })
    } catch {
      try {
        await logAiUsage(client, {
          userId: user.id,
          requestType: 'general',
          status: 'rate_limited',
        })
      } catch {
        /* ignore */
      }
      return errorResponse(
        'Too many AI requests. Please wait a minute and try again.',
        429
      )
    }

    const body = (await request.json()) as AiAssistantRequest
    const message =
      typeof body.message === 'string' ? body.message.trim() : ''
    if (!message) {
      return errorResponse('message is required', 400)
    }
    if (message.length > ASSISTANT_LIMITS.MAX_MESSAGE_CHARS) {
      return errorResponse('message is too long', 400)
    }

    const mode = body.mode && isAiAssistantMode(body.mode) ? body.mode : 'general'
    const tone =
      body.tone === 'professional' ||
      body.tone === 'friendly' ||
      body.tone === 'casual' ||
      body.tone === 'informative' ||
      body.tone === 'formal' ||
      body.tone === 'creative'
        ? body.tone
        : undefined

    const sourceText =
      typeof body.sourceText === 'string' ? body.sourceText : undefined
    if (
      sourceText &&
      sourceText.length > ASSISTANT_LIMITS.MAX_SOURCE_CHARS
    ) {
      return errorResponse('sourceText is too long', 400)
    }

    const history: AiChatMessage[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (m): m is AiChatMessage =>
              !!m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string'
          )
          .slice(-ASSISTANT_LIMITS.MAX_HISTORY_TURNS)
      : []

    const persist = await tryPersistStart(
      client,
      user.id,
      body.conversationId,
      mode,
      message
    )

    const wantStream =
      request.headers.get('accept')?.includes('text/event-stream') ||
      request.nextUrl.searchParams.get('stream') === '1'

    const persistSuccess = async (content: string, model: string) => {
      if (!persist.enabled || !persist.assistantMessageId) return
      await updateAiMessage(client, {
        messageId: persist.assistantMessageId,
        userId: user.id,
        content,
        status: 'completed',
        model,
      })
      await logAiUsage(client, {
        userId: user.id,
        conversationId: persist.conversationId,
        messageId: persist.assistantMessageId,
        requestType: mode,
        status: 'completed',
        model,
      })
    }

    const persistError = async (messageText: string) => {
      if (!persist.enabled || !persist.assistantMessageId) return
      await updateAiMessage(client, {
        messageId: persist.assistantMessageId,
        userId: user.id,
        content: messageText,
        status: 'error',
        errorMessage: messageText,
      })
      await logAiUsage(client, {
        userId: user.id,
        conversationId: persist.conversationId,
        messageId: persist.assistantMessageId,
        requestType: mode,
        status: 'error',
        errorMessage: messageText,
      })
    }

    if (!wantStream) {
      try {
        const result = await runAssistantCompletion({
          message,
          mode,
          history,
          sourceText,
          tone,
          stream: false,
        })
        await persistSuccess(result.content, result.model)
        return Response.json({
          success: true,
          data: {
            content: result.content,
            model: result.model,
            mode,
            conversationId: persist.conversationId,
            userMessageId: persist.userMessageId,
            assistantMessageId: persist.assistantMessageId,
          },
          message: 'Success',
        })
      } catch (err) {
        const messageText =
          err instanceof DeepSeekError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'AI request failed'
        await persistError(messageText)
        throw err
      }
    }

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(encodeSse(event, data)))
        }

        try {
          send('status', {
            status: 'started',
            mode,
            conversationId: persist.conversationId,
            userMessageId: persist.userMessageId,
            assistantMessageId: persist.assistantMessageId,
          })
          const result = await runAssistantCompletion({
            message,
            mode,
            history,
            sourceText,
            tone,
            stream: true,
            signal: request.signal,
            onToken: (token) => send('token', { token }),
          })
          await persistSuccess(result.content, result.model)
          send('done', {
            content: result.content,
            model: result.model,
            mode,
            conversationId: persist.conversationId,
            userMessageId: persist.userMessageId,
            assistantMessageId: persist.assistantMessageId,
          })
        } catch (err) {
          const aborted = request.signal.aborted
          const messageText =
            err instanceof DeepSeekError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'AI request failed'
          const status =
            err instanceof DeepSeekError && err.status ? err.status : 500

          if (aborted) {
            if (persist.enabled && persist.assistantMessageId) {
              await updateAiMessage(client, {
                messageId: persist.assistantMessageId,
                userId: user.id,
                status: 'cancelled',
                errorMessage: 'Cancelled',
              })
              await logAiUsage(client, {
                userId: user.id,
                conversationId: persist.conversationId,
                messageId: persist.assistantMessageId,
                requestType: mode,
                status: 'cancelled',
              })
            }
          } else {
            await persistError(messageText)
            send('error', { message: messageText, status })
          }
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Unauthorized' ||
        error.message === 'Missing Authorization header')
    ) {
      return unauthorizedResponse()
    }
    if (error instanceof DeepSeekError) {
      return errorResponse(
        error.message,
        error.status && error.status >= 400 ? error.status : 502
      )
    }
    console.error('[ai/assistant]', error)
    return errorResponse(
      error instanceof Error ? error.message : 'AI assistant request failed',
      500
    )
  }
}
