import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { deleteUserAccount } from '@/lib/account/deleteAccount'
import { pickAllowedProfileUpdates } from '@/lib/security/profileUpdates'
import { getLatestVisibleStoryId, profileStoryFields } from '@/lib/stories/activeStoryIds'
/** Client only uses `online` + `null` (left); keep legacy values for old rows / clients. */
const VALID_STATUSES = ['online', 'away', 'busy', 'offline'] as const

const PRESENCE_KEYS = new Set(['status', 'last_seen', 'last_active_at'])

type PresenceBody = {
  status?: string | null
  last_seen?: string
  last_active_at?: string
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * GET /api/users/me - full `profiles` row for the authenticated user (settings, marketplace bank fields, etc.),
 * plus live posts / reels / saved / friends counts.
 */
export async function GET(_request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(_request)
    const serviceClient = createServiceClient()

    const { data, error } = await serviceClient.from('profiles').select('*').eq('id', user.id).single()

    if (error) return errorResponse(error.message, 400)
    if (!data) return errorResponse('Profile not found', 404)

    const [
      postsCountRes,
      reelsCountRes,
      savedPostsCountRes,
      savedReelsCountRes,
      friendsCountRes,
    ] = await Promise.all([
      serviceClient
        .from('posts')
        .select('id', { count: 'exact', head: true })
        .eq('author_id', user.id)
        .eq('is_deleted', false),
      serviceClient
        .from('reels')
        .select('id', { count: 'exact', head: true })
        .eq('author_id', user.id)
        .eq('is_deleted', false),
      serviceClient
        .from('post_saves')
        .select('post_id', { count: 'exact', head: true })
        .eq('user_id', user.id),
      serviceClient
        .from('reel_saves')
        .select('reel_id', { count: 'exact', head: true })
        .eq('user_id', user.id),
      serviceClient
        .from('friend_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'accepted')
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`),
    ])

    const posts_count = postsCountRes.count ?? 0
    const reels_count = reelsCountRes.count ?? 0
    const saved_posts_count = savedPostsCountRes.count ?? 0
    const saved_reels_count = savedReelsCountRes.count ?? 0
    const friends_count = friendsCountRes.count ?? 0
    const storyId = await getLatestVisibleStoryId(user.id, user.id)

    return jsonResponse({
      data: {
        ...data,
        posts_count,
        reels_count,
        saved_posts_count,
        saved_reels_count,
        saved_count: saved_posts_count + saved_reels_count,
        friends_count,
        ...profileStoryFields(storyId),
      },
    })
  } catch (error: any) {
    if (error?.message === 'Unauthorized' || error?.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error?.message || 'Internal server error', 500)
  }
}

async function patchPresence(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  body: PresenceBody
) {
  const { status } = body
  const last_seen = body.last_seen
  const last_active_at = body.last_active_at

  if (status !== undefined && status !== null) {
    if (!VALID_STATUSES.includes(status as (typeof VALID_STATUSES)[number])) {
      return { error: errorResponse('Invalid status. Must be one of: online, away, busy, offline, or null', 400) }
    }
  }

  if (status === undefined && last_seen == null && last_active_at == null) {
    return { error: errorResponse('Provide at least one of: status, last_seen, last_active_at', 400) }
  }

  const updateData: Record<string, string | null> = {}

  if ('status' in body) {
    updateData.status = body.status === null ? null : (status as string)
  }
  if (last_active_at) updateData.last_active_at = last_active_at
  updateData.last_seen = last_seen || new Date().toISOString()

  const { data, error } = await serviceClient
    .from('profiles')
    .update(updateData)
    .eq('id', userId)
    .select('status, last_seen, last_active_at')
    .single()

  if (error) {
    return { error: errorResponse(error.message, 400) }
  }

  return {
    data: {
      status: data?.status,
      last_seen: data?.last_seen,
      last_active_at: data?.last_active_at,
    },
  }
}

/**
 * PATCH /api/users/me - presence (status, last_seen, last_active_at) and/or profile & marketplace fields.
 * Presence-only payloads are unchanged for heartbeats; other keys update `profiles` (same as /api/users/[id]).
 */
export async function PATCH(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const raw = await request.json()
    if (!isPlainObject(raw)) {
      return errorResponse('Invalid JSON body', 400)
    }

    const presencePart: PresenceBody = {}
    const profilePart: Record<string, unknown> = {}

    for (const [key, val] of Object.entries(raw)) {
      if (key === 'two_factor_enabled') continue
      if (PRESENCE_KEYS.has(key)) {
        ;(presencePart as Record<string, unknown>)[key] = val
      } else {
        profilePart[key] = val
      }
    }

    const hasPresence = Object.keys(presencePart).length > 0
    const hasProfile = Object.keys(profilePart).length > 0

    if (!hasPresence && !hasProfile) {
      return errorResponse('No updatable fields', 400)
    }

    let presenceJson: Record<string, unknown> | null = null

    if (hasPresence) {
      const pres = await patchPresence(serviceClient, user.id, presencePart)
      if (pres.error) return pres.error
      presenceJson = pres.data ?? null
    }

    if (hasProfile) {
      const allowed = pickAllowedProfileUpdates(profilePart)
      if (!allowed) {
        if (hasPresence && presenceJson) {
          return jsonResponse({ data: null, presence: presenceJson })
        }
        return errorResponse('No updatable fields', 400)
      }

      if (typeof allowed.birthday === 'string') {
        const { data: currentProfile } = await supabase
          .from('profiles')
          .select('birthday')
          .eq('id', user.id)
          .maybeSingle()

        const { maybeGateChildBirthdayUpdate } = await import('@/lib/family')
        const gate = await maybeGateChildBirthdayUpdate(serviceClient, {
          userId: user.id,
          nextBirthday: allowed.birthday,
          currentBirthday: currentProfile?.birthday ?? null,
        })

        if (gate.gated) {
          delete allowed.birthday
          if (Object.keys(allowed).length === 0) {
            return jsonResponse(
              {
                data: null,
                presence: presenceJson,
                birthday_pending_verification: true,
              },
              202,
              gate.message ||
                'A verification email was sent to your parent. Birthday updates after approval.'
            )
          }
        }
      }

      if (Object.keys(allowed).length === 0) {
        if (hasPresence && presenceJson) {
          return jsonResponse({ data: null, presence: presenceJson })
        }
        return errorResponse('No updatable fields', 400)
      }

      const updates: Record<string, unknown> = {
        ...allowed,
        updated_at: new Date().toISOString(),
      }

      const { data: profile, error } = await supabase
        .from('profiles')
        .update(updates as never)
        .eq('id', user.id)
        .select('*')
        .single()

      if (error) {
        return errorResponse(error.message, 400)
      }

      return jsonResponse({ data: profile, presence: presenceJson })
    }

    return jsonResponse(presenceJson ?? {})
  } catch (error: any) {
    if (error?.message === 'Unauthorized' || error?.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error?.message || 'Internal server error', 500)
  }
}

/**
 * DELETE /api/users/me - permanently delete the authenticated account and associated data.
 * Body (optional): `{ "confirmation": "DELETE" }` - required when present; must equal "DELETE".
 */
export async function DELETE(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)

    let confirmation: string | undefined
    try {
      const raw = await request.json()
      if (raw && typeof raw === 'object' && 'confirmation' in raw) {
        confirmation = String((raw as { confirmation?: unknown }).confirmation ?? '')
      }
    } catch {
      // Empty body is allowed; client may send confirmation for extra safety.
    }

    if (confirmation !== undefined && confirmation !== 'DELETE') {
      return errorResponse('Type DELETE to confirm account deletion', 400)
    }

    const serviceClient = createServiceClient()
    const result = await deleteUserAccount(serviceClient, user.id, { email: user.email })
    return jsonResponse(result)
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to delete account', 500)
  }
}
