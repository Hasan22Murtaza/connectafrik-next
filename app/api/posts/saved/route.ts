import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { POST_SELECT, formatPostsForClient } from '../format-posts-response'
import { isPostMediaType, resolvePostMediaType } from '@/shared/utils/postMediaType'

export async function GET(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '0', 10)
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 50)
    const mediaTypeParam = searchParams.get('media_type') || 'all'
    const collectionParam = searchParams.get('collection_id')

    if (mediaTypeParam !== 'all' && !isPostMediaType(mediaTypeParam)) {
      return errorResponse('Invalid media_type', 400)
    }

    let savesQuery = supabase
      .from('post_saves')
      .select('post_id, collection_id, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (collectionParam === 'uncategorized') {
      savesQuery = savesQuery.is('collection_id', null)
    } else if (collectionParam) {
      savesQuery = savesQuery.eq('collection_id', collectionParam)
    }

    const { data: savesData, error: savesError } = await savesQuery
    if (savesError) throw savesError

    if (!savesData || savesData.length === 0) {
      return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
    }

    const orderedIds = savesData.map((s) => s.post_id as string)
    const saveByPostId = new Map(
      savesData.map((s) => [s.post_id as string, s] as const)
    )

    const { data: postsData, error: postsError } = await supabase
      .from('posts')
      .select(POST_SELECT)
      .in('id', orderedIds)
      .eq('is_deleted', false)

    if (postsError) throw postsError

    type SavedPostRow = {
      id: string
      media_urls?: string[] | null
      media_type?: string | null
      content?: string | null
    }
    const byId = new Map(((postsData || []) as SavedPostRow[]).map((p) => [p.id, p]))
    const orderedPosts = orderedIds.map((id) => byId.get(id)).filter((post): post is SavedPostRow => Boolean(post))
    const result = (await formatPostsForClient(supabase, user.id, orderedPosts, { markAllSaved: true })) as SavedPostRow[]

    const filtered = result.filter((post) => {
      if (mediaTypeParam === 'all') return true
      return (
        resolvePostMediaType({
          mediaUrls: post.media_urls,
          content: post.content,
          previousType: post.media_type,
        }) === mediaTypeParam
      )
    }).map((post) => {
      const save = saveByPostId.get(post.id)
      return {
        ...post,
        collection_id: save?.collection_id ?? null,
        saved_at: save?.created_at ?? null,
      }
    })

    const from = Math.max(page, 0) * limit
    const pageItems = filtered.slice(from, from + limit)

    return jsonResponse({
      data: pageItems,
      page,
      pageSize: limit,
      hasMore: from + limit < filtered.length,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch saved posts'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    console.error('GET /api/posts/saved error:', err)
    return errorResponse(message, 500)
  }
}
