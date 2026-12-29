import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { sanitizePostBackgroundId } from '@/features/social/constants/postBackgrounds'
import { isVideoMediaUrl } from '@/shared/lib/mediaUrl'
import { filterToStreamVideosOnly } from '@/shared/lib/streamMediaFilter'
import { resolvePostMediaType } from '@/shared/utils/postMediaType'
type RouteContext = { params: Promise<{ id: string; postId: string }> }

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await request.json()

    const updates: Record<string, unknown> = {}
    if (body.title !== undefined) updates.title = body.title
    if (body.content !== undefined) updates.content = body.content
    let hasMedia = Array.isArray(body.media_urls) && body.media_urls.length > 0
    if (Array.isArray(body.media_urls)) {
      const incoming = body.media_urls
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
      hasMedia = filtered.length > 0
    }
    if (body.background_id !== undefined) {
      // Decorative backgrounds only apply to text-only posts.
      updates.background_id = hasMedia ? null : sanitizePostBackgroundId(body.background_id)
    }

    if (Object.keys(updates).length === 0) {
      return errorResponse('No valid fields to update', 400)
    }

    const { data: existingPost } = await supabase
      .from('group_posts')
      .select('title, content, media_urls, media_type')
      .eq('id', postId)
      .eq('author_id', user.id)
      .maybeSingle()

    if (!existingPost) {
      return errorResponse('Post not found or you are not the author', 404)
    }

    const mergedUrls = Array.isArray(updates.media_urls)
      ? (updates.media_urls as string[])
      : Array.isArray(existingPost.media_urls)
        ? existingPost.media_urls
        : []
    updates.media_type = resolvePostMediaType({
      mediaUrls: mergedUrls,
      content: typeof updates.content === 'string' ? updates.content : existingPost.content,
      extraText: typeof updates.title === 'string' ? updates.title : existingPost.title,
      previousType: typeof body.media_type === 'string' ? body.media_type : existingPost.media_type,
    })

    const { data: post, error } = await supabase
      .from('group_posts')
      .update(updates)
      .eq('id', postId)
      .eq('author_id', user.id)
      .select()
      .single()

    if (error) {
      return errorResponse(error.message, 400)
    }

    if (!post) {
      return errorResponse('Post not found or you are not the author', 404)
    }

    return jsonResponse({ data: post })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to update post', 500)
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { postId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)

    const { error } = await supabase
      .from('group_posts')
      .update({ is_deleted: true })
      .eq('id', postId)
      .eq('author_id', user.id)

    if (error) {
      return errorResponse(error.message, 400)
    }

    return jsonResponse({ success: true })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to delete post', 500)
  }
}
