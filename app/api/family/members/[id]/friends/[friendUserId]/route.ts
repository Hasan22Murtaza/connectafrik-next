import { NextRequest } from 'next/server'
import { createServiceClient, getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { createNotification } from '@/lib/notifications/createNotification'
import {
  FamilyAuthError,
  isParentalControlsActive,
  requireParentCanManageMember,
} from '@/lib/family'

/**
 * Parent removes an accepted friendship on behalf of a managed child/teen.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; friendUserId: string }> }
) {
  try {
    const { id: memberId, friendUserId } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    const { target } = await requireParentCanManageMember(supabase, user.id, memberId)

    if (!isParentalControlsActive(target) || target.status !== 'active') {
      return errorResponse(
        'Friend removal only applies to managed child or opted-in teen members',
        400
      )
    }

    if (!friendUserId || friendUserId === target.user_id) {
      return errorResponse('Invalid friend', 400)
    }

    const service = createServiceClient()
    const { data: rows, error: fetchError } = await service
      .from('friend_requests')
      .select('id, sender_id, receiver_id, status')
      .eq('status', 'accepted')
      .or(
        `and(sender_id.eq.${target.user_id},receiver_id.eq.${friendUserId}),and(sender_id.eq.${friendUserId},receiver_id.eq.${target.user_id})`
      )
      .limit(2)

    if (fetchError) return errorResponse(fetchError.message, 400)

    const row = rows?.[0]
    if (!row) return errorResponse('Friendship not found', 404)

    const { error: deleteError } = await service.from('friend_requests').delete().eq('id', row.id)
    if (deleteError) return errorResponse(deleteError.message, 400)

    try {
      await createNotification({
        user_id: target.user_id,
        type: 'family_friend_removed',
        title: 'Friend removed',
        message: 'Your parent removed a friend from your account.',
        data: {
          type: 'family_friend_removed',
          friend_user_id: friendUserId,
          family_member_id: memberId,
          url: '/friends',
        },
      })
    } catch (err) {
      console.error('Failed to notify child of friend removal:', err)
    }

    return jsonResponse({ success: true })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to remove friend'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    if (error instanceof FamilyAuthError) {
      return errorResponse(error.message, error.status)
    }
    return errorResponse(message, 500)
  }
}
