import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient, getAccessTokenFromRequest } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { applyStreamOnlyVideoFilter } from '@/lib/reels/listHelpers'
import { isBunnyStreamVideoUrl } from '@/shared/lib/mediaUrl'

const REEL_SELECT = `
  id, author_id, title, description, video_url, thumbnail_url, duration, aspect_ratio,
  category, tags, likes_count, comments_count, shares_count, views_count, saves_count,
  reposts_count, is_public, is_featured, engagement_score, created_at, updated_at,
  profiles:profiles!reels_author_id_fkey(username, full_name, avatar_url)
`

const REEL_SELECT_LOCATION = `
  id, author_id, title, description, video_url, thumbnail_url, duration, aspect_ratio,
  category, tags, likes_count, comments_count, shares_count, views_count, saves_count,
  reposts_count, is_public, is_featured, engagement_score, created_at, updated_at,
  profiles:profiles!reels_author_id_fkey!inner(username, full_name, avatar_url, country)
`

async function authorIdsMatchingCountry(
  supabase: ReturnType<typeof createServiceClient>,
  authorIds: string[],
  country: string
): Promise<{ ids: string[]; error: string | null }> {
  if (authorIds.length === 0) return { ids: [], error: null }
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .in('id', authorIds)
    .ilike('country', `%${country}%`)
  if (error) return { ids: [], error: error.message }
  return { ids: (data ?? []).map((r: { id: string }) => r.id), error: null }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = createServiceClient()

    let userId: string | null = null
    try {
      const auth = await getAuthenticatedUser(request)
      userId = auth.user.id
    } catch {
      // Anonymous access
    }

    const { searchParams } = new URL(request.url)
    const FEEDS = ['foryou', 'explore', 'following', 'mine'] as const
    type FeedType = (typeof FEEDS)[number]
    const rawFeed = searchParams.get('feed')
    const feed = rawFeed && FEEDS.includes(rawFeed as FeedType) ? (rawFeed as FeedType) : null

    const category = searchParams.get('category') || undefined
    let author_id = searchParams.get('author_id') || undefined
    let followingFeed = searchParams.get('following') === 'true'
    if (feed === 'following') followingFeed = true
    if (feed === 'mine' && userId) {
      author_id = userId
    }

    const is_featured = searchParams.get('is_featured')
    const min_duration = searchParams.get('min_duration')
    const max_duration = searchParams.get('max_duration')
    const tagsParam = searchParams.get('tags')
    const tags = tagsParam ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean) : undefined
    const search = searchParams.get('search') || undefined
    const country = searchParams.get('country')?.trim() || undefined
    // lat / lng / radius_km accepted for parity with marketplace; author coords not stored yet
    const sortFieldExplicit = searchParams.has('sort_field')
    let sort_field = searchParams.get('sort_field') || 'created_at'
    const sort_order = searchParams.get('sort_order') || 'desc'
    if (feed === 'foryou' && !sortFieldExplicit) {
      sort_field = 'engagement_score'
    }
    const parsedLimit = parseInt(searchParams.get('limit') || '10', 10)
    const parsedPage = parseInt(searchParams.get('page') || '0', 10)
    const limit = Number.isNaN(parsedLimit) ? 10 : Math.min(Math.max(parsedLimit, 1), 100)
    const page = Number.isNaN(parsedPage) ? 0 : Math.max(parsedPage, 0)
    const from = page * limit
    const to = from + limit - 1
    const reelSelect = country ? REEL_SELECT_LOCATION : REEL_SELECT

    if (feed === 'mine' && !userId) {
      return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
    }

    if (followingFeed) {
      if (!userId) {
        return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
      }
      const { data: followsRows, error: followsErr } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', userId)
      if (followsErr) return errorResponse(followsErr.message, 400)
      let followingIds = [...new Set((followsRows ?? []).map((r: { following_id: string }) => r.following_id))]
      if (followingIds.length === 0) {
        return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
      }
      if (country) {
        const matched = await authorIdsMatchingCountry(supabase, followingIds, country)
        if (matched.error) return errorResponse(matched.error, 400)
        followingIds = matched.ids
        if (followingIds.length === 0) {
          return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
        }
      }

      let fq = applyStreamOnlyVideoFilter(
        supabase
          .from('reels')
          .select(reelSelect, { count: 'exact' })
          .eq('is_deleted', false)
          .eq('is_public', true)
          .in('author_id', followingIds)
      )

      let allowedCategories: string[] | null = null
      if (userId) {
        const { getReelsCategoryFilterForUser } = await import('@/lib/family')
        allowedCategories = await getReelsCategoryFilterForUser(supabase, userId)
      }
      if (Array.isArray(allowedCategories)) {
        if (allowedCategories.length === 0) {
          return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
        }
        if (category) {
          if (!allowedCategories.map((c) => c.toLowerCase()).includes(category.toLowerCase())) {
            return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
          }
          fq = fq.eq('category', category)
        } else {
          fq = fq.in('category', allowedCategories)
        }
      } else if (category) {
        fq = fq.eq('category', category)
      }
      if (is_featured !== undefined && is_featured !== '') fq = fq.eq('is_featured', is_featured === 'true')
      if (min_duration != null && min_duration !== '') fq = fq.gte('duration', parseInt(min_duration, 10))
      if (max_duration != null && max_duration !== '') fq = fq.lte('duration', parseInt(max_duration, 10))
      if (tags && tags.length > 0) fq = fq.overlaps('tags', tags)
      if (search) fq = fq.or(`title.ilike.%${search}%,description.ilike.%${search}%`)
      if (country) fq = fq.ilike('profiles.country', `%${country}%`)

      fq = fq.order(sort_field, { ascending: sort_order === 'asc' }).range(from, to)
      const { data: fData, error: fError } = await fq
      if (fError) return errorResponse(fError.message, 400)
      const reels = fData ?? []
      let followingSet = new Set<string>()
      let savedSet = new Set<string>()
      let likedSet = new Set<string>()
      let repostedSet = new Set<string>()
      let sharedSet = new Set<string>()
      let viewedSet = new Set<string>()
      if (userId && reels.length > 0) {
        const authorIds = [...new Set(reels.map((r: { author_id: string }) => r.author_id).filter((id: string) => id !== userId))]
        const reelIds = [...new Set(reels.map((r: { id: string }) => r.id))]
        if (authorIds.length > 0) {
          const { data: followsData } = await supabase
            .from('follows')
            .select('following_id')
            .eq('follower_id', userId)
            .in('following_id', authorIds)
          if (followsData) followingSet = new Set(followsData.map((f: { following_id: string }) => f.following_id))
        }
        if (reelIds.length > 0) {
          const [savesData, likesData, repostsData, sharesData, viewsData] = await Promise.all([
            supabase.from('reel_saves').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
            supabase.from('reel_likes').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
            supabase.from('reel_reposts').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
            supabase.from('reel_shares').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
            supabase.from('reel_views').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
          ])
          if (savesData.data) savedSet = new Set(savesData.data.map((s: { reel_id: string }) => s.reel_id))
          if (likesData.data) likedSet = new Set(likesData.data.map((s: { reel_id: string }) => s.reel_id))
          if (repostsData.data) repostedSet = new Set(repostsData.data.map((s: { reel_id: string }) => s.reel_id))
          if (sharesData.data) sharedSet = new Set(sharesData.data.map((s: { reel_id: string }) => s.reel_id))
          if (viewsData.data) viewedSet = new Set(viewsData.data.map((s: { reel_id: string }) => s.reel_id))
        }
      }
      const result = reels.map((reel: Record<string, unknown>) => ({
        ...reel,
        is_following: userId && userId !== reel.author_id ? followingSet.has(reel.author_id as string) : false,
        is_saved: userId ? savedSet.has(reel.id as string) : false,
        is_liked: userId ? likedSet.has(reel.id as string) : false,
        is_reposted: userId ? repostedSet.has(reel.id as string) : false,
        is_shared: userId ? sharedSet.has(reel.id as string) : false,
        is_viewed: userId ? viewedSet.has(reel.id as string) : false,
      }))
      return jsonResponse({ data: result, page, pageSize: limit, hasMore: result.length === limit })
    }

    const viewingOwnReels = !!(userId && author_id && author_id === userId)

    let query = applyStreamOnlyVideoFilter(
      supabase.from('reels').select(reelSelect, { count: 'exact' }).eq('is_deleted', false)
    )

    if (!viewingOwnReels) {
      query = query.eq('is_public', true)
    }

    let allowedCategories: string[] | null = null
    if (userId) {
      const { getReelsCategoryFilterForUser } = await import('@/lib/family')
      allowedCategories = await getReelsCategoryFilterForUser(supabase, userId)
    }
    if (Array.isArray(allowedCategories)) {
      if (allowedCategories.length === 0) {
        return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
      }
      if (category) {
        if (!allowedCategories.map((c) => c.toLowerCase()).includes(category.toLowerCase())) {
          return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
        }
        query = query.eq('category', category)
      } else {
        query = query.in('category', allowedCategories)
      }
    } else if (category) {
      query = query.eq('category', category)
    }
    if (author_id) query = query.eq('author_id', author_id)
    if (is_featured !== undefined && is_featured !== '') query = query.eq('is_featured', is_featured === 'true')
    if (min_duration != null && min_duration !== '') query = query.gte('duration', parseInt(min_duration, 10))
    if (max_duration != null && max_duration !== '') query = query.lte('duration', parseInt(max_duration, 10))
    if (tags && tags.length > 0) query = query.overlaps('tags', tags)
    if (search) query = query.or(`title.ilike.%${search}%,description.ilike.%${search}%`)
    if (country) query = query.ilike('profiles.country', `%${country}%`)

    query = query.order(sort_field, { ascending: sort_order === 'asc' }).range(from, to)

    const { data, error } = await query

    if (error) return errorResponse(error.message, 400)

    const reels = data ?? []

    let followingSet = new Set<string>()
    let savedSet = new Set<string>()
    let likedSet = new Set<string>()
    let repostedSet = new Set<string>()
    let sharedSet = new Set<string>()
    let viewedSet = new Set<string>()
    if (userId && reels.length > 0) {
      const authorIds = [...new Set(reels.map((r: any) => r.author_id).filter((id: string) => id !== userId))]
      const reelIds = [...new Set(reels.map((r: any) => r.id))]
      if (authorIds.length > 0) {
        const { data: followsData } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', userId)
          .in('following_id', authorIds)
        if (followsData) {
          followingSet = new Set(followsData.map((f: any) => f.following_id))
        }
      }
      if (reelIds.length > 0) {
        const [savesData, likesData, repostsData, sharesData, viewsData] = await Promise.all([
          supabase.from('reel_saves').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
          supabase.from('reel_likes').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
          supabase.from('reel_reposts').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
          supabase.from('reel_shares').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
          supabase.from('reel_views').select('reel_id').eq('user_id', userId).in('reel_id', reelIds),
        ])
        if (savesData.data) savedSet = new Set(savesData.data.map((s: any) => s.reel_id))
        if (likesData.data) likedSet = new Set(likesData.data.map((s: any) => s.reel_id))
        if (repostsData.data) repostedSet = new Set(repostsData.data.map((s: any) => s.reel_id))
        if (sharesData.data) sharedSet = new Set(sharesData.data.map((s: any) => s.reel_id))
        if (viewsData.data) viewedSet = new Set(viewsData.data.map((s: any) => s.reel_id))
      }
    }

    const result = reels.map((reel: any) => ({
      ...reel,
      is_following: userId && userId !== reel.author_id ? followingSet.has(reel.author_id) : false,
      is_saved: userId ? savedSet.has(reel.id) : false,
      is_liked: userId ? likedSet.has(reel.id) : false,
      is_reposted: userId ? repostedSet.has(reel.id) : false,
      is_shared: userId ? sharedSet.has(reel.id) : false,
      is_viewed: userId ? viewedSet.has(reel.id) : false,
    }))

    return jsonResponse({
      data: result,
      page,
      pageSize: limit,
      hasMore: result.length === limit,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    return errorResponse(err.message || 'Failed to fetch reels', 500)
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const supabase = createServiceClient()
    const body = await request.json()

    const {
      title,
      description,
      video_url,
      thumbnail_url,
      duration,
      aspect_ratio,
      category,
      tags,
      is_public,
    } = body

    if (!title || typeof title !== 'string' || !title.trim()) {
      return errorResponse('title is required', 400)
    }
    if (!video_url || typeof video_url !== 'string') {
      return errorResponse('video_url is required', 400)
    }
    if (!isBunnyStreamVideoUrl(video_url)) {
      return errorResponse(
        'video_url must be a Bunny Stream URL (upload via Stream / playlist.m3u8)',
        400
      )
    }
    if (duration == null || Number.isNaN(Number(duration)) || Number(duration) <= 0) {
      return errorResponse('duration must be a positive number', 400)
    }
    if (Number(duration) > 600) {
      return errorResponse('duration exceeds the maximum allowed length', 400)
    }

    const resolvedCategory =
      typeof category === 'string' && category.trim() ? category.trim().toLowerCase() : 'other'
    const { checkParentalRestriction, parentalDecisionResponse } = await import('@/lib/family')
    const parental = await checkParentalRestriction(supabase, user.id, 'reels', {
      reelCategory: resolvedCategory,
    })
    const parentalDenied = parentalDecisionResponse(parental)
    if (parentalDenied) return parentalDenied

    const { data: reel, error } = await supabase
      .from('reels')
      .insert({
        author_id: user.id,
        title,
        description: description ?? null,
        video_url,
        thumbnail_url: thumbnail_url ?? null,
        duration: Number(duration),
        aspect_ratio: aspect_ratio ?? null,
        category: resolvedCategory,
        tags: Array.isArray(tags) ? tags : tags ? [tags] : [],
        is_public: is_public !== false,
      })
      .select(REEL_SELECT)
      .single()

    if (error) return errorResponse(error.message, 400)

    const { actorDisplayName, notifyFollowersOfContent, notifyMentionedUsers } = await import(
      '@/lib/notifications'
    )
    const authorName = actorDisplayName(user)
    const preview = typeof title === 'string' && title.trim() ? title.trim() : 'a new reel'
    void notifyFollowersOfContent({
      authorId: user.id,
      authorName,
      type: 'reel_create',
      title: 'New Reel',
      message: `${authorName} shared a new reel: "${preview}"`,
      data: {
        reel_id: reel.id,
        author_id: user.id,
        author_name: authorName,
        url: `/reels/${reel.id}`,
      },
      accessToken: getAccessTokenFromRequest(request),
    })
    void notifyMentionedUsers({
      text: [title, description].filter(Boolean).join(' '),
      actorId: user.id,
      actorName: authorName,
      accessToken: getAccessTokenFromRequest(request),
      data: {
        reel_id: reel.id,
        url: `/reels/${reel.id}`,
      },
    })

    return jsonResponse({ data: reel }, 201)
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') return unauthorizedResponse()
    return errorResponse(err.message || 'Failed to create reel', 500)
  }
}
