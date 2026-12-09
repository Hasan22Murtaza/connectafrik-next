import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import * as admin from 'firebase-admin'
import { getFirebaseAdmin } from '../fcm/_utils'
import { ApnsVoipTokenRejectedError, sendVoipApnsPush } from '@/lib/apns-voip'
import type { NotificationType } from '@/shared/types/notifications'
import { isCanonicalNotificationType } from '@/shared/types/notifications'
import { parsePushBooleanFlag } from '@/shared/types/callPush'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { verifyCronRequest } from '@/lib/marketplace/cronAuth'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export interface NotificationPayload {
  user_id: string
  title: string
  body: string
  // Notification type for database storage
  notification_type?: NotificationType
  // Optional: skip database storage (for push-only scenarios). For type `chat_message`, DB rows are never created here — FCM only.
  skip_db?: boolean
  icon?: string
  image?: string
  badge?: string
  tag?: string
  data?: any
  actions?: Array<{
    action: string
    title: string
    icon?: string
  }>
  requireInteraction?: boolean
  silent?: boolean
  vibrate?: number[]
  /** Auth session UUID (JWT `session_id`); merged into FCM `data` with optional label lookup. */
  device_session_id?: string
  /** User id that owns the row in `auth_session_device_labels` (e.g. callee who accepted/declined). */
  device_session_actor_id?: string
 
  acceptedOnAnotherDevice?: boolean
  /** Chat (or other) message id; merged into stored `data` and FCM `data` for deep-linking. */
  message_id?: string
  /** Optional sender profile image URL for chat notifications. */
  sender_image?: string
}

const DEFAULT_NOTIFICATION_LOGO = '/assets/images/logo.png'

function pickNonEmptyString(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
  }
  return ''
}

function pickProfileImageUrl(...candidates: unknown[]): string {
  return pickNonEmptyString(...candidates)
}

async function resolveProfileAvatar(userId: string): Promise<string> {
  const normalized = userId.trim()
  if (!normalized) return ''
  const { data } = await supabase
    .from('profiles')
    .select('avatar_url')
    .eq('id', normalized)
    .maybeSingle()
  return typeof data?.avatar_url === 'string' && data.avatar_url.trim() ? data.avatar_url.trim() : ''
}

function stringifyFcmDataValues(obj: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue
    if (typeof v === 'string') out[k] = v
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = String(v)
    else {
      try {
        out[k] = JSON.stringify(v)
      } catch {
        out[k] = String(v)
      }
    }
  }
  return out
}

const supabase: SupabaseClient = createServiceClient()

/**
 * Session callers may only notify themselves or users they have a real relationship with.
 * Trusted server-to-server callers use verifyCronRequest and skip this check.
 */
async function canNotifyRecipient(actorId: string, recipientId: string): Promise<boolean> {
  if (actorId === recipientId) return true

  const { data: friendship } = await supabase
    .from('friend_requests')
    .select('id')
    .eq('status', 'accepted')
    .or(
      `and(sender_id.eq.${actorId},receiver_id.eq.${recipientId}),and(sender_id.eq.${recipientId},receiver_id.eq.${actorId})`,
    )
    .limit(1)
    .maybeSingle()
  if (friendship) return true

  const { data: follow } = await supabase
    .from('follows')
    .select('id')
    .or(
      `and(follower_id.eq.${actorId},following_id.eq.${recipientId}),and(follower_id.eq.${recipientId},following_id.eq.${actorId})`,
    )
    .limit(1)
    .maybeSingle()
  if (follow) return true

  const { data: actorThreads } = await supabase
    .from('chat_participants')
    .select('thread_id')
    .eq('user_id', actorId)
  const threadIds = (actorThreads ?? [])
    .map((row) => row.thread_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0)

  if (threadIds.length > 0) {
    const { data: shared } = await supabase
      .from('chat_participants')
      .select('id')
      .eq('user_id', recipientId)
      .in('thread_id', threadIds)
      .limit(1)
      .maybeSingle()
    if (shared) return true
  }

  return false
}

function authErrorResponse(err: unknown): NextResponse | null {
  const msg = err instanceof Error ? err.message : ''
  if (msg === 'Unauthorized' || msg === 'Missing Authorization header') {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401, headers: corsHeaders },
    )
  }
  return null
}

type VoipPushTarget = {
  token: string
  device_id: string | null
  auth_session_id: string | null
}

