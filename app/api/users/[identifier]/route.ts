import { NextRequest } from 'next/server'
import { createServiceClient, getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { lookupDirectThreadIdBetweenUsers } from '@/lib/chat/chatThreadLookup'
import { isUserFamilyParentOf } from '@/lib/family'
import { getRelationship } from '@/lib/privacy/access'
import { sanitizeProfileForViewer } from '@/lib/privacy/sanitize'
import { pickAllowedProfileUpdates } from '@/lib/security/profileUpdates'
import { getSupabaseAndViewer, UUID_RE } from './_shared/resolve-user-request'
import { getLatestVisibleStoryId, profileStoryFields } from '@/lib/stories/activeStoryIds'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ identifier: string }> }
) {
  try {
    const { identifier } = await params

    if (identifier === 'me') {
      const auth = await getAuthenticatedUser(request)
      const { data: profile, error } = await auth.supabase
        .from('profiles')
        .select('*')
        .eq('id', auth.user.id)
        .single()

      if (error || !profile) {
        return errorResponse('Profile not found', 404)
      }
      const storyId = await getLatestVisibleStoryId(auth.user.id, auth.user.id)
      return jsonResponse({
        data: {
          ...profile,
          threadId: null,
          profile_restricted: false,
          is_parent: false,
          ...profileStoryFields(storyId),
        },
      })
    }

    if (!UUID_RE.test(identifier)) {
      return errorResponse('Invalid user id', 400)
    }

    const { supabase, viewerId } = await getSupabaseAndViewer(request)
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', identifier)
      .single()

    if (error || !profile) {
      return errorResponse('User not found', 404)
    }

    const relationship = await getRelationship(viewerId, profile.id, supabase)
    const sanitized = sanitizeProfileForViewer(profile as Record<string, unknown>, viewerId, relationship)

    const threadId =
      viewerId && viewerId !== profile.id && !relationship.isBlocked
        ? (await lookupDirectThreadIdBetweenUsers(viewerId, profile.id)) ?? null
        : null

    const is_parent =
      viewerId && viewerId !== profile.id
        ? await isUserFamilyParentOf(createServiceClient(), viewerId, profile.id)
        : false

    const storyId = await getLatestVisibleStoryId(viewerId, profile.id)

    return jsonResponse({ data: { ...sanitized, threadId, is_parent, ...profileStoryFields(storyId) } })
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to fetch user', 500)
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ identifier: string }> }
) {
  try {
    const { identifier } = await params
    const { user, supabase } = await getAuthenticatedUser(request)

    if (identifier !== 'me' && identifier !== user.id) {
      return errorResponse('Can only update your own profile', 403)
    }

    const body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return errorResponse('Invalid JSON body', 400)
    }

    const allowed = pickAllowedProfileUpdates(body as Record<string, unknown>)
    if (!allowed) {
      return errorResponse('No updatable fields', 400)
    }

    if (typeof allowed.birthday === 'string') {
      const serviceClient = createServiceClient()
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
      return errorResponse('No updatable fields', 400)
    }

    const updates = { ...allowed, updated_at: new Date().toISOString() }

    const { data: profile, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select('*')
      .single()

    if (error) {
      return errorResponse(error.message, 400)
    }

    return jsonResponse({ data: { ...profile, threadId: null, is_parent: false } })
  } catch (error: any) {
    if (error.message === 'Unauthorized' || error.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(error.message || 'Failed to update profile', 500)
  }
}
