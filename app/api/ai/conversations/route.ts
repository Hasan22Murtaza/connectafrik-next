import { NextRequest } from 'next/server'
import {
  createAuthenticatedClient,
  getAuthenticatedUser,
} from '@/lib/supabase-server'
import {
  errorResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import {
  clearAllConversations,
  getLatestConversation,
  listConversationMessages,
} from '@/lib/ai/persistence'

/** GET latest conversation + messages for the signed-in user. */
export async function GET(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const client = createAuthenticatedClient(request)

    const conversation = await getLatestConversation(client, user.id)
    if (!conversation) {
      return jsonResponse({ conversation: null, messages: [] })
    }

    const messages = await listConversationMessages(
      client,
      user.id,
      conversation.id
    )

    return jsonResponse({
      conversation,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        mode: m.mode,
        status: m.status,
        error: m.status === 'error',
        createdAt: m.created_at,
      })),
    })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Unauthorized' ||
        error.message === 'Missing Authorization header')
    ) {
      return unauthorizedResponse()
    }
    console.error('[ai/conversations GET]', error)
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to load conversations',
      500
    )
  }
}

/** DELETE all AI conversations for the signed-in user. */
export async function DELETE(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const client = createAuthenticatedClient(request)
    await clearAllConversations(client, user.id)
    return jsonResponse({ cleared: true })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Unauthorized' ||
        error.message === 'Missing Authorization header')
    ) {
      return unauthorizedResponse()
    }
    console.error('[ai/conversations DELETE]', error)
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to clear conversations',
      500
    )
  }
}
