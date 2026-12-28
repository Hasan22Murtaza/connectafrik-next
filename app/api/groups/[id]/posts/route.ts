import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { sanitizePostBackgroundId } from '@/features/social/constants/postBackgrounds'
import { canModerateGroupContent, isGroupStaffRole } from '@/lib/groups/roles'
import { attachGroupPostShares } from '@/lib/groups/groupPostShares'
import { isVideoMediaUrl } from '@/shared/lib/mediaUrl'
import { filterToStreamVideosOnly } from '@/shared/lib/streamMediaFilter'
import { resolvePostMediaType } from '@/shared/utils/postMediaType'
import { attachGroupPostSavedFlag, loadGroupPostSavedIds } from '@/lib/saved/groupPostSaves'
type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: groupId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '0', 10)
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '10', 10) || 10, 1), 50)
    const from = page * limit
    const to = from + limit - 1

    const { data: actorMembership } = await supabase
      .from('group_memberships')
      .select('role, status')
      .eq('group_id', groupId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()

    const isStaff = canModerateGroupContent(actorMembership?.role)

    let postsQuery = supabase
      .from('group_posts')
      .select('*, group_post_comments(count)')
      .eq('group_id', groupId)
      .eq('is_deleted', false)

    if (!isStaff) {
      postsQuery = postsQuery.or(
        `and(moderation_status.eq.approved,is_hidden.eq.false),author_id.eq.${user.id}`
      )
    }

    const { data: postsData, error: postsError } = await postsQuery
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (postsError) {
      return errorResponse(postsError.message, 400)
    }

    const posts = postsData || []
    if (posts.length === 0) {
      return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
    }

    const authorIds = [...new Set(posts.map((p: { author_id: string }) => p.author_id))]
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url, country')
      .in('id', authorIds)

    const profileMap = new Map((profiles || []).map((p: { id: string }) => [p.id, p]))
    const postsWithShares = await attachGroupPostShares(supabase, posts)
    const savedIds = await loadGroupPostSavedIds(
      supabase,
      user.id,
      posts.map((p: { id: string }) => p.id)
    )

    const { data: reactionsData } = await supabase
      .from('group_post_reactions')
      .select('group_post_id, user_id, reaction_type')
      .in('group_post_id', posts.map((p: { id: string }) => p.id))

    const likedPostIds = new Set(
      (reactionsData || [])
        .filter((r: { user_id: string }) => r.user_id === user.id)
        .map((r: { group_post_id: string }) => r.group_post_id)
    )

    const reactingUserIds = [...new Set((reactionsData || []).map((r: { user_id: string }) => r.user_id))]
    const { data: reactingProfilesData } = reactingUserIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .in('id', reactingUserIds)
      : { data: [] as any[] }
    const reactingProfilesMap = new Map(
      (reactingProfilesData || []).map((profile: any) => [profile.id, profile])
    )

    const reactionsMap = new Map<string, { groups: Record<string, any>; totalCount: number }>()
    for (const reaction of reactionsData || []) {
      const postId = reaction.group_post_id as string
      const reactionType = reaction.reaction_type as string
      if (!reactionsMap.has(postId)) {
        reactionsMap.set(postId, { groups: {}, totalCount: 0 })
      }
      const entry = reactionsMap.get(postId)!
      if (!entry.groups[reactionType]) {
        entry.groups[reactionType] = {
          type: reactionType,
          count: 0,
          users: [],
          currentUserReacted: false,
        }
      }
      entry.groups[reactionType].count += 1
      entry.totalCount += 1
      if (reaction.user_id === user.id) {
        entry.groups[reactionType].currentUserReacted = true
      }
      const reactingProfile = reactingProfilesMap.get(reaction.user_id)
      if (reactingProfile) {
        entry.groups[reactionType].users.push({
          id: reactingProfile.id,
          username: reactingProfile.username || '',
          full_name: reactingProfile.full_name || 'Unknown',
          avatar_url: reactingProfile.avatar_url || null,
        })
      }
    }

    const result = attachGroupPostSavedFlag(postsWithShares.map((post: {
      id: string
      author_id: string
      shared_post: unknown
      shared_group_post: unknown
      group_post_comments?: { count: number }[]
      [key: string]: unknown
    }) => {
      const realCommentCount =
        Array.isArray(post.group_post_comments) && post.group_post_comments.length > 0
          ? post.group_post_comments[0].count
          : (post.comments_count ?? 0)
      const { group_post_comments: _, ...rest } = post
      const postReactions = reactionsMap.get(post.id)
      const reactionGroupsArray = postReactions
        ? Object.values(postReactions.groups).sort((a: any, b: any) => b.count - a.count)
        : []
      return {
        ...rest,
        media_urls: filterToStreamVideosOnly(
          Array.isArray(rest.media_urls) ? (rest.media_urls as string[]) : []
        ),
        author: profileMap.get(post.author_id) ?? null,
        shared_post: post.shared_post,
        shared_group_post: post.shared_group_post,
        comments_count: realCommentCount,
        isLiked: likedPostIds.has(post.id),
        reactions: reactionGroupsArray,
        reactions_total_count: postReactions?.totalCount ?? 0,
        media_type: resolvePostMediaType({
          mediaUrls: Array.isArray(rest.media_urls) ? (rest.media_urls as string[]) : [],
          content: typeof rest.content === 'string' ? rest.content : '',
          extraText: typeof rest.title === 'string' ? rest.title : '',
          previousType: typeof rest.media_type === 'string' ? rest.media_type : null,
        }),
      }
    }), savedIds)

    return jsonResponse({
      data: result,
      page,
      pageSize: limit,
      hasMore: posts.length === limit,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to fetch group posts', 500)
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: groupId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await request.json()

    const { title, content, post_type, media_urls } = body
    const sharedPostId =
      typeof body.shared_post_id === 'string' ? body.shared_post_id : null
    const sharedGroupPostId =
      typeof body.shared_group_post_id === 'string'
        ? body.shared_group_post_id
        : null
    const submittedContent = typeof content === 'string' ? content.trim() : ''
    const submittedTitle = typeof title === 'string' ? title.trim() : ''
    const hasSharedPost = Boolean(sharedPostId || sharedGroupPostId)
    const normalizedTitle =
      hasSharedPost && submittedTitle.length < 5 ? 'Shared post' : submittedTitle
    const shareContentPrefix = 'Shared post\n\n'
    const normalizedContent = hasSharedPost
      ? submittedContent
        ? `${shareContentPrefix}${submittedContent}`
        : 'Shared post'
      : submittedContent

    if (
      (body.shared_post_id != null && !sharedPostId) ||
      (body.shared_group_post_id != null && !sharedGroupPostId) ||
      (sharedPostId && sharedGroupPostId)
    ) {
      return errorResponse('Invalid shared post reference', 400)
    }

    if (normalizedTitle.length < 5 || normalizedTitle.length > 200) {
      return errorResponse('Title must be between 5 and 200 characters', 400)
    }

    if (normalizedContent.length < 10 || normalizedContent.length > 5000) {
      return errorResponse('Content must be between 10 and 5000 characters', 400)
    }

    const serviceClient = createServiceClient()
    const [{ data: actorMembership }, { data: group }] = await Promise.all([
      serviceClient
        .from('group_memberships')
        .select('role, status, posting_restricted')
        .eq('group_id', groupId)
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle(),
      serviceClient
        .from('groups')
        .select('id, require_post_approval')
        .eq('id', groupId)
        .maybeSingle(),
    ])

    if (!actorMembership) {
      return errorResponse('Only group members can post', 403)
    }

    if (sharedPostId) {
      const { data: sourcePost, error: sourcePostError } = await supabase
        .from('posts')
        .select('id')
        .eq('id', sharedPostId)
        .eq('is_deleted', false)
        .maybeSingle()

      if (sourcePostError) {
        return errorResponse(sourcePostError.message, 400)
      }
      if (!sourcePost) {
        return errorResponse('Post not found or unavailable', 404)
      }
    }

    if (sharedGroupPostId) {
      const { data: sourcePost, error: sourcePostError } = await supabase
        .from('group_posts')
        .select('id')
        .eq('id', sharedGroupPostId)
        .eq('is_deleted', false)
        .maybeSingle()

      if (sourcePostError) {
        return errorResponse(sourcePostError.message, 400)
      }
      if (!sourcePost) {
        return errorResponse('Group post not found or unavailable', 404)
      }
    }

    const isStaff = isGroupStaffRole(actorMembership.role)
    if (actorMembership.posting_restricted && !isStaff) {
      return errorResponse('You are restricted from posting in this group', 403)
    }

    const requiresApproval = Boolean(group?.require_post_approval) && !isStaff
    const moderationStatus = requiresApproval ? 'pending' : 'approved'

    const incomingMedia = Array.isArray(media_urls) ? media_urls : []
    const normalizedMedia = filterToStreamVideosOnly(incomingMedia)
    if (
      incomingMedia.some(
        (u: unknown) =>
          typeof u === 'string' && isVideoMediaUrl(u) && !normalizedMedia.includes(u.trim())
      )
    ) {
      return errorResponse(
        'Videos must be uploaded to Bunny Stream (playlist.m3u8). Storage MP4 URLs are not allowed.',
        400
      )
    }
    // Decorative backgrounds only apply to text-only posts.
    const background_id =
      normalizedMedia.length > 0 ? null : sanitizePostBackgroundId(body.background_id)
    const media_type = resolvePostMediaType({
      mediaUrls: normalizedMedia,
      content: normalizedContent,
      extraText: normalizedTitle,
      previousType: typeof body.media_type === 'string' ? body.media_type : null,
    })

    const { data: post, error: insertError } = await serviceClient
      .from('group_posts')
      .insert({
        group_id: groupId,
        author_id: user.id,
        title: normalizedTitle,
        content: normalizedContent,
        post_type: post_type ?? 'discussion',
        media_urls: normalizedMedia,
        media_type,
        shared_post_id: sharedPostId,
        shared_group_post_id: sharedGroupPostId,
        background_id,
        likes_count: 0,
        comments_count: 0,
        is_pinned: false,
        is_deleted: false,
        moderation_status: moderationStatus,
        is_hidden: false,
        is_restricted: false,
      })
      .select()
      .single()

    if (insertError) {
      return errorResponse(insertError.message, 400)
    }

    const { data: authorProfile } = await supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url, country')
      .eq('id', user.id)
      .single()

    return jsonResponse(
      { data: { ...post, author: authorProfile ?? null } },
      201
    )
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to create group post', 500)
  }
}
