import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { sanitizeCollectionName } from '@/lib/saved/collections'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await request.json().catch(() => ({}))
    const name = sanitizeCollectionName(body?.name)
    if (!name) {
      return errorResponse('Collection name must be between 1 and 80 characters', 400)
    }

    const { data, error } = await supabase
      .from('saved_collections')
      .update({ name, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id, name, created_at, updated_at')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        return errorResponse('A collection with this name already exists', 409)
      }
      return errorResponse(error.message, 400)
    }
    if (!data) return errorResponse('Collection not found', 404)

    return jsonResponse({ collection: data })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update collection'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    console.error('PATCH /api/saved/collections/[id] error:', err)
    return errorResponse(message, 500)
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)

    const { data: existing, error: existingError } = await supabase
      .from('saved_collections')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (existingError) return errorResponse(existingError.message, 400)
    if (!existing) return errorResponse('Collection not found', 404)

    const { error } = await supabase
      .from('saved_collections')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)

    if (error) return errorResponse(error.message, 400)

    return jsonResponse({ deleted: true, id })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to remove collection'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    console.error('DELETE /api/saved/collections/[id] error:', err)
    return errorResponse(message, 500)
  }
}
