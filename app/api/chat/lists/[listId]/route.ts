import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { normalizeChatListName } from '@/lib/chat/chatLists'

type RouteContext = { params: Promise<{ listId: string }> }

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { listId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const body = await request.json().catch(() => ({}))
    const name = normalizeChatListName(typeof body.name === 'string' ? body.name : '')
    if (!name) return errorResponse('name is required', 400)

    const { data: existing } = await serviceClient
      .from('chat_lists')
      .select('id, is_predefined')
      .eq('id', listId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!existing) return errorResponse('List not found', 404)
    if (existing.is_predefined) {
      return errorResponse('Predefined lists cannot be renamed', 400)
    }

    const { data, error } = await serviceClient
      .from('chat_lists')
      .update({ name, updated_at: new Date().toISOString() })
      .eq('id', listId)
      .eq('user_id', user.id)
      .select('id, user_id, name, slug, is_predefined, sort_order, created_at, updated_at')
      .single()

    if (error) {
      if (error.code === '23505') return errorResponse('A list with that name already exists', 409)
      return errorResponse(error.message, 400)
    }

    return jsonResponse({ data })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to rename list', 500)
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { listId } = await context.params
    const { user } = await getAuthenticatedUser(_request)
    const serviceClient = createServiceClient()

    const { data: existing } = await serviceClient
      .from('chat_lists')
      .select('id, is_predefined')
      .eq('id', listId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!existing) return errorResponse('List not found', 404)
    if (existing.is_predefined) {
      return errorResponse('Predefined lists cannot be deleted', 400)
    }

    const { error } = await serviceClient
      .from('chat_lists')
      .delete()
      .eq('id', listId)
      .eq('user_id', user.id)

    if (error) return errorResponse(error.message, 400)
    return jsonResponse({ success: true })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to delete list', 500)
  }
}
