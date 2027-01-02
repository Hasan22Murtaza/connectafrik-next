import { NextRequest, NextResponse } from 'next/server'
import { createCallRoom } from '@/lib/call-media/provider'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import {
  getBusyMapForUserIds,
  reapStaleSessionsBlockingUsers,
} from '@/lib/call-media/session-busy'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { canCall } from '@/lib/privacy/access'
import { privacyDecisionResponse } from '@/lib/privacy/http'
import { profileDisplayName } from '@/lib/profileDisplayName'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function normalizeUserIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(
      raw
        .filter((x: unknown): x is string => typeof x === 'string' && Boolean(x.trim()))
        .map((x: string) => x.trim()),
    ),
  ]
}

export async function OPTIONS() {
  return new NextResponse('ok', { headers: corsHeaders })
}

export async function POST(request: NextRequest) {
  let authedUserId: string
  try {
    const { user } = await getAuthenticatedUser(request)
    authedUserId = user.id
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'Unauthorized' || msg === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return NextResponse.json(
      { error: msg || 'Unauthorized' },
      { status: 401, headers: corsHeaders },
    )
  }

  let body: Record<string, unknown> = {}
  try {
    const text = await request.text()
    if (text.trim()) body = JSON.parse(text) as Record<string, unknown>
  } catch {
    body = {}
  }

  if (body.busy_check === true) {
    const user_ids = normalizeUserIds(body.user_ids)
    const exclude_call_id =
      typeof body.exclude_call_id === 'string' ? body.exclude_call_id.trim() : ''
    if (user_ids.length > 50) {
      return errorResponse('Too many user_ids (max 50)', 400)
    }
    try {
      const serviceClient = createServiceClient()
      // Only disclose busy status for users the caller is allowed to call.
      const allowedIds: string[] = []
      for (const targetId of user_ids) {
        if (targetId === authedUserId) {
          allowedIds.push(targetId)
          continue
        }
        const decision = await canCall(authedUserId, targetId, { client: serviceClient })
        if (decision.allowed) allowedIds.push(targetId)
      }
      await reapStaleSessionsBlockingUsers(serviceClient, allowedIds, exclude_call_id)
      const busy = await getBusyMapForUserIds(serviceClient, allowedIds, exclude_call_id)
      const res = jsonResponse({ busy })
      Object.entries(corsHeaders).forEach(([k, v]) => res.headers.set(k, v))
      return res
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to check call status'
      return errorResponse(msg, 500)
    }
  }

  const check_user_ids = normalizeUserIds(body.check_user_ids)
  if (check_user_ids.length > 50) {
    return NextResponse.json(
      { error: 'Too many check_user_ids (max 50)' },
      { status: 400, headers: corsHeaders },
    )
  }

  const include_participant_token = body.include_participant_token === true
  const display_name = typeof body.display_name === 'string' ? body.display_name.trim() : ''
  const avatar_url = typeof body.avatar_url === 'string' ? body.avatar_url.trim() : ''

  if (check_user_ids.length > 0) {
    try {
      const serviceClient = createServiceClient()

      // 1:1 outbound calls must be between allowed contacts (friends, not blocked).
      const isGroupCall = check_user_ids.filter((id) => id !== authedUserId).length > 1
      for (const otherUserId of check_user_ids) {
        if (otherUserId === authedUserId) continue
        const decision = await canCall(authedUserId, otherUserId, {
          isGroupCall,
          client: serviceClient,
        })
        const denied = privacyDecisionResponse(decision)
        if (denied) {
          const res = denied
          Object.entries(corsHeaders).forEach(([k, v]) => res.headers.set(k, v))
          return res
        }
      }

      // Reclaim ghost ringing/active rows before the busy gate so an unanswered
      // call cannot block an immediate retry for ~1 minute until the cron reaper.
      await reapStaleSessionsBlockingUsers(serviceClient, check_user_ids, '')
      const busy = await getBusyMapForUserIds(serviceClient, check_user_ids, '')
      const blocked = check_user_ids.some((id) => busy[id])
      if (blocked) {
        return NextResponse.json(
          { error: 'On an other call.' },
          { status: 409, headers: corsHeaders },
        )
      }
    } catch (e: unknown) {
      console.warn('[videosdk/room] busy check failed; continuing', e)
    }
  }

  try {
    const { data: profile } = include_participant_token
      ? await createServiceClient()
          .from('profiles')
          .select('full_name, username')
          .eq('id', authedUserId)
          .maybeSingle()
      : { data: null }
    const displayName = profileDisplayName(profile) || display_name

    const credentials = await createCallRoom({
      userId: authedUserId,
      includeParticipantToken: include_participant_token,
      ...(displayName ? { displayName } : {}),
      ...(avatar_url ? { avatarUrl: avatar_url } : {}),
    })

    const json: {
      roomId: string
      token?: string
      provider: string
      wsUrl?: string
    } = {
      roomId: credentials.roomId,
      provider: credentials.provider,
    }

    if (credentials.token) {
      json.token = credentials.token
    }
    if (credentials.wsUrl) {
      json.wsUrl = credentials.wsUrl
    }

    return NextResponse.json(json, { headers: corsHeaders })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[videosdk/room] room creation error:', error)
    return NextResponse.json(
      {
        error: 'Failed to create room',
        details: message || 'No call media provider is available',
      },
      {
        status: 500,
        headers: corsHeaders,
      },
    )
  }
}