/** PushKit VoIP tokens for iOS devices (see `fcm_tokens.voip_token`). */
async function fetchActiveVoipTokensForUser(userId: string): Promise<VoipPushTarget[]> {
  const { data: rows, error } = await supabase
    .from('fcm_tokens')
    .select('voip_token, device_id, is_active, device_type, auth_session_id')
    .eq('user_id', userId)
    .eq('is_active', true)
    .not('voip_token', 'is', null)

  if (error || !rows?.length) return []

  const seen = new Set<string>()
  const targets: VoipPushTarget[] = []
  for (const row of rows as Array<{
    voip_token: string | null
    device_id: string | null
    is_active?: boolean | string
    device_type?: string | null
    auth_session_id?: string | null
  }>) {
    const isActive = row.is_active === true || row.is_active === 'true'
    if (!isActive) continue
    if (row.device_type && row.device_type.trim().toLowerCase() !== 'ios') continue
    const t = typeof row.voip_token === 'string' ? row.voip_token.trim() : ''
    if (!t) continue
    const key = `${row.device_id || t}`
    if (seen.has(key)) continue
    seen.add(key)
    const authSessionId =
      typeof row.auth_session_id === 'string' && row.auth_session_id.trim()
        ? row.auth_session_id.trim()
        : null
    targets.push({ token: t, device_id: row.device_id ?? null, auth_session_id: authSessionId })
  }
  return targets
}

/** Call session sub-statuses that should wake iOS via PushKit VoIP (incoming ring + accept only). */
const IOS_VOIP_CALL_STATUSES = new Set(['ringing', 'active'])

/**
 * Statuses that END an unanswered ring. They also go out over VoIP, because only a VoIP push
 * reliably wakes a suspended or killed iPhone: the FCM "missed" alert alone left CallKit
 * ringing until its own 45 s timer ran out after the caller had already hung up. The app ends
 * the matching CallKit call on these (CallKitIncomingCallManager.completeVoIPPushReporting).
 * Unlike ring/accept they still get the FCM alert too, so the "Missed call" notice stays.
 */
const IOS_VOIP_RING_STOP_STATUSES = new Set(['missed', 'declined'])

/**
 * The same call ending is often reported twice within a second (the caller's app and its retry,
 * or two devices), and each report asked for its own push. On iPhone the second "missed" VoIP push
 * arrives after the ring has already stopped, and iOS then has to show a brief new incoming call:
 * the phone "rings once more". Send each (user, call, terminal status) once. The server runs as a
 * single process (pm2 fork x1), so an in-memory map is enough.
 */
const TERMINAL_CALL_PUSH_DEDUPE_MS = 2 * 60 * 1000
const recentTerminalCallPushes = new Map<string, number>()

/**
 * iPhones (by PushKit token) that were sent the ring for a call. A ring-stop VoIP push goes only
 * to these, once: any other iPhone has nothing ringing, and iOS would have to show a brief new
 * incoming call to accept the push.
 */
const RUNG_VOIP_TTL_MS = 5 * 60 * 1000
const rungVoipTokensByCall = new Map<string, { at: number; tokens: Set<string> }>()

function rememberRungVoipToken(callId: string, token: string) {
  if (!callId) return
  const now = Date.now()
  for (const [key, entry] of rungVoipTokensByCall) {
    if (now - entry.at > RUNG_VOIP_TTL_MS) rungVoipTokensByCall.delete(key)
  }
  const entry = rungVoipTokensByCall.get(callId) ?? { at: now, tokens: new Set<string>() }
  entry.tokens.add(token)
  rungVoipTokensByCall.set(callId, entry)
}

/** True (and forgets it) if this token was rung for this call. */
function takeRungVoipToken(callId: string, token: string): boolean {
  const entry = callId ? rungVoipTokensByCall.get(callId) : undefined
  if (!entry || !entry.tokens.has(token)) return false
  entry.tokens.delete(token)
  return true
}

function isRepeatTerminalCallPush(userId: string, callId: string, status: string): boolean {
  if (!callId || !IOS_FCM_CALL_STATUSES.has(status)) return false
  const now = Date.now()
  for (const [key, at] of recentTerminalCallPushes) {
    if (now - at > TERMINAL_CALL_PUSH_DEDUPE_MS) recentTerminalCallPushes.delete(key)
  }
  const key = `${userId}|${callId}|${status}`
  if (recentTerminalCallPushes.has(key)) return true
  recentTerminalCallPushes.set(key, now)
  return false
}

/** Terminal / informational call statuses delivered via FCM only (not PushKit VoIP). */
const IOS_FCM_CALL_STATUSES = new Set(['ended', 'missed', 'declined'])

const KNOWN_CALL_EVENT_STATUSES = new Set([
  ...IOS_VOIP_CALL_STATUSES,
  ...IOS_FCM_CALL_STATUSES,
])

