import { NextRequest } from 'next/server'
import { createServiceClient, getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import {
  FamilyAuthError,
  isParentalControlsActive,
  requireParentCanManageMember,
} from '@/lib/family'

/**
 * Parent lists accepted friends for a managed child/teen.
 * Profile fields only — no private message content.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    const { target } = await requireParentCanManageMember(supabase, user.id, id)

    if (!isParentalControlsActive(target)) {
      return jsonResponse([])
    }

    const service = createServiceClient()
    const { data: friendships, error } = await service
      .from('friend_requests')
      .select('id, sender_id, receiver_id, status, created_at, updated_at')
      .eq('status', 'accepted')
      .or(`sender_id.eq.${target.user_id},receiver_id.eq.${target.user_id}`)
      .order('updated_at', { ascending: false })

    if (error) return errorResponse(error.message, 400)

    const rows = friendships || []
    const friendIds = rows.map((r) =>
      r.sender_id === target.user_id ? r.receiver_id : r.sender_id
    )

    const { data: profiles } = await service
      .from('profiles')
      .select('id, username, full_name, avatar_url')
      .in('id', friendIds.length ? friendIds : ['00000000-0000-0000-0000-000000000000'])

    const map = new Map((profiles || []).map((p) => [p.id, p]))

    return jsonResponse(
      rows.map((r) => {
        const friendId = r.sender_id === target.user_id ? r.receiver_id : r.sender_id
        return {
          id: r.id,
          friend_id: friendId,
          friends_since: r.updated_at || r.created_at,
          friend: map.get(friendId) || null,
        }
      })
    )
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to list friends'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    if (error instanceof FamilyAuthError) {
      return errorResponse(error.message, error.status)
    }
    return errorResponse(message, 500)
  }
}
