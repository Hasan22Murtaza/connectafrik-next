import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'

type RouteContext = { params: Promise<{ id: string }> }
type StoryViewRow = {
  id: string
  story_id: string
  viewer_id: string
  viewed_at: string
}
type ViewerProfile = {
  id: string
  full_name: string | null
  avatar_url: string | null
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: storyId } = await context.params
    const { user, supabase } = await getAuthenticatedUser(request)
    const { data: story, error: storyError } = await supabase
      .from('stories')
      .select('user_id')
      .eq('id', storyId)
      .maybeSingle()

    if (storyError) return errorResponse(storyError.message, 400)
    if (!story) return errorResponse('Story not found', 404)
    if (story.user_id !== user.id) return errorResponse('Only the story owner can view story viewers', 403)

    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '0', 10)
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 100)
    const from = page * limit
    const to = from + limit - 1

    const { data: rawViews, error } = await supabase
      .from('story_views')
      .select('id, story_id, viewer_id, viewed_at')
      .eq('story_id', storyId)
      .order('viewed_at', { ascending: false })
      .range(from, to)

    if (error) return errorResponse(error.message, 400)
    const views = (rawViews || []) as StoryViewRow[]
    if (!views || views.length === 0) {
      return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
    }

    const viewerIds = [...new Set(views.map((view) => view.viewer_id))]
    const { data: rawProfiles } = await supabase
      .from('profiles')
      .select('id, full_name, avatar_url')
      .in('id', viewerIds)

    const profiles = (rawProfiles || []) as ViewerProfile[]
    const profileMap = new Map(profiles.map((profile) => [profile.id, profile]))

    const result = views.map((view) => {
      const profile = profileMap.get(view.viewer_id)
      return {
        id: view.id,
        story_id: view.story_id,
        viewer_id: view.viewer_id,
        viewed_at: view.viewed_at,
        viewer_name: profile?.full_name || 'Unknown',
        viewer_avatar: profile?.avatar_url || '',
      }
    })

    return jsonResponse({
      data: result,
      page,
      pageSize: limit,
      hasMore: result.length === limit,
    })
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === 'Unauthorized' || error.message === 'Missing Authorization header')) {
      return unauthorizedResponse()
    }
    return errorResponse(error instanceof Error ? error.message : 'Failed to fetch viewers', 500)
  }
}
