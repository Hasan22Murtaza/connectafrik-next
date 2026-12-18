import { NextRequest } from 'next/server'
import { createServiceClient, getAuthenticatedUser } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { findAuthUserByEmail } from '@/lib/auth/emailOtp'
import { upsertUserProfile } from '@/lib/auth/completeRegistration'
import { isPasswordValid } from '@/lib/auth/password'
import {
  FamilyAuthError,
  FAMILY_TEEN_MIN_AGE,
  ageFromBirthday,
  ensureDefaultControls,
  requireParentOfFamily,
} from '@/lib/family'

const USERNAME_RE = /^[a-zA-Z0-9_-]+$/

function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function normalizeString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Parent creates a child account with email + password.
 * Account is created with email_confirm: true so the child can sign in
 * without verifying email.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let createdUserId: string | null = null
  const service = createServiceClient()

  try {
    const { id: familyId } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    await requireParentOfFamily(supabase, user.id, familyId)

    const body = await request.json().catch(() => ({}))
    const email = normalizeEmail(body?.email)
    const password = typeof body?.password === 'string' ? body.password : ''
    const username = normalizeString(body?.username)
    const firstName = normalizeString(body?.first_name)
    const lastName = normalizeString(body?.last_name)
    const birthday = normalizeString(body?.birthday)
    const genderRaw = normalizeString(body?.gender)
    const customGender = normalizeString(body?.custom_gender)
    const gender = genderRaw === 'custom' ? customGender || 'custom' : genderRaw

    if (!email || !email.includes('@')) {
      return errorResponse('A valid child email is required', 400)
    }
    if (!isPasswordValid(password)) {
      return errorResponse('Password does not meet all requirements', 400)
    }
    if (!username || username.length < 3) {
      return errorResponse('Username must be at least 3 characters', 400)
    }
    if (!USERNAME_RE.test(username)) {
      return errorResponse(
        'Username may only contain letters, numbers, underscores, and hyphens',
        400
      )
    }
    if (!firstName || !lastName) {
      return errorResponse('First name and last name are required', 400)
    }
    if (!birthday) {
      return errorResponse('Birthday is required', 400)
    }
    if (!gender) {
      return errorResponse('Gender is required', 400)
    }

    const age = ageFromBirthday(birthday)
    if (age === null) {
      return errorResponse('Enter a valid birthday', 400)
    }
    // Parent-created accounts are Child only (not Teen).
    if (age >= FAMILY_TEEN_MIN_AGE) {
      return errorResponse(
        `Child accounts are for ages under ${FAMILY_TEEN_MIN_AGE}. Invite a Teen instead.`,
        400
      )
    }

    const existingUser = await findAuthUserByEmail(service, email)
    if (existingUser) {
      return errorResponse(
        'An account with this email already exists. Invite them instead.',
        409
      )
    }

    const { data: usernameConflict } = await service
      .from('profiles')
      .select('id')
      .eq('username', username)
      .maybeSingle()

    if (usernameConflict) {
      return errorResponse('This username is already taken. Please choose another.', 409)
    }

    const now = new Date().toISOString()
    const metadata = {
      username,
      first_name: firstName,
      last_name: lastName,
      birthday,
      gender,
      terms_accepted: true,
      terms_accepted_at: now,
      is_phone_registration: false,
    }

    const { data: created, error: createError } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: metadata,
    })

    if (createError || !created.user) {
      return errorResponse(createError?.message || 'Failed to create child account', 400)
    }

    createdUserId = created.user.id

    await upsertUserProfile(service, created.user.id, metadata)

    const { data: membership, error: memberError } = await service
      .from('family_members')
      .insert({
        family_id: familyId,
        user_id: created.user.id,
        role: 'child',
        status: 'active',
        joined_at: now,
        parental_oversight_enabled: true,
      })
      .select(
        'id, family_id, user_id, role, relationship, status, parental_oversight_enabled, joined_at, created_at, updated_at'
      )
      .single()

    if (memberError || !membership) {
      throw new Error(memberError?.message || 'Failed to add child to family')
    }

    await ensureDefaultControls(service, membership.id)
    await service.from('screen_time_rules').upsert(
      {
        family_member_id: membership.id,
        enabled: false,
      },
      { onConflict: 'family_member_id' }
    )

    const { data: profile } = await service
      .from('profiles')
      .select('id, username, full_name, avatar_url')
      .eq('id', created.user.id)
      .maybeSingle()

    return jsonResponse(
      {
        membership: {
          ...membership,
          parental_oversight_enabled: true,
          profile: profile || null,
        },
      },
      201,
      'Child account created. They can sign in with this email and password — no email verification required.'
    )
  } catch (error: unknown) {
    if (createdUserId) {
      try {
        await service.auth.admin.deleteUser(createdUserId)
      } catch (rollbackError) {
        console.error('Failed to roll back child auth user:', rollbackError)
      }
    }

    const message = error instanceof Error ? error.message : 'Failed to create child account'
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    if (error instanceof FamilyAuthError) {
      return errorResponse(error.message, error.status)
    }
    return errorResponse(message, 500)
  }
}
