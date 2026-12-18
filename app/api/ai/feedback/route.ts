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
import { insertAiFeedback } from '@/lib/ai/persistence'

type FeedbackBody = {
  rating?: string
  comment?: string
  conversationId?: string
  messageId?: string
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const client = createAuthenticatedClient(request)
    const body = (await request.json()) as FeedbackBody

    if (body.rating !== 'up' && body.rating !== 'down') {
      return errorResponse('rating must be up or down', 400)
    }

    await insertAiFeedback(client, {
      userId: user.id,
      rating: body.rating,
      comment: typeof body.comment === 'string' ? body.comment : null,
      conversationId:
        typeof body.conversationId === 'string' ? body.conversationId : null,
      messageId: typeof body.messageId === 'string' ? body.messageId : null,
    })

    return jsonResponse({ saved: true })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Unauthorized' ||
        error.message === 'Missing Authorization header')
    ) {
      return unauthorizedResponse()
    }
    console.error('[ai/feedback]', error)
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to save feedback',
      500
    )
  }
}
