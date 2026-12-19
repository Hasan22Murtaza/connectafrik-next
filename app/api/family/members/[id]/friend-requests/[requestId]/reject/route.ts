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
 * Parent rejects a pending friend request on behalf of a managed child/teen.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; requestId: string }> }
) {
  try {
    const { id: memberId, requestId } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    const { target } = await requireParentCanManageMember(supabase, user.id, memberId)

    if (!isParentalControlsActive(target) || target.status !== 'active') {
      return errorResponse(
        'Friend rejection only applies to managed child or opted-in teen members',
        400
      )
    }

    const service = createServiceClient()
    const { data: row, error } = await service
      .from('friend_requests')
      .select('id, sender_id, receiver_id, status')
      .eq('id', requestId)
      .maybeSingle()

    if (error || !row) return errorResponse('Friend request not found', 404)
    if (row.receiver_id !== target.user_id) {
      return errorResponse('Friend request does not belong to this family member', 403)
    }
    if (row.status !== 'pending') {
      return errorResponse('Request already responded to', 400)
    }

    const { data: updated, error: updateError } = await service
      .from('friend_requests')
      .update({ status: 'declined', updated_at: new Date().toISOString() })
      .eq('id', requestId)
      .select('*')
      .single()

    if (updateError) return errorResponse(updateError.message, 400)

    try {
      await createNotification({
        user_id: target.user_id,
        type: 'family_friend_request_rejected',
        title: 'Friend request declined',
        message: 'Your parent declined a friend request for your account.',
        data: {
          type: 'family_friend_request_rejected',
          friend_request_id: requestId,
          family_member_id: memberId,
          url: '/friends',
        },
      })
    } catch (err) {
      console.error('Failed to notify child of friend rejection:', err)
    }

    return jsonResponse(updated)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to reject friend request'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    if (error instanceof FamilyAuthError) {
      return errorResponse(error.message, error.status)
    }
    return errorResponse(message, 500)
  }
}
