import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { POST_SELECT, formatPostsForClient } from '@/app/api/posts/format-posts-response'
import { attachGroupPostShares } from '@/lib/groups/groupPostShares'
import { loadSaveCollectionNames } from '@/lib/saved/collections'
import { isPostMediaType, resolvePostMediaType } from '@/shared/utils/postMediaType'
import { filterToStreamVideosOnly } from '@/shared/lib/streamMediaFilter'

type SavedPost = {
  id: string
  content?: string | null
  media_urls?: string[] | null
  media_type?: string | null
  author?: { full_name?: string | null; username?: string | null } | null
  [key: string]: unknown
}

type GroupPostRow = {
  id: string
  author_id: string
  title?: string | null
  content?: string | null
  media_urls?: string[] | null
  media_type?: string | null
  comments_count?: number | null
  group_post_comments?: { count: number }[]
  group?: { id: string; name: string; avatar_url?: string | null } | null
  shared_post_id?: string | null
  shared_group_post_id?: string | null
}

type SavedItem =
  | {
      kind: 'post'
      saved_at: string
      collection_id: string | null
      collection_name: string | null
      media_type: string
      post: SavedPost
    }
  | {
      kind: 'group_post'
      saved_at: string
      collection_id: string | null
      collection_name: string | null
      media_type: string
      post: Record<string, unknown>
    }

function matchesSearch(text: string, query: string): boolean {
  if (!query) return true
  return text.toLowerCase().includes(query)
}

