import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { assertOwnCollection, parseCollectionId, readOptionalJson } from '@/lib/saved/collections'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await readOptionalJson(request)
    const collectionId = parseCollectionId(body.collection_id)

    const { data: postRow, error: postErr } = await supabase
      .from('posts')
      .select('id, author_id, is_deleted')
      .eq('id', postId)
      .maybeSingle()

    if (postErr || !postRow || postRow.is_deleted) {
      return errorResponse('Post not found', 404)
    }

    const { loadPostAuthorAccess } = await import('@/lib/privacy/access')
    const postAccess = await loadPostAuthorAccess(user.id, postId, supabase)
    if (!postAccess.allowed) return errorResponse('Post not found', 404)

    if (postRow.author_id === user.id) {
      return errorResponse('You cannot save your own post', 400)
    }

    const { data: existing } = await supabase
      .from('post_saves')
      .select('id')
      .eq('post_id', postId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (existing) {
      const { error: delErr } = await supabase
        .from('post_saves')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id)
      if (delErr) return errorResponse(delErr.message, 400)
      return jsonResponse({ saved: false, collection_id: null })
    }

    const collectionCheck = await assertOwnCollection(supabase, user.id, collectionId)
    if (!collectionCheck.ok) return errorResponse(collectionCheck.message, collectionCheck.status)

    const { error: insErr } = await supabase
      .from('post_saves')
      .insert({ post_id: postId, user_id: user.id, collection_id: collectionId })
    if (insErr) return errorResponse(insErr.message, 400)

    return jsonResponse({ saved: true, collection_id: collectionId })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to update saved post', 500)
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await readOptionalJson(request)
    const collectionId = parseCollectionId(body.collection_id)
    if (!collectionId) return errorResponse('Choose a collection', 400)

    const { data: existing } = await supabase
      .from('post_saves')
      .select('id, collection_id')
      .eq('post_id', postId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!existing) return errorResponse('Post is not saved', 404)
    if (existing.collection_id) return errorResponse('Post is already in a collection', 400)

    const collectionCheck = await assertOwnCollection(supabase, user.id, collectionId)
    if (!collectionCheck.ok) return errorResponse(collectionCheck.message, collectionCheck.status)

    const { data: updated, error } = await supabase
      .from('post_saves')
      .update({ collection_id: collectionId })
      .eq('post_id', postId)
      .eq('user_id', user.id)
      .select('id, collection_id')
      .maybeSingle()

    if (error) return errorResponse(error.message, 400)
    if (!updated || updated.collection_id !== collectionId) {
      return errorResponse('Could not add post to collection', 400)
    }
    return jsonResponse({ saved: true, collection_id: collectionId })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to add post to collection', 500)
  }
}