/** Prefer `data.type`, fall back to legacy `notification_type` sub-status (e.g. `ringing`, `missed`). */
function resolveCallEventStatus(dataType: string, rawNotificationType: string): string {
  const fromData = dataType.trim().toLowerCase()
  if (KNOWN_CALL_EVENT_STATUSES.has(fromData)) return fromData
  const fromNotification = rawNotificationType.trim().toLowerCase()
  if (KNOWN_CALL_EVENT_STATUSES.has(fromNotification)) return fromNotification
  return ''
}

/** iOS call pushes that should skip FCM to avoid duplicate CallKit / banner UI. */
const IOS_SKIP_FCM_CALL_STATUSES = IOS_VOIP_CALL_STATUSES

export async function OPTIONS() {
  return new NextResponse('ok', { headers: corsHeaders })
}

export async function POST(request: NextRequest) {
  try {
    console.log('📱 Push notification API called')

    const isTrustedServer = verifyCronRequest(request)
    let actorUserId: string | null = null

    if (!isTrustedServer) {
      try {
        const { user } = await getAuthenticatedUser(request)
        actorUserId = user.id
      } catch (err) {
        const authRes = authErrorResponse(err)
        if (authRes) return authRes
        throw err
      }
    }

    const body = await request.json() as NotificationPayload
    let { user_id, title, body: notificationBody, notification_type, skip_db } = body

    if (!user_id || !title || !notificationBody) {
      return NextResponse.json(
        { 
          success: false,
          error: 'Missing required fields: user_id, title, and body are required' 
        },
        { 
          status: 400,
          headers: corsHeaders
        }
      )
    }

    if (!isTrustedServer && actorUserId) {
      const allowed = await canNotifyRecipient(actorUserId, user_id)
      if (!allowed) {
        return NextResponse.json(
          { success: false, error: 'Forbidden' },
          { status: 403, headers: corsHeaders },
        )
      }
    }

    const normalizeIncomingType = (raw: unknown, embeddedRaw: unknown): NotificationType | null => {
      const candidate = (typeof raw === 'string' && raw.trim()) || (typeof embeddedRaw === 'string' && embeddedRaw.trim()) || ''
      if (!candidate) return null

      // Canonical types (your requested list)
      if (isCanonicalNotificationType(candidate)) return candidate

      // Legacy mappings → canonical
      switch (candidate) {
        case 'like':
          return 'post_like'
        case 'comment':
          return 'post_comment'
        case 'comment_like':
          return 'post_comment_like'
        case 'friend_request_confirmed':
          return 'friend_request_accepted'
        case 'initiated':
        case 'ringing':
        case 'active':
        case 'ended':
        case 'declined':
        case 'missed':
        case 'failed':
        case 'switched_to_video':
        case 'switched_to_audio':
        case 'video_requested':
        case 'video_accepted':
        case 'video_declined':
        case 'participant_joined':
        case 'participant_left':
        case 'participant_declined':
        case 'participant_missed':
          return 'call'
        default:
          return null
      }
    }

    const embeddedType = body?.data && typeof body.data === 'object' ? (body.data as any)?.type : undefined
    const canonicalType = normalizeIncomingType(notification_type, embeddedType)

    if (!canonicalType) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Invalid notification_type. Allowed types: ' +
            [
              'new_order',
              'post_like',
              'post_comment',
              'post_comment_like',
              'post_create',
              'post_share',
              'post_reaction',
              'reel_like',
              'reel_comment',
              'reel_create',
              'reel_share',
              'reel_comment_like',
              'follow',
              'unfollow',
              'mention',
              'friend_request',
              'friend_request_accepted',
              'friend_request_declined',
              'group_join_request',
              'group_join_approved',
              'group_join_rejected',
              'group_invite',
              'chat_message',
              'call',
              'birthday',
            ].join(', '),
        },
        { status: 400, headers: corsHeaders }
      )
    }

    const { allowsInAppNotification, allowsPushNotification, loadNotificationSettings } =
      await import('@/lib/notifications/prefs')
    const recipientSettings = await loadNotificationSettings(user_id)
    if (!allowsInAppNotification(recipientSettings, canonicalType)) {
      return NextResponse.json(
        {
          success: true,
          skipped: true,
          reason: 'notification_preference_disabled',
          sent: 0,
          failed: 0,
          total: 0,
          results: [],
        },
        { headers: corsHeaders },
      )
    }
    const allowPush = allowsPushNotification(recipientSettings, canonicalType)

    const rawPushData: Record<string, unknown> =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? { ...(body.data as Record<string, unknown>) }
        : {}

    if (canonicalType === 'chat_message') {
      rawPushData.type = 'chat_message'
      const lockedThreadId = pickNonEmptyString(rawPushData.thread_id, rawPushData.threadId)
      if (lockedThreadId) {
        const { data: lockRow } = await supabase
          .from('chat_participants')
          .select('is_locked, muted_until')
          .eq('user_id', user_id)
          .eq('thread_id', lockedThreadId)
          .maybeSingle()

        const mutedUntil =
          typeof lockRow?.muted_until === 'string' ? Date.parse(lockRow.muted_until) : NaN
        if (Number.isFinite(mutedUntil) && mutedUntil > Date.now()) {
          return NextResponse.json(
            {
              success: true,
              skipped: true,
              reason: 'thread_muted',
              sent: 0,
              failed: 0,
              total: 0,
              results: [],
            },
            { headers: corsHeaders },
          )
        }

        if (lockRow?.is_locked) {
          title = 'CribsTalk'
          notificationBody = 'You have a new message'
          body.title = title
          body.body = notificationBody
          rawPushData.locked_chat = 'true'
          delete rawPushData.sender_name
          delete rawPushData.sender_image
        }
      }
    }

    let profileImage = pickProfileImageUrl(
      body.sender_image,
      body.image,
      rawPushData.sender_image,
      rawPushData.caller_avatar_url,
      rawPushData.actor_avatar,
      rawPushData.avatar_url,
    )

    if (!profileImage && canonicalType === 'call') {
      const actorId = pickNonEmptyString(
        rawPushData.caller_id,
        rawPushData.sender_id,
        rawPushData.actor_id,
      )
      if (actorId) {
        profileImage = await resolveProfileAvatar(actorId)
      }
    }

    if (profileImage) {
      if (!rawPushData.sender_image) rawPushData.sender_image = profileImage
      if (!rawPushData.caller_avatar_url) rawPushData.caller_avatar_url = profileImage
      if (!rawPushData.actor_avatar) rawPushData.actor_avatar = profileImage
    }

    const notificationIcon =
      pickProfileImageUrl(body.icon) && body.icon !== DEFAULT_NOTIFICATION_LOGO
        ? pickProfileImageUrl(body.icon)
        : profileImage || DEFAULT_NOTIFICATION_LOGO

    const messageId =
      typeof body.message_id === 'string' && body.message_id.trim()
        ? body.message_id.trim()
        : ''
    if (messageId) rawPushData.message_id = messageId

    let sealedPush = String(rawPushData.e2ee || '') === '1'
    if (!sealedPush && messageId) {
      const { data: sealedRow } = await supabase
        .from('chat_messages')
        .select('e2ee_version')
        .eq('id', messageId)
        .maybeSingle()
      sealedPush = sealedRow?.e2ee_version === 2 || sealedRow?.e2ee_version === 3
    }
    if (sealedPush) {
      notificationBody = '🔒 New message'
      body.body = notificationBody
      rawPushData.e2ee = '1'
      rawPushData.body = notificationBody
      delete rawPushData.content
      delete rawPushData.ciphertext
      delete rawPushData.message
    }

    const deviceSessionId =
      typeof body.device_session_id === 'string' && body.device_session_id.trim()
        ? body.device_session_id.trim()
        : ''
    const deviceSessionActorId =
      typeof body.device_session_actor_id === 'string' && body.device_session_actor_id.trim()
        ? body.device_session_actor_id.trim()
        : ''

    if (deviceSessionId && deviceSessionActorId) {
      rawPushData.device_session_id = deviceSessionId
      const { data: labelRow } = await supabase
        .from('auth_session_device_labels')
        .select('device_label')
        .eq('user_id', deviceSessionActorId)
        .eq('session_id', deviceSessionId)
        .maybeSingle()
      const rawLabel =
        labelRow &&
        typeof labelRow === 'object' &&
        'device_label' in labelRow &&
        typeof (labelRow as { device_label: unknown }).device_label === 'string'
          ? (labelRow as { device_label: string }).device_label.trim()
          : ''
      if (rawLabel) rawPushData.device_session_label = rawLabel
    }

    // Call events on iOS: VoIP for ring/accept and to stop a ring (missed/declined); FCM carries the visible alerts.
    const callRingDataType =
      rawPushData.type != null ? String(rawPushData.type).trim().toLowerCase() : ''
    const callRingNotificationType =
      typeof notification_type === 'string' ? notification_type.trim().toLowerCase() : ''
    const callEventStatus = resolveCallEventStatus(callRingDataType, callRingNotificationType)

    const explicitAcceptedOnAnotherDevice =
      body.acceptedOnAnotherDevice === true ||
      parsePushBooleanFlag(rawPushData.acceptedOnAnotherDevice)

    /**
     * Callee answered on a different device: only their other sessions should receive
     * `acceptedOnAnotherDevice` and dismiss ringing. Callers get a normal `active` push.
     */
    const isCalleeCrossDeviceAccept =
      canonicalType === 'call' &&
      callEventStatus === 'active' &&
      Boolean(deviceSessionId) &&
      Boolean(deviceSessionActorId) &&
      deviceSessionActorId === user_id

    const fcmStringData = stringifyFcmDataValues(rawPushData)

    const sendIosVoipForCall =
      canonicalType === 'call' &&
      (IOS_VOIP_CALL_STATUSES.has(callEventStatus) || IOS_VOIP_RING_STOP_STATUSES.has(callEventStatus))
    const skipIosFcmForVoipCall =
      canonicalType === 'call' && IOS_SKIP_FCM_CALL_STATUSES.has(callEventStatus)

    if (canonicalType === 'call') {
      const dedupeCallId = String(rawPushData.call_id ?? rawPushData.callId ?? '').trim()
      if (isRepeatTerminalCallPush(user_id, dedupeCallId, callEventStatus)) {
        console.log(`Skipped repeat ${callEventStatus} call push`)
        return NextResponse.json(
          { success: true, skipped: true, message: 'Repeat call status push skipped', sent: 0, failed: 0, total: 0, results: [] },
          { status: 200, headers: corsHeaders }
        )
      }
    }

    if (!isTrustedServer && actorUserId && canonicalType === 'friend_request') {
      const friendRequestId =
        typeof rawPushData.friend_request_id === 'string'
          ? rawPushData.friend_request_id.trim()
          : ''
      if (!friendRequestId) {
        return NextResponse.json(
          { success: false, error: 'friend_request_id is required' },
          { status: 400, headers: corsHeaders },
        )
      }

      const { data: friendRequestRow } = await supabase
        .from('friend_requests')
        .select('id, sender_id, receiver_id, status')
        .eq('id', friendRequestId)
        .maybeSingle()

      const isValidFriendRequestNotification =
        !!friendRequestRow &&
        friendRequestRow.sender_id === actorUserId &&
        friendRequestRow.receiver_id === user_id &&
        friendRequestRow.status === 'pending'

      if (!isValidFriendRequestNotification) {
        return NextResponse.json(
          { success: false, error: 'Forbidden' },
          { status: 403, headers: corsHeaders },
        )
      }
    }

    // Friend requests: at most one in-app notification per active friend_request_id.
    if (canonicalType === 'friend_request') {
      const friendRequestId =
        typeof rawPushData.friend_request_id === 'string'
          ? rawPushData.friend_request_id.trim()
          : ''
      if (friendRequestId) {
        const { data: existingFriendRequest } = await supabase
          .from('notifications')
          .select('id')
          .eq('user_id', user_id)
          .eq('type', 'friend_request')
          .contains('data', { friend_request_id: friendRequestId })
          .maybeSingle()

        if (existingFriendRequest?.id) {
          return NextResponse.json(
            {
              success: true,
              duplicate: true,
              message: 'Friend request notification already exists',
              notification_id: existingFriendRequest.id,
              sent: 0,
              failed: 0,
              total: 0,
              results: [],
            },
            { headers: corsHeaders }
          )
        }
      }
    }

    // Birthday reminders: at most one per friend per day per "when" (today vs tomorrow) for this user.
    if (canonicalType === 'birthday' && !skip_db) {
      const dedupeKey =
        rawPushData &&
        typeof (rawPushData as { birthday_dedupe_key?: unknown }).birthday_dedupe_key === 'string'
          ? String((rawPushData as { birthday_dedupe_key: string }).birthday_dedupe_key).trim()
          : ''
      if (dedupeKey) {
        const { data: existingBirthday } = await supabase
          .from('notifications')
          .select('id')
          .eq('user_id', user_id)
          .eq('type', 'birthday')
          .contains('data', { birthday_dedupe_key: dedupeKey })
          .maybeSingle()

        if (existingBirthday?.id) {
          return NextResponse.json(
            {
              success: true,
              duplicate: true,
              message: 'Birthday notification already sent for this day',
              notification_id: existingBirthday.id,
              sent: 0,
              failed: 0,
              total: 0,
              results: [],
            },
            { headers: corsHeaders }
          )
        }
      }
    }

    
    const persistToDb =
      !skip_db && canonicalType !== 'chat_message' && canonicalType !== 'call'

    let notificationId: string | null = null
    if (persistToDb) {
      const { data: notification, error: dbError } = await supabase
        .from('notifications')
        .insert({
          user_id,
          type: canonicalType,
          title,
          message: notificationBody,
          data: { ...rawPushData, type: canonicalType },
          is_read: false
        })
        .select('id')
        .single()

      if (dbError) {
        console.error('❌ Error creating notification in database:', dbError)
        // Continue with push notification even if DB insert fails
      } else {
        notificationId = notification?.id
        console.log('✅ Notification created in database:', notificationId)
      }
    }

    if (!allowPush) {
      return NextResponse.json(
        {
          success: true,
          skipped: true,
          reason: 'push_preference_disabled',
          notification_id: notificationId,
          sent: 0,
          failed: 0,
          total: 0,
          results: [],
        },
        { headers: corsHeaders },
      )
    }

    // Fetch active FCM tokens from database
    const { data: subscriptions, error: subscriptionError } = await supabase
      .from('fcm_tokens')
      .select('fcm_token, device_type, device_id, is_active, auth_session_id')
      .eq('user_id', user_id)
      .eq('is_active', true)

    if (subscriptionError) {
      console.error('❌ Error fetching subscriptions:', subscriptionError)
      return NextResponse.json(
        {
          success: false,
          message: 'Failed to fetch push subscriptions',
          sent: 0,
          failed: 0,
          total: 0,
          results: []
        },
        {
          status: 500,
          headers: corsHeaders,
        }
      )
    }

    // Safety gate: send only for active tokens (supports boolean and string values).
    const activeSubscriptions = (subscriptions || []).filter((sub) => {
      const isActive = sub.is_active === true || sub.is_active === 'true'
      return isActive && !!sub.fcm_token
    })

    if (activeSubscriptions.length === 0 && !sendIosVoipForCall) {
      return NextResponse.json(
        {
          success: notificationId !== null, // Success if notification was stored in DB
          notification_id: notificationId,
          message: 'No active push subscriptions found for this user',
          sent: 0,
          failed: 0,
          total: 0,
          results: []
        },
        {
          status: 200, // Return 200 even if no tokens found (not an error)
          headers: corsHeaders,
        }
      )
    }

    const firebaseAdmin = getFirebaseAdmin()
    if (!firebaseAdmin && activeSubscriptions.length > 0) {
      console.warn('⚠️ Firebase Admin SDK not initialized; FCM delivery skipped')
    }

    // Deduplicate by device_id so we send at most one notification per device (avoids duplicate toasts)
    const byDevice = new Map<string, (typeof activeSubscriptions)[0]>()
    for (const sub of activeSubscriptions) {
      const key = `${sub.device_id || sub.fcm_token}`
      if (!byDevice.has(key)) byDevice.set(key, sub)
    }
    const subscriptionsToSend = Array.from(byDevice.values())

    const shouldTagAcceptedOnAnotherDevice = (
      subscriptionAuthSessionId: string | null | undefined,
    ): boolean => {
      if (!isCalleeCrossDeviceAccept && !explicitAcceptedOnAnotherDevice) return false
      if (!isCalleeCrossDeviceAccept) return explicitAcceptedOnAnotherDevice
      const subSession =
        typeof subscriptionAuthSessionId === 'string' && subscriptionAuthSessionId.trim()
          ? subscriptionAuthSessionId.trim()
          : ''
      if (subSession && subSession === deviceSessionId) return false
      return true
    }

    const isAcceptingDeviceSession = (subscriptionAuthSessionId: string | null | undefined): boolean => {
      if (!isCalleeCrossDeviceAccept || !deviceSessionId) return false
      const subSession =
        typeof subscriptionAuthSessionId === 'string' && subscriptionAuthSessionId.trim()
          ? subscriptionAuthSessionId.trim()
          : ''
      return Boolean(subSession) && subSession === deviceSessionId
    }

    const buildPerDeviceFcmData = (subscriptionAuthSessionId: string | null | undefined) => {
      const perDevice: Record<string, string> = { ...fcmStringData }
      if (shouldTagAcceptedOnAnotherDevice(subscriptionAuthSessionId)) {
        perDevice.acceptedOnAnotherDevice = 'true'
      }
      return perDevice
    }

    // Prepare base FCM message payload (per-device `data` is merged in the send loop).
    const baseMessage: Omit<admin.messaging.Message, 'token' | 'topic' | 'condition'> = {
      data: {
        title: body.title,
        body: notificationBody,
        icon: notificationIcon,
        badge: body.badge || DEFAULT_NOTIFICATION_LOGO,
        tag: body.tag || 'cribstalk-notification',
        requireInteraction: String(body.requireInteraction || false),
        silent: String(body.silent || false),
        vibrate: JSON.stringify(body.vibrate || [200, 100, 200]),
        timestamp: String(Date.now()),
        
        actions: JSON.stringify(body.actions || []),
      },
      
      android: {
        priority: 'high',
      },
      apns: {
        payload: {
          aps: {
            sound: body.silent ? undefined : 'default',
            badge: 1,
            contentAvailable: true,
          },
        },
      },
    }

    let voipResults: Array<{
      success: boolean
      skipped?: boolean
      endpoint: string
      device_type: string
      messageId?: string
      error?: string
    }> = []
    /** iOS devices (by device_id) that really received the VoIP push; only these may skip the FCM alert. */
    const voipDeliveredDeviceIds = new Set<string>()

    if (sendIosVoipForCall) {
      const voipTargets = await fetchActiveVoipTokensForUser(user_id)
      const ringStop = IOS_VOIP_RING_STOP_STATUSES.has(callEventStatus)
      const voipCallId = String(rawPushData.call_id ?? rawPushData.callId ?? '').trim()

      if (voipTargets.length === 0) {
        console.warn('No active iOS VoIP tokens for call push', {
          user_id,
          call_status: callEventStatus,
        })
      }

      voipResults = await Promise.all(
        voipTargets.map(async ({ token: voipToken, device_id: voipDeviceId, auth_session_id: voipAuthSessionId }) => {
          const endpoint = voipToken.substring(0, 12)

          if (ringStop && !takeRungVoipToken(voipCallId, voipToken)) {
            return {
              success: true,
              skipped: true,
              endpoint,
              device_type: 'ios-voip',
              messageId: 'skipped-not-ringing-on-this-device',
            }
          }

          if (isAcceptingDeviceSession(voipAuthSessionId)) {
            if (voipDeviceId) voipDeliveredDeviceIds.add(voipDeviceId)
            return {
              success: true,
              skipped: true,
              endpoint,
              device_type: 'ios-voip',
              messageId: 'skipped-accepting-device-session',
            }
          }

          // A ring-stop push carries no text: the app shows a local banner for any call push that
          // has a body, and the FCM alert already delivers the "Missed call" notice.
          const voipData: Record<string, string> = {
            ...buildPerDeviceFcmData(voipAuthSessionId),
            title: ringStop ? '' : body.title,
            body: ringStop ? '' : notificationBody,
            type: callEventStatus,
          }

          try {
            const { gateway } = await sendVoipApnsPush({
              token: voipToken,
              title: body.title,
              body: notificationBody,
              data: voipData,
            })
            if (voipDeviceId) voipDeliveredDeviceIds.add(voipDeviceId)
            if (callEventStatus === 'ringing') rememberRungVoipToken(voipCallId, voipToken)
            console.log(`✅ APNs VoIP call push sent (${callEventStatus}, ${gateway})`)
            return {
              success: true,
              endpoint,
              device_type: 'ios-voip',
              messageId: `voip-${callEventStatus}-${gateway}`,
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            console.error('APNs VoIP call push failed', {
              user_id,
              call_status: callEventStatus,
              error: message,
            })
            if (error instanceof ApnsVoipTokenRejectedError) {
              // Dead PushKit token (app deleted / reinstalled / wrong build): stop retrying it on
              // every call. The FCM token on the same row stays usable.
              await supabase
                .from('fcm_tokens')
                .update({ voip_token: null, updated_at: new Date().toISOString() })
                .eq('user_id', user_id)
                .eq('voip_token', voipToken)
            }
            return {
              success: false,
              endpoint,
              device_type: 'ios-voip',
              error: message,
            }
          }
        })
      )
    }

    const sendPromises =
      firebaseAdmin && subscriptionsToSend.length > 0
        ? subscriptionsToSend.map(async (subscription) => {
      try {
        const fcmToken = subscription.fcm_token
        const subAuthSessionId =
          typeof (subscription as { auth_session_id?: string | null }).auth_session_id === 'string'
            ? (subscription as { auth_session_id: string }).auth_session_id
            : null

        if (isAcceptingDeviceSession(subAuthSessionId)) {
          const skipReason = 'skipped-accepting-device-session'
          return {
            success: true,
            skipped: true,
            endpoint: subscription.device_id || fcmToken.substring(0, 50),
            device_type: subscription.device_type,
            messageId: skipReason,
          }
        }

        const isIosDevice = (subscription.device_type || '').toLowerCase() === 'ios'
        // Ring fallback: an iPhone whose VoIP push did NOT go through (APNs not configured, key
        // rejected, no PushKit token yet) still gets an alert, instead of nothing until "missed".
        const iosRingNeedsFcmFallback =
          isIosDevice &&
          callEventStatus === 'ringing' &&
          !(subscription.device_id && voipDeliveredDeviceIds.has(subscription.device_id))
        if (isIosDevice && skipIosFcmForVoipCall && !iosRingNeedsFcmFallback) {
          const skipReason = `skipped-ios-call-${callEventStatus || 'event'}-voip`
          return {
            success: true,
            skipped: true,
            endpoint: subscription.device_id || fcmToken.substring(0, 50),
            device_type: subscription.device_type,
            messageId: skipReason,
          }
        }

        const isIosChatMessage = isIosDevice && canonicalType === 'chat_message'
        // Missed call on iPhone: the app registers "Call back" / "Reply" under this category
        // (AppDelegate.registerCallActions), matching Android's missed-call notification.
        const iosMissedCall = isIosDevice && canonicalType === 'call' && callEventStatus === 'missed'

        // Create complete message with token
        const iosOnlyMessageOverrides: Partial<admin.messaging.Message> =
          isIosDevice
            ? {
                notification: {
                  title: body.title,
                  body: notificationBody,
                },
                apns: {
                  headers:
                    isIosChatMessage || iosRingNeedsFcmFallback
                      ? {
                          'apns-push-type': 'alert',
                          'apns-priority': '10',
                          ...(iosRingNeedsFcmFallback
                            ? { 'apns-expiration': String(Math.floor(Date.now() / 1000) + 45) }
                            : {}),
                        }
                      : undefined,
                  payload: {
                    aps: {
                      alert: {
                        title: body.title,
                        body: notificationBody,
                      },
                      sound: body.silent ? undefined : 'default',
                      badge: 1,
                      contentAvailable: true,
                      ...(iosRingNeedsFcmFallback
                        ? {
                            'interruption-level': 'time-sensitive',
                            'thread-id': 'incoming-call',
                            // iOS registers Accept / Decline actions under this category (AppDelegate.registerCallActions).
                            category: 'CALL_CATEGORY',
                          }
                        : iosMissedCall
                          ? { category: 'MISSED_CALL_CATEGORY', 'thread-id': 'missed-call' }
                          : {}),
                    },
                  },
                },
              }
            : {}

        const fcmMessage: admin.messaging.Message = {
          ...baseMessage,
          ...iosOnlyMessageOverrides,
          token: fcmToken,
          data: {
            ...baseMessage.data,
            ...buildPerDeviceFcmData(subAuthSessionId),
          },
        }

        const response = await admin.messaging(firebaseAdmin).send(fcmMessage)
        
        return { 
          success: true, 
          endpoint: subscription.device_id || fcmToken.substring(0, 50), 
          device_type: subscription.device_type,
          messageId: response 
        }
      } catch (error: any) {
        console.error('Error sending FCM notification:', error)
        
        // Handle invalid token errors - mark as inactive
        if (error.code === 'messaging/invalid-registration-token' || 
            error.code === 'messaging/registration-token-not-registered') {
          console.log(`Deactivating invalid FCM token: ${subscription.fcm_token}`)
          await supabase
            .from('fcm_tokens')
            .update({
              is_active: false,
              updated_at: new Date().toISOString()
            })
            .eq('fcm_token', subscription.fcm_token)
            .eq('user_id', user_id)
        }
        
        return { 
          success: false, 
          endpoint: subscription.device_id || subscription.fcm_token?.substring(0, 50) || 'unknown', 
          device_type: subscription.device_type,
          error: error.message || error.code 
        }
      }
    })
        : []

    const fcmResults = sendPromises.length > 0 ? await Promise.all(sendPromises) : []

    const results = [...fcmResults, ...voipResults]
    const successful = results.filter((r) => r.success).length
    const failed = results.filter((r) => !r.success).length
    const total = subscriptionsToSend.length + voipResults.length

    return NextResponse.json(
      {
        success: successful > 0 || notificationId !== null,
        notification_id: notificationId,
        sent: successful,
        failed,
        total,
        results
      },
      {
        headers: corsHeaders,
      }
    )
  } catch (error) {
    console.error('❌ Error in push notification API:', error)
    const errorMessage = error instanceof Error ? error.message : String(error)
    return NextResponse.json(
      { 
        success: false,
        error: errorMessage 
      },
      {
        status: 500,
        headers: corsHeaders,
      }
    )
  }
}