export async function GET(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const { searchParams } = new URL(request.url)
    const page = Math.max(parseInt(searchParams.get('page') || '0', 10) || 0, 0)
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 50)
    const mediaTypeParam = searchParams.get('media_type') || 'all'
    const collectionParam = searchParams.get('collection_id')
    const sort = searchParams.get('sort') === 'oldest' ? 'oldest' : 'recent'
    const query = (searchParams.get('q') || '').trim().toLowerCase()

    if (mediaTypeParam !== 'all' && !isPostMediaType(mediaTypeParam)) {
      return errorResponse('Invalid media_type', 400)
    }

    let postSavesQuery = supabase
      .from('post_saves')
      .select('post_id, collection_id, created_at')
      .eq('user_id', user.id)

    let groupSavesQuery = supabase
      .from('group_post_saves')
      .select('group_post_id, collection_id, created_at')
      .eq('user_id', user.id)

    if (collectionParam === 'uncategorized') {
      postSavesQuery = postSavesQuery.is('collection_id', null)
      groupSavesQuery = groupSavesQuery.is('collection_id', null)
    } else if (collectionParam) {
      postSavesQuery = postSavesQuery.eq('collection_id', collectionParam)
      groupSavesQuery = groupSavesQuery.eq('collection_id', collectionParam)
    }

    const [{ data: postSaves, error: postSavesError }, { data: groupSaves, error: groupSavesError }] =
      await Promise.all([postSavesQuery, groupSavesQuery])

    if (postSavesError) throw postSavesError
    if (groupSavesError) throw groupSavesError

    const postSaveRows = postSaves || []
    const groupSaveRows = groupSaves || []
    const collectionNames = await loadSaveCollectionNames(supabase, user.id, [
      ...postSaveRows.map((row) => row.collection_id as string | null),
      ...groupSaveRows.map((row) => row.collection_id as string | null),
    ])

    const postIds = postSaveRows.map((row) => row.post_id as string)
    const groupPostIds = groupSaveRows.map((row) => row.group_post_id as string)

    const [{ data: postsData, error: postsError }, { data: groupPostsData, error: groupPostsError }] =
      await Promise.all([
        postIds.length
          ? supabase.from('posts').select(POST_SELECT).in('id', postIds).eq('is_deleted', false)
          : Promise.resolve({ data: [] as SavedPost[], error: null }),
        groupPostIds.length
          ? supabase
              .from('group_posts')
              .select('*, group:groups(id, name, avatar_url), group_post_comments(count)')
              .in('id', groupPostIds)
              .eq('is_deleted', false)
          : Promise.resolve({ data: [] as GroupPostRow[], error: null }),
      ])

    if (postsError) throw postsError
    if (groupPostsError) throw groupPostsError

    const formattedPosts = (await formatPostsForClient(supabase, user.id, postsData || [], {
      markAllSaved: true,
    })) as SavedPost[]
    const postsById = new Map(formattedPosts.map((post) => [post.id, post]))

    const groupPosts = (groupPostsData || []) as GroupPostRow[]
    const authorIds = [...new Set(groupPosts.map((post) => post.author_id))]
    const { data: profiles } = authorIds.length
      ? await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url, country')
          .in('id', authorIds)
      : { data: [] as Array<{ id: string; username: string; full_name: string; avatar_url: string | null; country: string | null }> }
    const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]))
    const postsWithShares = await attachGroupPostShares(supabase, groupPosts)
    const groupPostsById = new Map(
      postsWithShares.map((post) => {
        const mediaUrls = filterToStreamVideosOnly(Array.isArray(post.media_urls) ? post.media_urls : [])
        const commentCount =
          Array.isArray(post.group_post_comments) && post.group_post_comments.length > 0
            ? post.group_post_comments[0].count
            : post.comments_count ?? 0
        const rest = { ...post }
        delete rest.group_post_comments
        return [
          post.id,
          {
            ...rest,
            media_urls: mediaUrls,
            media_type: resolvePostMediaType({
              mediaUrls,
              content: post.content,
              extraText: post.title,
              previousType: post.media_type,
            }),
            comments_count: commentCount,
            author: profileMap.get(post.author_id) ?? null,
            is_saved: true,
            isLiked: false,
          },
        ] as const
      })
    )

    const items: SavedItem[] = []

    for (const save of postSaveRows) {
      const post = postsById.get(save.post_id as string)
      if (!post) continue
      const mediaType = resolvePostMediaType({
        mediaUrls: post.media_urls,
        content: post.content,
        previousType: post.media_type,
      })
      if (mediaTypeParam !== 'all' && mediaType !== mediaTypeParam) continue
      const haystack = `${post.content || ''} ${post.author?.full_name || ''} ${post.author?.username || ''}`
      if (!matchesSearch(haystack, query)) continue
      items.push({
        kind: 'post',
        saved_at: save.created_at as string,
        collection_id: (save.collection_id as string | null) ?? null,
        collection_name: save.collection_id ? collectionNames.get(save.collection_id as string) ?? null : null,
        media_type: mediaType,
        post: { ...post, media_type: mediaType, is_saved: true },
      })
    }

    for (const save of groupSaveRows) {
      const post = groupPostsById.get(save.group_post_id as string)
      if (!post) continue
      const mediaType = String(post.media_type || 'none')
      if (mediaTypeParam !== 'all' && mediaType !== mediaTypeParam) continue
      const author = post.author as { full_name?: string | null } | null
      const group = post.group as { name?: string | null } | null
      const haystack = `${post.title || ''} ${post.content || ''} ${author?.full_name || ''} ${group?.name || ''}`
      if (!matchesSearch(haystack, query)) continue
      items.push({
        kind: 'group_post',
        saved_at: save.created_at as string,
        collection_id: (save.collection_id as string | null) ?? null,
        collection_name: save.collection_id ? collectionNames.get(save.collection_id as string) ?? null : null,
        media_type: mediaType,
        post,
      })
    }

    items.sort((a, b) => {
      const delta = new Date(a.saved_at).getTime() - new Date(b.saved_at).getTime()
      return sort === 'oldest' ? delta : -delta
    })

    const from = page * limit
    const pageItems = items.slice(from, from + limit)

    return jsonResponse({
      data: pageItems,
      page,
      pageSize: limit,
      hasMore: from + limit < items.length,
      total: items.length,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch saved items'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    console.error('GET /api/saved error:', err)
    return errorResponse(message, 500)
  }
}
