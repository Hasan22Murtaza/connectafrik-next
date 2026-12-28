import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { assertOwnCollection, parseCollectionId, readOptionalJson } from '@/lib/saved/collections'

type RouteContext = { params: Promise<{ id: string; postId: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: groupId, postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await readOptionalJson(request)
    const collectionId = parseCollectionId(body.collection_id)

    const { data: membership } = await supabase
      .from('group_memberships')
      .select('status')
      .eq('group_id', groupId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()

    if (!membership) {
      return errorResponse('Only group members can save this post', 403)
    }

    const { data: postRow, error: postErr } = await supabase
      .from('group_posts')
      .select('id, author_id, group_id, is_deleted, is_hidden, moderation_status')
      .eq('id', postId)
      .eq('group_id', groupId)
      .maybeSingle()

    if (postErr || !postRow || postRow.is_deleted) {
      return errorResponse('Post not found', 404)
    }

    if (postRow.author_id === user.id) {
      return errorResponse('You cannot save your own post', 400)
    }

    if (postRow.is_hidden || (postRow.moderation_status && postRow.moderation_status !== 'approved')) {
      return errorResponse('Post not found', 404)
    }

    const { data: existing } = await supabase
      .from('group_post_saves')
      .select('id')
      .eq('group_post_id', postId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (existing) {
      const { error: delErr } = await supabase
        .from('group_post_saves')
        .delete()
        .eq('group_post_id', postId)
        .eq('user_id', user.id)
      if (delErr) return errorResponse(delErr.message, 400)
      return jsonResponse({ saved: false, collection_id: null })
    }

    const collectionCheck = await assertOwnCollection(supabase, user.id, collectionId)
    if (!collectionCheck.ok) return errorResponse(collectionCheck.message, collectionCheck.status)

    const { error: insErr } = await supabase.from('group_post_saves').insert({
      group_post_id: postId,
      user_id: user.id,
      collection_id: collectionId,
    })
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
    const { postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await readOptionalJson(request)
    const collectionId = parseCollectionId(body.collection_id)
    if (!collectionId) return errorResponse('Choose a collection', 400)

    const { data: existing } = await supabase
      .from('group_post_saves')
      .select('id, collection_id')
      .eq('group_post_id', postId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!existing) return errorResponse('Post is not saved', 404)
    if (existing.collection_id) return errorResponse('Post is already in a collection', 400)

    const collectionCheck = await assertOwnCollection(supabase, user.id, collectionId)
    if (!collectionCheck.ok) return errorResponse(collectionCheck.message, collectionCheck.status)

    const { data: updated, error } = await supabase
      .from('group_post_saves')
      .update({ collection_id: collectionId })
      .eq('group_post_id', postId)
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
