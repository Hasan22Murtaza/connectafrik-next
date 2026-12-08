import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'

type RouteContext = { params: Promise<{ listId: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { listId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const { data: list } = await serviceClient
      .from('chat_lists')
      .select('id')
      .eq('id', listId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!list) return errorResponse('List not found', 404)

    const { data: members, error } = await serviceClient
      .from('chat_list_members')
      .select('thread_id')
      .eq('list_id', listId)
      .eq('user_id', user.id)

    if (error) return errorResponse(error.message, 400)

    return jsonResponse({
      data: {
        thread_ids: (members || []).map((row) => row.thread_id as string),
      },
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to load list members', 500)
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { listId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const body = await request.json().catch(() => ({}))
    const threadId = typeof body.thread_id === 'string' ? body.thread_id : ''
    const add = body.add !== false

    if (!threadId) return errorResponse('thread_id is required', 400)

    const { data: list } = await serviceClient
      .from('chat_lists')
      .select('id')
      .eq('id', listId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!list) return errorResponse('List not found', 404)

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) return errorResponse('Thread not found or access denied', 404)

    if (add) {
      const { error } = await serviceClient.from('chat_list_members').upsert(
        {
          list_id: listId,
          thread_id: threadId,
          user_id: user.id,
        },
        { onConflict: 'list_id,thread_id' }
      )
      if (error) return errorResponse(error.message, 400)
    } else {
      const { error } = await serviceClient
        .from('chat_list_members')
        .delete()
        .eq('list_id', listId)
        .eq('thread_id', threadId)
        .eq('user_id', user.id)
      if (error) return errorResponse(error.message, 400)
    }

    return jsonResponse({ success: true, added: add })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to update list membership', 500)
  }
}
