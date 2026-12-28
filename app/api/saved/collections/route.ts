import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { listSavedCollections, sanitizeCollectionName } from '@/lib/saved/collections'

export async function GET(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const collections = await listSavedCollections(supabase, user.id)
    return jsonResponse({ collections })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load collections'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    console.error('GET /api/saved/collections error:', err)
    return errorResponse(message, 500)
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await request.json().catch(() => ({}))
    const name = sanitizeCollectionName(body?.name)
    if (!name) {
      return errorResponse('Collection name must be between 1 and 80 characters', 400)
    }

    const { data, error } = await supabase
      .from('saved_collections')
      .insert({ user_id: user.id, name })
      .select('id, name, created_at, updated_at')
      .single()

    if (error) {
      if (error.code === '23505') {
        return errorResponse('A collection with this name already exists', 409)
      }
      return errorResponse(error.message, 400)
    }

    return jsonResponse(
      {
        collection: {
          ...data,
          items_count: 0,
        },
      },
      201
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create collection'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    console.error('POST /api/saved/collections error:', err)
    return errorResponse(message, 500)
  }
}
