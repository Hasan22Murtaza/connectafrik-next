import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { sanitizePostBackgroundId } from '@/features/social/constants/postBackgrounds'
import { sanitizePostFeeling } from '@/features/social/utils/postFeeling'
import {
  replacePostTaggedUsers,
  sanitizeTaggedUserIds,
} from '@/features/social/utils/postTaggedUsers'
import { POST_SELECT, formatPostsForClient } from '../format-posts-response'
import { isVideoMediaUrl } from '@/shared/lib/mediaUrl'
import { filterToStreamVideosOnly } from '@/shared/lib/streamMediaFilter'
import { isPostCategory } from '@/shared/constants/postCategories'
import { resolvePostMediaType } from '@/shared/utils/postMediaType'
type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: postId } = await context.params
    let userId: string | null = null
    let supabase

    try {
      const auth = await getAuthenticatedUser(request)
      userId = auth.user.id
      supabase = auth.supabase
    } catch {
      supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      )
    }

    const { data: post, error } = await supabase
      .from('posts')
      .select(POST_SELECT)
      .eq('id', postId)
      .eq('is_deleted', false)
      .single()

    if (error || !post) {
      return errorResponse('Post not found', 404)
    }

    const formatted = await formatPostsForClient(supabase, userId, [post])
    const postData = formatted[0]
    if (!postData) {
      return errorResponse('Post not found', 404)
    }

    // Increment view count once per user. Skip the post author, and skip if the
    // same user has already been counted as a viewer before so repeat views
    // don't inflate views_count.
    let countedNewView = false
    if (userId && userId !== post.author_id) {
      const svc = createServiceClient()

      const { count: priorViews } = await svc
        .from('user_events')
        .select('user_id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('post_id', postId)
        .eq('event_type', 'view')

      if ((priorViews ?? 0) === 0) {
        countedNewView = true
        svc.from('posts')
          .update({ views_count: (post.views_count || 0) + 1 })
          .eq('id', postId)
          .then(({ error: viewErr }) => {
            if (viewErr) console.error('Failed to increment views:', viewErr.message)
          })
      }
    }

    return jsonResponse({
      data: {
        ...postData,
        views_count: (postData.views_count || 0) + (countedNewView ? 1 : 0),
      },
    })
  } catch (error: any) {
    return errorResponse(error.message || 'Failed to fetch post', 500)
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await request.json()

    const { data: existing, error: existingError } = await supabase
      .from('posts')
      .select('media_urls, media_type, content')
      .eq('id', postId)
      .eq('author_id', user.id)
      .maybeSingle()

    if (existingError || !existing) {
      return errorResponse('Post not found or you are not the author', 404)
    }

    const allowedFields = ['content', 'category', 'media_urls', 'media_type', 'tags', 'location', 'background_id', 'visibility', 'feeling']
    const updates: Record<string, any> = {}
    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        updates[key] = body[key]
      }
    }

    if (updates.category !== undefined) {
      if (!isPostCategory(updates.category)) {
        return errorResponse('Invalid category', 400)
      }
    }

    if (updates.visibility !== undefined) {
      if (!['public', 'friends', 'only_me', 'private'].includes(updates.visibility)) {
        return errorResponse('Invalid visibility. Use public, friends, or only_me', 400)
      }
      // Normalize legacy "private" → "friends"
      if (updates.visibility === 'private') updates.visibility = 'friends'
    }

    if (updates.background_id !== undefined) {
      updates.background_id = sanitizePostBackgroundId(updates.background_id)
    }

    if (updates.feeling !== undefined) {
      updates.feeling = sanitizePostFeeling(updates.feeling)
    }

    if (updates.media_urls !== undefined) {
      const incoming = Array.isArray(updates.media_urls) ? updates.media_urls : []
      const filtered = filterToStreamVideosOnly(incoming)
      if (
        incoming.some(
          (u: unknown) =>
            typeof u === 'string' && isVideoMediaUrl(u) && !filtered.includes(u.trim())
        )
      ) {
        return errorResponse(
          'Videos must be uploaded to Bunny Stream (playlist.m3u8). Storage MP4 URLs are not allowed.',
          400
        )
      }
      updates.media_urls = filtered
      if (updates.media_type === 'video' && !filtered.some(isVideoMediaUrl)) {
        updates.media_type = filtered.length > 0 ? 'image' : 'none'
      }
    }
    const mergedUrls = updates.media_urls !== undefined ? updates.media_urls : (existing.media_urls || [])
    const mergedContent = updates.content !== undefined ? updates.content : existing.content
    if (
      updates.media_urls !== undefined ||
      updates.media_type !== undefined ||
      updates.content !== undefined
    ) {
      updates.media_type = resolvePostMediaType({
        mediaUrls: Array.isArray(mergedUrls) ? mergedUrls : [],
        content: typeof mergedContent === 'string' ? mergedContent : existing.content,
        previousType: updates.media_type !== undefined ? updates.media_type : existing.media_type,
      })
    }
    const mergedType = updates.media_type !== undefined ? updates.media_type : (existing.media_type || 'none')
    const effectiveHasMedia =
      (Array.isArray(mergedUrls) && mergedUrls.length > 0) ||
      mergedType === 'image' ||
      mergedType === 'video'
    if (effectiveHasMedia) {
      updates.background_id = null
    }

    const hasTaggedUsersUpdate = body.tagged_user_ids !== undefined
    let resolvedTaggedIds: string[] | null = null
    if (hasTaggedUsersUpdate) {
      resolvedTaggedIds = await sanitizeTaggedUserIds(supabase, user.id, body.tagged_user_ids)
    }

    if (Object.keys(updates).length === 0 && !hasTaggedUsersUpdate) {
      return errorResponse('No valid fields to update', 400)
    }

    let post = existing as any
    if (Object.keys(updates).length > 0) {
      const { data: updated, error } = await supabase
        .from('posts')
        .update(updates)
        .eq('id', postId)
        .eq('author_id', user.id)
        .select(POST_SELECT)
        .single()

      if (error) {
        return errorResponse(error.message, 400)
      }

      if (!updated) {
        return errorResponse('Post not found or you are not the author', 404)
      }
      post = updated
    } else {
      const { data: current, error } = await supabase
        .from('posts')
        .select(POST_SELECT)
        .eq('id', postId)
        .eq('author_id', user.id)
        .single()
      if (error || !current) {
        return errorResponse('Post not found or you are not the author', 404)
      }
      post = current
    }

    let taggedUsers: {
      id: string
      username: string
      full_name: string
      avatar_url: string | null
    }[] = []
    if (resolvedTaggedIds) {
      try {
        await replacePostTaggedUsers(supabase, postId, resolvedTaggedIds)
        if (resolvedTaggedIds.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id, username, full_name, avatar_url')
            .in('id', resolvedTaggedIds)
          taggedUsers = (profiles || []).map((p) => ({
            id: p.id,
            username: p.username,
            full_name: p.full_name,
            avatar_url: p.avatar_url ?? null,
          }))
        }
      } catch (tagErr: any) {
        return errorResponse(tagErr?.message || 'Failed to update tagged people', 400)
      }
    } else {
      const formatted = await formatPostsForClient(supabase, user.id, [post])
      taggedUsers = formatted[0]?.tagged_users ?? []
    }

    return jsonResponse({
      data: {
        id: post.id,
        author_id: post.author_id,
        content: post.content,
        category: post.category,
        tags: post.tags,
        visibility: post.visibility ?? 'public',
        media_urls: post.media_urls,
        media_type: post.media_type,
        likes_count: post.likes_count ?? 0,
        comments_count: Array.isArray(post.comments) && post.comments.length > 0
          ? post.comments[0].count
          : (post.comments_count ?? 0),
        shares_count: post.shares_count ?? 0,
        views_count: post.views_count ?? 0,
        location: post.location,
        background_id: post.background_id ?? null,
        feeling: post.feeling ?? null,
        tagged_users: taggedUsers,
        created_at: post.created_at,
        author: post.author ? {
          id: post.author.id,
          username: post.author.username,
          full_name: post.author.full_name,
          avatar_url: post.author.avatar_url,
          country: post.author.country,
        } : null,
        isLiked: false,
        isShare: false,
      },
    })
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to update post', 500)
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)

    const { error } = await supabase
      .from('posts')
      .update({ is_deleted: true })
      .eq('id', postId)
      .eq('author_id', user.id)

    if (error) {
      return errorResponse(error.message, 400)
    }

    return jsonResponse({ success: true })
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to delete post', 500)
  }
}
