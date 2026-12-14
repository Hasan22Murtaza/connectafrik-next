import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import {
  isBunnyStreamVideoUrl,
  isImageMediaUrl,
  isVideoMediaUrl,
} from '@/shared/lib/mediaUrl'

type RouteContext = { params: Promise<{ id: string }> }

function getFileName(url: string): string {
  const cleanUrl = url.split('?')[0].split('#')[0]
  const fileName = cleanUrl.split('/').pop()
  return fileName && fileName.trim() ? fileName : 'file'
}

function getExtension(fileName: string): string {
  const ext = fileName.includes('.') ? fileName.split('.').pop() : ''
  return (ext || '').toLowerCase()
}

function isMediaUrl(url: string): boolean {
  // Images + Stream videos belong in media gallery; Storage videos are dropped (not listed as files).
  if (isImageMediaUrl(url)) return true
  if (isVideoMediaUrl(url)) return true
  return false
}

function isDroppedStorageVideo(url: string): boolean {
  return isVideoMediaUrl(url) && !isBunnyStreamVideoUrl(url)
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: groupId } = await context.params
    const { supabase } = await getAuthenticatedUser(request)

    const { data: posts, error: postsError } = await supabase
      .from('group_posts')
      .select('id, title, created_at, author_id, media_urls')
      .eq('group_id', groupId)
      .eq('is_deleted', false)
      .eq('is_hidden', false)
      .eq('moderation_status', 'approved')
      .order('created_at', { ascending: false })

    if (postsError) {
      return errorResponse(postsError.message, 400)
    }

    const rows = posts || []
    const authorIds = [...new Set(rows.map((post: any) => post.author_id).filter(Boolean))]
    const { data: profiles } =
      authorIds.length > 0
        ? await supabase
            .from('profiles')
            .select('id, username, full_name, avatar_url')
            .in('id', authorIds)
        : { data: [] as any[] }

    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]))

    const files = rows.flatMap((post: any) =>
      (post.media_urls || [])
        .map((url: string, index: number) => {
          if (isMediaUrl(url) || isDroppedStorageVideo(url)) return null
          const name = getFileName(url)
          return {
            id: `${post.id}-${index}`,
            url,
            name,
            type: getExtension(name),
            created_at: post.created_at,
            post: {
              id: post.id,
              title: post.title || '',
            },
            author: profileMap.get(post.author_id) ?? null,
          }
        })
        .filter(Boolean)
    )

    return jsonResponse({ data: files, total: files.length })
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to fetch group files', 500)
  }
}

