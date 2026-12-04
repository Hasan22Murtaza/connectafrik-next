import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'

type RouteContext = { params: Promise<{ token: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { token } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const { data: invite, error } = await serviceClient
      .from('call_invitations')
      .select('id, thread_id, created_by, call_type, token, expires_at, max_uses, use_count, revoked_at')
      .eq('token', token)
      .maybeSingle()

    if (error || !invite) return errorResponse('Invitation not found', 404)
    if (invite.revoked_at) return errorResponse('Invitation revoked', 410)
    if (Date.parse(invite.expires_at) <= Date.now()) {
      return errorResponse('Invitation expired', 410)
    }
    if (invite.use_count >= invite.max_uses) {
      return errorResponse('Invitation has reached its limit', 410)
    }

    const allowed = await requireChatThreadAccess(
      serviceClient,
      user.id,
      invite.thread_id
    )
    if (!allowed) {
      return errorResponse('You do not have access to this call', 403)
    }

    await serviceClient
      .from('call_invitations')
      .update({ use_count: invite.use_count + 1 })
      .eq('id', invite.id)

    return jsonResponse({
      data: {
        thread_id: invite.thread_id,
        call_type: invite.call_type,
        created_by: invite.created_by,
        expires_at: invite.expires_at,
      },
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to validate invitation', 500)
  }
}
