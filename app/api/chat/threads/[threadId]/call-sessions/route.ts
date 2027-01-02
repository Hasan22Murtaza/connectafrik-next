import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { profileDisplayName, withDisplayName } from '@/lib/profileDisplayName'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { persistAcceptedOnAnotherDeviceChatMessage } from '@/lib/chat/persistAcceptedOnAnotherDeviceMessage'
import { deleteLiveKitRoom, listLiveKitParticipantIdentities } from '@/lib/call-media/livekit'
import { mayUseRoomForCall } from '@/lib/call-media/room-access'
import { isCallE2eeEnabledForUser } from '@/lib/call-e2ee/flag'
import { isE2eeSessionRecord } from '@/lib/call-e2ee/protocol'
import {
  listActiveCallDevices,
  normalizeId,
  parseSealedKeyInputsResult,
  revokeCallKeysForUser,
  storeInitialCallKeys,
} from '@/lib/call-e2ee/persist'
import { loadFriendMaps } from '@/lib/privacy/queries'

/** Forward the caller's session JWT so /api/push-notifications can authz the actor. */
function pushRequestHeaders(request: NextRequest): Record<string, string> {
  const auth = request.headers.get('authorization')
  return {
    'Content-Type': 'application/json',
    ...(auth ? { Authorization: auth } : {}),
  }
}

function normalizeSenderDeviceId(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

type RouteContext = { params: Promise<{ threadId: string }> }

const ACTIVE_STATUSES = ['initiated', 'ringing', 'active']
/** Collapse double-fires from one action. Older live rows are handled via media presence. */
const LIVE_DEDUPE_WINDOW_MS = 15_000
/** Allow heartbeats while the client is still connecting to LiveKit after accept/join. */
const HEARTBEAT_CONNECT_GRACE_MS = 45_000
const PATCH_EVENTS = [
  'accept',
  'declined',
  'end',
  'missed',
  'join',
  'leave',
  'heartbeat',
  'switch_to_video',
  'switch_to_audio',
  'request_video',
  'accept_video',
  'decline_video',
] as const
type PatchEvent = (typeof PATCH_EVENTS)[number]
type ServiceClient = ReturnType<typeof createServiceClient>
type CallSessionMeta = Record<string, unknown>

function isGroupSession(row: { metadata: unknown; participants: unknown }): boolean {
  const meta = mergeSessionMetadata(row.metadata, {})
  if (meta.isGroupCall === true || meta.isGroupCall === 'true') return true
  const parts = row.participants
  return Array.isArray(parts) && parts.length > 2
}

function readInvitedUserIds(meta: CallSessionMeta): string[] {
  const fromArray = Array.isArray(meta.invitedUserIds)
    ? (meta.invitedUserIds as unknown[]).filter((id): id is string => typeof id === 'string' && Boolean(id))
    : []
  const singles = [meta.targetUserId, meta.target_user_id, meta.lastInvitedUserId]
    .filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
    .map((id) => id.trim())
  return [...new Set([...fromArray, ...singles])]
}

/**
 * When a user joins/accepts on an invite thread (created via POST /api/chat/calls/invite),
 * also attach them to every other live session that shares the same call_id
 * (the original 1:1 row). Mid-call Add People lives in /api/chat/calls/invite.
 */
async function syncJoinedParticipantAcrossCallId(
  serviceClient: ServiceClient,
  callId: string,
  userId: string,
  excludeSessionId?: string,
): Promise<void> {
  const cid = (callId || '').trim()
  const uid = (userId || '').trim()
  if (!cid || !uid) return

  const { data: siblings } = await serviceClient
    .from('call_sessions')
    .select('id, participants, metadata')
    .eq('call_id', cid)
    .in('status', ['initiated', 'ringing', 'active'])

  const now = new Date().toISOString()
  await Promise.allSettled(
    (siblings || []).map(async (row: { id: string; participants: unknown; metadata: unknown }) => {
      if (excludeSessionId && row.id === excludeSessionId) return
      const parts = Array.isArray(row.participants) ? [...(row.participants as string[])] : []
      if (parts.includes(uid)) {
        // Still ensure group flag is set once a 3rd person is involved.
        const meta = mergeSessionMetadata(row.metadata, {})
        if (parts.length > 2 || readInvitedUserIds(meta).length > 0) {
          if (meta.isGroupCall === true) return
          await serviceClient
            .from('call_sessions')
            .update({
              metadata: mergeSessionMetadata(meta, { isGroupCall: true }),
              updated_at: now,
            })
            .eq('id', row.id)
        }
        return
      }
      parts.push(uid)
      const meta = mergeSessionMetadata(row.metadata, {})
      await serviceClient
        .from('call_sessions')
        .update({
          participants: parts,
          metadata: mergeSessionMetadata(meta, {
            isGroupCall: true,
            last_signal: 'participant_joined',
            joinedBy: uid,
            joinedAt: now,
            activeParticipantCount: parts.length,
          }),
          updated_at: now,
        })
        .eq('id', row.id)
    }),
  )
}

const toPushDataRecord = (data: Record<string, unknown>): Record<string, string> => {
  const entries = Object.entries(data).flatMap(([key, value]) => {
    if (value === undefined || value === null) return []
    if (typeof value === 'string') return [[key, value] as [string, string]]
    if (typeof value === 'number' || typeof value === 'boolean') return [[key, String(value)] as [string, string]]
    try {
      return [[key, JSON.stringify(value)] as [string, string]]
    } catch {
      return [[key, String(value)] as [string, string]]
    }
  })
  return Object.fromEntries(entries)
}

function mergeSessionMetadata(existing: unknown, patch: CallSessionMeta): CallSessionMeta {
  const base =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? { ...(existing as CallSessionMeta) }
      : {}
  const merged = { ...base, ...patch }
  delete merged.token
  return merged
}

function sanitizeCallSession<T extends Record<string, unknown> | null>(row: T): T {
  if (!row) return row
  const metadata = mergeSessionMetadata(row.metadata, {})
  if (metadata.e2ee === true) delete metadata.e2eeKey
  return { ...row, metadata }
}

function sessionProvider(row: { metadata?: unknown }): string {
  const meta = mergeSessionMetadata(row.metadata, {})
  return typeof meta.provider === 'string' ? meta.provider.trim() : ''
}

function idsEqual(a: unknown, b: string): boolean {
  return String(a || '').trim().toLowerCase() === b.trim().toLowerCase()
}

function userIsListedParticipant(
  row: { participants: unknown },
  userId: string,
): boolean {
  const parts = row.participants
  return Array.isArray(parts) && parts.some((p) => idsEqual(p, userId))
}

function sessionActivatedAtMs(row: {
  metadata: unknown
  started_at?: string | null
  created_at?: string | null
}): number {
  const meta = mergeSessionMetadata(row.metadata, {})
  for (const key of ['acceptedAt', 'joinedAt'] as const) {
    const raw = meta[key]
    if (typeof raw === 'string') {
      const ms = Date.parse(raw)
      if (Number.isFinite(ms)) return ms
    }
  }
  for (const raw of [row.started_at, row.created_at]) {
    if (typeof raw === 'string') {
      const ms = Date.parse(raw)
      if (Number.isFinite(ms)) return ms
    }
  }
  return 0
}

async function listLiveSessionsForThread(
  serviceClient: ServiceClient,
  threadId: string,
) {
  const { data, error } = await serviceClient
    .from('call_sessions')
    .select('*')
    .eq('thread_id', threadId)
    .in('status', ACTIVE_STATUSES)
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return (data || []) as Array<Record<string, unknown>>
}

async function mediaIdentitiesForSession(row: {
  room_id?: unknown
  metadata?: unknown
}): Promise<string[] | null> {
  const provider = sessionProvider(row)
  if (provider && provider !== 'livekit') return null
  const roomId = typeof row.room_id === 'string' ? row.room_id : ''
  if (!roomId) return []
  return listLiveKitParticipantIdentities(roomId)
}

/** Tear down an empty LiveKit room after the session is already ended. */
async function deleteLiveKitRoomIfEmpty(row: {
  room_id?: unknown
  metadata?: unknown
}) {
  const identities = await mediaIdentitiesForSession(row)
  if (!identities || identities.length > 0) return
  const roomId = typeof row.room_id === 'string' ? row.room_id : ''
  if (roomId) await deleteLiveKitRoom(roomId)
}

async function markSessionEnded(
  serviceClient: ServiceClient,
  row: Record<string, unknown>,
  signal: string,
) {
  const now = new Date().toISOString()
  const started = typeof row.started_at === 'string' ? row.started_at : typeof row.created_at === 'string' ? row.created_at : now
  const duration = Math.max(0, Math.floor((Date.now() - Date.parse(started)) / 1000))
  const { data } = await serviceClient
    .from('call_sessions')
    .update({
      status: 'ended',
      ended_at: now,
      duration_seconds: Number.isFinite(duration) ? duration : row.duration_seconds,
      metadata: mergeSessionMetadata(row.metadata, { last_signal: signal, endedAt: now }),
      updated_at: now,
    })
    .eq('id', row.id)
    .select('*')
    .single()
  return data
}

async function resolveTargetUserIds(
  serviceClient: ServiceClient,
  threadId: string,
  actorId: string,
  targetUserId?: string | null
): Promise<string[]> {
  const { data: rows } = await serviceClient
    .from('chat_participants')
    .select('user_id')
    .eq('thread_id', threadId)
    .neq('user_id', actorId)
  const participantIds = Array.from(
    new Set((rows || []).map((r: { user_id: string }) => r.user_id).filter(Boolean))
  )

  if (targetUserId && targetUserId.trim()) {
    const normalizedTarget = targetUserId.trim()
    if (normalizedTarget === actorId) {
      return participantIds
    }
    // Only ring users who are members of this thread (prevents push spam/IDOR).
    if (!participantIds.includes(normalizedTarget)) {
      return []
    }
    return [normalizedTarget]
  }

  return participantIds
}

async function assertThreadMember(serviceClient: ServiceClient, threadId: string, userId: string) {
  return requireChatThreadAccess(serviceClient, userId, threadId)
}

async function touchThreadPreview(
  serviceClient: ReturnType<typeof createServiceClient>,
  threadId: string,
  preview: string
) {
  const now = new Date().toISOString()
  await serviceClient
    .from('chat_threads')
    .update({
      last_message_preview: preview,
      last_message_at: now,
      last_activity_at: now,
      updated_at: now,
    })
    .eq('id', threadId)
}

async function resolveActorName(serviceClient: ReturnType<typeof createServiceClient>, userId: string): Promise<string> {
  const { data } = await serviceClient
    .from('profiles')
    .select('full_name, username')
    .eq('id', userId)
    .maybeSingle()
  return profileDisplayName(data) || 'Someone'
}

async function resolveActorAvatar(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
): Promise<string> {
  const { data } = await serviceClient
    .from('profiles')
    .select('avatar_url')
    .eq('id', userId)
    .maybeSingle()
  return typeof data?.avatar_url === 'string' && data.avatar_url.trim() ? data.avatar_url.trim() : ''
}

async function resolveParticipantProfiles(
  serviceClient: ReturnType<typeof createServiceClient>,
  participantIds: string[],
  viewerId: string,
) {
  const ids = Array.from(new Set(participantIds.filter(Boolean)))
  if (ids.length === 0) return []
  const [{ data }, friendMaps] = await Promise.all([
    serviceClient.from('profiles').select('id, full_name, username, avatar_url').in('id', ids),
    loadFriendMaps(viewerId, ids, serviceClient),
  ])
  return (data || []).map((profile) => ({
    ...withDisplayName(profile),
    is_friend: profile.id !== viewerId && friendMaps.accepted.has(profile.id),
  }))
}

/** In-call participants first; otherwise thread targets (group) or 1:1 callee. */
async function resolveCallNotificationRecipients(
  serviceClient: ServiceClient,
  threadId: string,
  actorId: string,
  participants: string[],
  options: { isGroup: boolean; targetUserId?: string | null },
): Promise<string[]> {
  const inCall = participants.filter((id) => id && id !== actorId)
  if (inCall.length > 0) return Array.from(new Set(inCall))
  if (!options.isGroup && options.targetUserId && options.targetUserId !== actorId) {
    return [options.targetUserId]
  }
  return resolveTargetUserIds(serviceClient, threadId, actorId, options.isGroup ? undefined : options.targetUserId)
}

const MID_CALL_PUSH_EVENTS = new Set<string>([
  'join',
  'leave',
  'switch_to_video',
  'switch_to_audio',
  'request_video',
  'accept_video',
  'decline_video',
])

/** Missed-call toast depends on who timed out, not a single "tried to call you" line. */
function missedCallPushBody(
  actorId: string,
  actorName: string,
  callType: 'audio' | 'video',
  callerId: string,
  targetUserId: string | null,
): string {
  const actorIsOriginalCaller = callerId
    ? idsEqual(actorId, callerId)
    : !(targetUserId && idsEqual(actorId, targetUserId))
  // Caller timeout → tell the callee they missed an incoming call.
  // Callee timeout → tell the caller the other person missed their outgoing call.
  return actorIsOriginalCaller
    ? `${actorName} tried to ${callType} call you`
    : `${actorName} missed your ${callType} call`
}

function midCallPushCopy(
  signal: string,
  actorName: string,
  callType: 'audio' | 'video',
): { title: string; body: string } | null {
  switch (signal) {
    case 'participant_joined':
      return { title: 'Call update', body: `${actorName} joined the call` }
    case 'participant_left':
      return { title: 'Call update', body: `${actorName} left the call` }
    case 'participant_declined':
      return { title: 'Call update', body: `${actorName} declined the call` }
    case 'participant_missed':
      return { title: 'Call update', body: `${actorName} missed the call` }
    case 'switched_to_video':
      return { title: 'Video call', body: `${actorName} switched to video` }
    case 'switched_to_audio':
      return { title: 'Audio call', body: `${actorName} switched to audio` }
    case 'video_requested':
      return { title: 'Video request', body: `${actorName} wants to switch to video` }
    case 'video_accepted':
      return { title: 'Video call', body: `${actorName} accepted video` }
    default:
      return null
  }
}

async function sendMidCallPushNotifications(
  apiBaseUrl: string,
  pushHeaders: Record<string, string>,
  recipients: string[],
  payload: {
    signal: string
    actorName: string
    actorId: string
    callType: 'audio' | 'video'
    threadId: string
    callId: string
    roomId: string
  },
) {
  if (recipients.length === 0) return
  const copy = midCallPushCopy(payload.signal, payload.actorName, payload.callType)
  if (!copy) return
  const { title, body } = copy
  const pushData = toPushDataRecord({
    type: payload.signal,
    call_type: payload.callType,
    room_id: payload.roomId,
    thread_id: payload.threadId,
    actor_name: payload.actorName,
    call_id: payload.callId,
    callId: payload.callId,
    caller_id: payload.actorId,
    caller_name: payload.actorName,
    sent_at: new Date().toISOString(),
    url: `/chat?thread=${payload.threadId}`,
  })

  await Promise.allSettled(
    recipients.map(async (user_id) => {
      try {
        const response = await fetch(`${apiBaseUrl}/api/push-notifications`, {
          method: 'POST',
          headers: pushHeaders,
          body: JSON.stringify({
            user_id,
            title,
            body,
            notification_type: 'call',
            skip_db: true,
            tag: `call-signal-${payload.signal}-${payload.threadId}`,
            requireInteraction: false,
            silent: payload.signal !== 'video_requested' && payload.signal !== 'switched_to_video',
            vibrate: [200, 100, 200],
            data: pushData,
          }),
          cache: 'no-store',
        })
        if (!response.ok) {
          const responseBody = await response.text().catch(() => '')
          console.error('Failed to send mid-call push', {
            status: response.status,
            body: responseBody,
            user_id,
            signal: payload.signal,
          })
        }
      } catch (error) {
        console.error('Failed to call /api/push-notifications for mid-call signal', {
          error: error instanceof Error ? error.message : String(error),
          user_id,
          signal: payload.signal,
        })
      }
    }),
  )
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    if (!(await assertThreadMember(serviceClient, threadId, user.id))) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const { searchParams } = new URL(request.url)
    const callId = (searchParams.get('call_id') || '').trim()
    const activeOnly = searchParams.get('active') === '1' || searchParams.get('active') === 'true'
    const includeParticipants =
      searchParams.get('include_participants') === '1' ||
      searchParams.get('include_participants') === 'true'

    if (activeOnly) {
      const joinableOnly =
        searchParams.get('joinable') === '1' || searchParams.get('joinable') === 'true'
      const { data: rows, error } = await serviceClient
        .from('call_sessions')
        .select('*')
        .eq('thread_id', threadId)
        .in('status', joinableOnly ? ['active'] : ACTIVE_STATUSES)
        .order('updated_at', { ascending: false })
        .limit(1)

      if (error) return errorResponse(error.message, 400)
      const row = Array.isArray(rows) && rows.length > 0 ? sanitizeCallSession(rows[0]) : null

      if (includeParticipants && row) {
        const participantIds = Array.isArray(row.participants) ? (row.participants as string[]) : []
        const participant_profiles = await resolveParticipantProfiles(serviceClient, participantIds, user.id)
        return jsonResponse({ session: row, participant_profiles })
      }

      return jsonResponse({ session: row })
    }

    if (!callId) {
      return errorResponse('call_id or active=1 is required', 400)
    }

    const { data: rows, error } = await serviceClient
      .from('call_sessions')
      .select('*')
      .eq('thread_id', threadId)
      .eq('call_id', callId)
      .order('created_at', { ascending: false })
      .limit(1)

    if (error) return errorResponse(error.message, 400)
    const row = Array.isArray(rows) && rows.length > 0 ? sanitizeCallSession(rows[0]) : null

    if (includeParticipants && row) {
      const participantIds = Array.isArray(row.participants) ? (row.participants as string[]) : []
      const participant_profiles = await resolveParticipantProfiles(serviceClient, participantIds, user.id)
      return jsonResponse({ session: row, participant_profiles })
    }

    return jsonResponse({ session: row })
  } catch (e: any) {
    if (e.message === 'Unauthorized' || e.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(e.message || 'Failed to load call session', 500)
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const apiBaseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
    const body = await request.json()

    const call_id = typeof body.call_id === 'string' ? body.call_id.trim() : ''
    const call_type = body.call_type === 'video' ? 'video' : body.call_type === 'audio' ? 'audio' : ''
    const room_id = typeof body.room_id === 'string' ? body.room_id.trim() : ''
    const target_user_id =
      typeof body.target_user_id === 'string' && body.target_user_id.trim() ? body.target_user_id.trim() : undefined
    const is_group_call = body.is_group_call === true
    // Which media provider the room was actually created on. Persisted so
    // rejoin/token-reissue for every other participant targets the SAME
    // provider -- without this, provider selection is re-resolved fresh on
    // every token request and a transient failover at room-creation time
    // (LiveKit down for a moment -> videosdk room) can silently diverge from
    // what a later token request resolves to, producing a callee who connects
    // successfully but to an empty room on the other provider.
    const provider = body.provider === 'livekit' || body.provider === 'videosdk' ? body.provider : undefined
    const e2eeKeyRaw = typeof body.e2ee_key === 'string' ? body.e2ee_key.trim() : ''
    const e2eeKey = e2eeKeyRaw.length >= 16 && e2eeKeyRaw.length <= 128 ? e2eeKeyRaw : ''
    const e2eeEnabled = isCallE2eeEnabledForUser(user.id)
    const senderDeviceId = normalizeSenderDeviceId(body.sender_device_id ?? body.senderDeviceId)
    const sealedKeysParse = e2eeEnabled
      ? parseSealedKeyInputsResult(body.sealed_keys ?? body.sealedKeys)
      : null
    const sealedKeys = sealedKeysParse?.ok ? sealedKeysParse.seals : null
    if (e2eeEnabled) {
      if (provider && provider !== 'livekit') {
        return errorResponse('Encrypted calls require LiveKit.', 400)
      }
      if (!senderDeviceId) {
        return errorResponse('Encrypted call keys are missing. Update the app and try again.', 400)
      }
      if (!sealedKeysParse || !sealedKeysParse.ok) {
        return errorResponse(
          sealedKeysParse?.error || 'Encrypted call keys are missing. Update the app and try again.',
          400,
        )
      }
    }
    const { data: callerProfile } = await serviceClient
      .from('profiles')
      .select('full_name, username, avatar_url')
      .eq('id', user.id)
      .maybeSingle()
    // Ring with the same name the call shows once it is answered. The apps send a username
    // when the profile has no separate first and last name.
    const caller_name =
      profileDisplayName(callerProfile) ||
      (typeof body.caller_name === 'string' && body.caller_name.trim()) ||
      user.email ||
      'Someone'
    const caller_avatar_url =
      (typeof body.caller_avatar_url === 'string' && body.caller_avatar_url.trim()) ||
      (typeof callerProfile?.avatar_url === 'string' && callerProfile.avatar_url.trim()) ||
      ''

    if (!call_id || !call_type || !room_id) {
      return errorResponse('call_id, call_type, and room_id are required', 400)
    }

    if (!(await assertThreadMember(serviceClient, threadId, user.id))) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const { assertCanCallThread } = await import('@/lib/privacy/chat')
    const { privacyDecisionResponse } = await import('@/lib/privacy/http')
    const callDecision = await assertCanCallThread(serviceClient, user.id, threadId, is_group_call)
    const callDenied = privacyDecisionResponse(callDecision)
    if (callDenied) return callDenied

    const { checkParentalRestriction, isThreadWithFamilyParent, parentalDecisionResponse } =
      await import('@/lib/family')
    // Child/teen may always call a family parent even when calling is locked.
    const callingParent = await isThreadWithFamilyParent(serviceClient, user.id, threadId)
    if (!callingParent) {
      const parentalCallKind =
        is_group_call && call_type === 'video'
          ? 'group_video'
          : is_group_call
            ? 'group_audio'
            : call_type === 'video'
              ? 'video'
              : 'audio'
      const parental = await checkParentalRestriction(serviceClient, user.id, 'calling', {
        callKind: parentalCallKind,
      })
      const parentalDenied = parentalDecisionResponse(parental)
      if (parentalDenied) return parentalDenied
      const screenGate = await checkParentalRestriction(serviceClient, user.id, 'screen_time')
      const screenDenied = parentalDecisionResponse(screenGate)
      if (screenDenied) return screenDenied
    }

    const live = await listLiveSessionsForThread(serviceClient, threadId)
    const nowMs = Date.now()
    const recentLive = live.filter((s) => {
      const created = typeof s.created_at === 'string' ? Date.parse(s.created_at) : NaN
      return Number.isFinite(created) && nowMs - created < LIVE_DEDUPE_WINDOW_MS
    })
    if (recentLive.length > 0) {
      const recent = recentLive[0]
      // Sealed callers must never attach to a non-E2EE live row (silent downgrade).
      if (e2eeEnabled && !isE2eeSessionRecord(recent as { e2ee?: unknown; metadata?: unknown })) {
        const identities = await mediaIdentitiesForSession(recent)
        if (identities && identities.length === 0) {
          await markSessionEnded(serviceClient, recent, 'replaced_empty')
        } else {
          return errorResponse(
            'An unencrypted call is already in progress on this chat. End it before starting an encrypted call.',
            409,
          )
        }
      } else {
        return jsonResponse({ session: sanitizeCallSession(recent) })
      }
    }

    const sameCall = live.find((s) => typeof s.call_id === 'string' && s.call_id === call_id)
    if (sameCall) {
      if (e2eeEnabled && !isE2eeSessionRecord(sameCall as { e2ee?: unknown; metadata?: unknown })) {
        return errorResponse(
          'Unable to establish encrypted call on an existing unencrypted session.',
          409,
        )
      }
      return jsonResponse({ session: sanitizeCallSession(sameCall) })
    }

    for (const existingLive of live) {
      const identities = await mediaIdentitiesForSession(existingLive)
      if (identities === null) {
        if (e2eeEnabled && !isE2eeSessionRecord(existingLive as { e2ee?: unknown; metadata?: unknown })) {
          return errorResponse(
            'An unencrypted call is already in progress on this chat. End it before starting an encrypted call.',
            409,
          )
        }
        return jsonResponse({ session: sanitizeCallSession(existingLive) })
      }
      if (identities.length > 0) {
        if (e2eeEnabled && !isE2eeSessionRecord(existingLive as { e2ee?: unknown; metadata?: unknown })) {
          return errorResponse(
            'An unencrypted call is already in progress on this chat. End it before starting an encrypted call.',
            409,
          )
        }
        return jsonResponse({ session: sanitizeCallSession(existingLive) })
      }
      await markSessionEnded(serviceClient, existingLive, 'replaced_empty')
    }

    if (!(await mayUseRoomForCall(serviceClient, { userId: user.id, roomId: room_id, callId: call_id }))) {
      console.warn('[call_sessions] refused a call in a room that was not created for this user', { callId: call_id })
      return errorResponse('Could not start the call. Please try again.', 403)
    }

    const metadata = mergeSessionMetadata(null, {
      targetUserId: target_user_id,
      isGroupCall: is_group_call,
      callerName: caller_name,
      callerAvatarUrl: caller_avatar_url,
      callType: call_type,
      roomId: room_id,
      callId: call_id,
      timestamp: new Date().toISOString(),
      last_signal: 'ringing',
      ...(provider ? { provider } : {}),
      ...(e2eeEnabled ? { e2ee: true } : e2eeKey ? { e2eeKey } : {}),
    })

    const now = new Date().toISOString()
    const { data: session, error: insertError } = await serviceClient
      .from('call_sessions')
      .insert({
        thread_id: threadId,
        call_type,
        status: 'ringing',
        started_at: now,
        created_by: user.id,
        participants: [user.id],
        room_id,
        call_id,
        metadata,
        ...(e2eeEnabled ? { e2ee: true } : {}),
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single()

    if (insertError || !session) {
      const message = insertError?.message || 'Failed to create call session'
      if (e2eeEnabled && /e2ee/i.test(message) && /column/i.test(message)) {
        return errorResponse('Encrypted calling is not available until the database migration is applied.', 500)
      }
      return errorResponse(message, 400)
    }

    const afterInsert = await listLiveSessionsForThread(serviceClient, threadId)
    const winner = afterInsert[0]
    if (winner && winner.id !== session.id) {
      await markSessionEnded(serviceClient, session, 'duplicate_insert')
      return jsonResponse({ session: sanitizeCallSession(winner) })
    }

    if (e2eeEnabled && sealedKeys) {
      try {
        await storeInitialCallKeys(serviceClient, {
          threadId,
          callSessionId: String(session.id),
          callId: call_id,
          senderUserId: user.id,
          senderDeviceId,
          seals: sealedKeys,
        })
      } catch (err) {
        await markSessionEnded(serviceClient, session, 'e2ee_key_failed')
        const message = err instanceof Error ? err.message : 'Could not store encrypted call keys'
        return errorResponse(message, 400)
      }
    }

    await touchThreadPreview(
      serviceClient,
      threadId,
      `Incoming ${call_type === 'video' ? 'video' : 'audio'} call`
    )

    let recipients = await resolveTargetUserIds(serviceClient, threadId, user.id, target_user_id || undefined)
    if (
      typeof target_user_id === 'string' &&
      target_user_id.trim() &&
      target_user_id.trim() !== user.id &&
      recipients.length === 0
    ) {
      return errorResponse('target_user_id must be a participant of this thread', 403)
    }
    // Sealed calls can only be answered by people who already have a call device.
    // Skip ringing members who still need to set up encrypted calling.
    if (e2eeEnabled && recipients.length > 0) {
      const recipientDevices = await listActiveCallDevices(serviceClient, recipients)
      const ready = new Set(recipientDevices.map((device) => device.userId))
      recipients = recipients.filter((id) => ready.has(normalizeId(id)))
    }
    if (recipients.length > 0) {
      const sentAt = new Date().toISOString()
      const pushData = toPushDataRecord({
        type: 'ringing',
        call_type: call_type,
        room_id,
        thread_id: threadId,
        actor_name: caller_name,
        call_id,
        callId: call_id,
        caller_id: user.id,
        caller_name,
        caller_avatar_url: caller_avatar_url || '',
        is_group_call: is_group_call ? 'true' : 'false',
        isGroupCall: is_group_call ? 'true' : 'false',
        sent_at: sentAt,
        url: `/call/${room_id}`,
      })

      const ringTitle = `Incoming ${call_type === 'video' ? 'Video' : 'Audio'} Call`
      const ringBody = `${caller_name} is calling you...`

      await Promise.allSettled(
        recipients.map(async (user_id) => {
          try {
            const response = await fetch(`${apiBaseUrl}/api/push-notifications`, {
              method: 'POST',
              headers: pushRequestHeaders(request),
              body: JSON.stringify({
                user_id,
                title: ringTitle,
                body: ringBody,
                notification_type: 'call',
                skip_db: true,
                tag: `incoming-call-${threadId}`,
                requireInteraction: true,
                silent: false,
                vibrate: [200, 100, 200, 100, 200, 100, 200],
                data: pushData,
              }),
              cache: 'no-store',
            })

            if (!response.ok) {
              const message = await response.text().catch(() => '')
              console.error('Failed to send ringing push via /api/push-notifications', {
                status: response.status,
                statusText: response.statusText,
                body: message,
                user_id,
              })
            } else {
              // A 200 can still mean "nothing rang" (e.g. APNs VoIP rejected). Surface that in the logs.
              const result = (await response.json().catch(() => null)) as {
                sent?: number
                failed?: number
                results?: Array<{ success?: boolean; device_type?: string; error?: string }>
              } | null
              if (result && (result.failed || !result.sent)) {
                console.warn('Ringing push not fully delivered', {
                  user_id,
                  sent: result.sent ?? 0,
                  failed: result.failed ?? 0,
                  errors: (result.results ?? [])
                    .filter((r) => r && r.success === false)
                    .map((r) => `${r.device_type}: ${r.error}`),
                })
              }
            }
          } catch (error) {
            console.error('Failed to call /api/push-notifications for ringing status', {
              error: error instanceof Error ? error.message : String(error),
              user_id,
            })
          }
        })
      )
    }

    return jsonResponse({ session: sanitizeCallSession(session) })
  } catch (e: any) {
    if (e.message === 'Unauthorized' || e.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(e.message || 'Failed to start call session', 500)
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const apiBaseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin

    const body = await request.json()

    const call_id = typeof body.call_id === 'string' ? body.call_id.trim() : ''
    const device_session_id =
      typeof body.device_session_id === 'string' && body.device_session_id.trim()
        ? body.device_session_id.trim()
        : ''
    const event = body.event as string | undefined
    const duration_seconds =
      typeof body.duration_seconds === 'number' && Number.isFinite(body.duration_seconds)
        ? Math.max(0, Math.floor(body.duration_seconds))
        : undefined

    if (!call_id) return errorResponse('call_id is required', 400)
    if (!PATCH_EVENTS.includes(event as PatchEvent)) {
      return errorResponse(
        'event must be accept | declined | end | missed | join | leave | heartbeat | switch_to_video | switch_to_audio | request_video | accept_video | decline_video',
        400,
      )
    }

    if (!(await assertThreadMember(serviceClient, threadId, user.id))) {
      return errorResponse('Thread not found or access denied', 404)
    }

    const { data: fetchRows, error: fetchError } = await serviceClient
      .from('call_sessions')
      .select('*')
      .eq('thread_id', threadId)
      .eq('call_id', call_id)
      .order('created_at', { ascending: false })
      .limit(1)

    if (fetchError) return errorResponse(fetchError.message, 400)
    const row = Array.isArray(fetchRows) && fetchRows.length > 0 ? fetchRows[0] : null
    if (!row) return errorResponse('Call session not found', 404)

    if (event === 'heartbeat') {
      if (row.status !== 'active') {
        return errorResponse('Call session is not active', 409)
      }
      if (!userIsListedParticipant(row, user.id)) {
        return errorResponse('Only call participants can send heartbeats', 403)
      }

      const identities = await mediaIdentitiesForSession(row)
      const inGrace = Date.now() - sessionActivatedAtMs(row) < HEARTBEAT_CONNECT_GRACE_MS
      if (identities && !inGrace) {
        const present = identities.some((id) => idsEqual(id, user.id))
        if (identities.length === 0) {
          const ended = await markSessionEnded(serviceClient, row, 'empty_room')
          void deleteLiveKitRoomIfEmpty(row)
          return jsonResponse({ session: sanitizeCallSession(ended || row) })
        }
        // A live call with only one person left is over - keep the remaining
        // client from sitting in an empty LiveKit room ("In call · 1").
        if (identities.length === 1) {
          const ended = await markSessionEnded(serviceClient, row, 'ended')
          return jsonResponse({ session: sanitizeCallSession(ended || row) })
        }
        if (!present) {
          return jsonResponse({ session: sanitizeCallSession(row) })
        }
      }

      const heartbeatNow = new Date().toISOString()
      const heartbeatMeta = mergeSessionMetadata(row.metadata, {
        last_signal: 'heartbeat',
        last_heartbeat_by: user.id,
        last_heartbeat_at: heartbeatNow,
      })
      const { data: heartbeatRow, error: heartbeatError } = await serviceClient
        .from('call_sessions')
        .update({
          last_heartbeat_at: heartbeatNow,
          metadata: heartbeatMeta,
          updated_at: heartbeatNow,
        })
        .eq('id', row.id)
        .select('*')
        .single()
      if (heartbeatError || !heartbeatRow) {
        return errorResponse(heartbeatError?.message || 'Failed to update heartbeat', 400)
      }
      return jsonResponse({ session: sanitizeCallSession(heartbeatRow) })
    }

    // Over for good. A one-to-one `missed` is left out: each side reports its own timeout, and that
    // is what sends the missed-call notification to the other one.
    const finished =
      ['ended', 'declined', 'failed'].includes(String(row.status)) ||
      (row.status === 'missed' && isGroupSession(row))

    // A phone reports `leave` when the other person drops out of a one-to-one call, and that can
    // land just after their own hang-up. The call is already over: keep the first end time and
    // who ended it. The clean-up a `leave` does still has to happen: drop this person's call keys
    // and close the room if it is empty. A late `declined` is the same: it must not rewrite the
    // result, or set a finished group call ringing again.
    if (
      (event === 'leave' && (finished || row.status === 'missed')) ||
      (event === 'declined' && finished)
    ) {
      if (isE2eeSessionRecord(row) && typeof row.call_id === 'string' && row.call_id) {
        try {
          await revokeCallKeysForUser(serviceClient, { callId: row.call_id, userId: user.id })
        } catch (err) {
          console.warn('[call_sessions] revokeCallKeysForUser failed', err)
        }
      }
      void deleteLiveKitRoomIfEmpty(row)
      return jsonResponse({ session: sanitizeCallSession(row) })
    }

    // A `missed` that lands on a finished call changes nothing either, and notifies nobody again.
    if (event === 'missed' && finished) {
      return jsonResponse({ session: sanitizeCallSession(row) })
    }
    // Nor does one from a second tab or device while two people are on the call.
    if (event === 'missed' && row.status === 'active' && !isGroupSession(row)) {
      const present = await mediaIdentitiesForSession(row)
      if (present && present.length >= 2) {
        return jsonResponse({ session: sanitizeCallSession(row) })
      }
    }

    const baseMeta = mergeSessionMetadata(row.metadata, {})

    let nextStatus = row.status as string
    let nextParticipants: string[] = Array.isArray(row.participants) ? [...row.participants] : []
    let nextCallType: string = row.call_type === 'video' ? 'video' : 'audio'
    let nextEndedAt: string | null = row.ended_at
    let nextDuration: number | null = row.duration_seconds
    const now = new Date().toISOString()
    let nextHeartbeatAt: string | null = row.last_heartbeat_at ?? null
    let metaPatch: Record<string, unknown> = {}
    const groupCall = isGroupSession(row)

    if (event === 'accept') {
      nextStatus = 'active'
      nextHeartbeatAt = now
      if (!nextParticipants.includes(user.id)) nextParticipants.push(user.id)
      metaPatch = {
        acceptedBy: user.id,
        acceptedAt: now,
        last_signal: 'active',
      }
    } else if (event === 'join') {
      if (!['active', 'ringing', 'initiated'].includes(String(row.status))) {
        // The row says the call is over, but the media server decides. If people
        // are still in the room this is a rejoin after a drop, not a late join
        // to a finished call -- revive the session instead of returning a 409
        // that strands the user on "Connecting...".
        const stillPresent = await mediaIdentitiesForSession(row)
        if (!stillPresent || stillPresent.length === 0) {
          return errorResponse('Call session is not active', 409)
        }
        // nextStatus is set to 'active' immediately below for every join.
        nextEndedAt = null
      }
      nextStatus = 'active'
      nextHeartbeatAt = now
      if (!nextParticipants.includes(user.id)) nextParticipants.push(user.id)
      metaPatch = {
        joinedBy: user.id,
        joinedAt: now,
        last_signal: 'participant_joined',
        activeParticipantCount: nextParticipants.length,
      }
    } else if (event === 'leave') {
      nextParticipants = nextParticipants.filter((id) => id !== user.id)
      const mediaIdentities = groupCall ? await mediaIdentitiesForSession(row) : null
      const othersInMedia = mediaIdentities
        ? mediaIdentities.filter((id) => !idsEqual(id, user.id)).length
        : null
      // Once the call is live, one remaining person (in LiveKit, or in the
      // participant list when LiveKit cannot be queried) means everyone else
      // has left - end the session instead of leaving a zombie "In call · 1".
      const lastPersonAlone =
        String(row.status) === 'active' &&
        (othersInMedia !== null ? othersInMedia <= 1 : nextParticipants.length <= 1)
      const shouldEnd = !groupCall || nextParticipants.length === 0 || lastPersonAlone
      metaPatch = {
        leftBy: user.id,
        leftAt: now,
        last_signal: shouldEnd ? 'ended' : 'participant_left',
        activeParticipantCount: shouldEnd ? 0 : nextParticipants.length,
      }
      if (shouldEnd) {
        nextStatus = 'ended'
        nextEndedAt = now
        if (duration_seconds !== undefined) nextDuration = duration_seconds
        metaPatch.endedBy = user.id
        metaPatch.endedAt = now
      } else {
        nextStatus = 'active'
      }
    } else if (event === 'declined') {
      if (groupCall) {
        nextParticipants = nextParticipants.filter((id) => id !== user.id)
        const declinedList = Array.isArray(baseMeta.declinedUserIds)
          ? [...(baseMeta.declinedUserIds as string[])]
          : []
        if (!declinedList.includes(user.id)) declinedList.push(user.id)
        const callWasActive = String(row.status) === 'active'
        const callerStillPresent = nextParticipants.includes(String(row.created_by))
        if (callWasActive && nextParticipants.length > 1) {
          nextStatus = 'active'
        } else if (callWasActive) {
          nextStatus = 'ended'
          nextEndedAt = now
        } else if (callerStillPresent) {
          nextStatus = 'ringing'
          nextEndedAt = null
        } else if (nextParticipants.length === 0) {
          nextStatus = 'ended'
          nextEndedAt = now
        } else {
          nextStatus = callWasActive ? 'active' : 'ringing'
          nextEndedAt = null
        }
        metaPatch = {
          rejectedBy: user.id,
          rejectedAt: now,
          last_signal: 'participant_declined',
          declinedUserIds: declinedList,
          activeParticipantCount: nextParticipants.length,
        }
        if (nextStatus === 'ended') {
          metaPatch.endedBy = user.id
          metaPatch.endedAt = now
        }
      } else {
        nextStatus = 'declined'
        nextEndedAt = now
        metaPatch = {
          rejectedBy: user.id,
          rejectedAt: now,
          last_signal: 'declined',
        }
      }
    } else if (event === 'end') {
      const forceEnd = body.force_end === true

      // Who is ACTUALLY still on the media server. The participants array is
      // maintained by signalling events and drifts out of sync; LiveKit is the
      // source of truth. null = non-LiveKit session, so fall back to the array.
      const mediaIdentities = groupCall ? await mediaIdentitiesForSession(row) : null
      const othersRemaining = mediaIdentities
        ? mediaIdentities.filter((id) => !idsEqual(id, user.id)).length
        : nextParticipants.filter((id) => id !== user.id).length

      // A group call ends for EVERYONE on an explicit "end for all", or when
      // at most one person would be left in LiveKit (a 1-person call is over).
      // Leaving while 2+ people are still talking is just a leave - ending
      // then strands them: their heartbeats start returning 409 and they
      // cannot rejoin.
      if (groupCall && !forceEnd && othersRemaining > 1) {
        nextParticipants = nextParticipants.filter((id) => id !== user.id)
        nextStatus = 'active'
        metaPatch = {
          leftBy: user.id,
          leftAt: now,
          last_signal: 'participant_left',
          activeParticipantCount: othersRemaining,
        }
      } else {
        nextStatus = 'ended'
        nextEndedAt = now
        if (duration_seconds !== undefined) nextDuration = duration_seconds
        metaPatch = {
          endedBy: user.id,
          endedAt: now,
          last_signal: 'ended',
        }
      }
    } else if (event === 'switch_to_video') {
      if (String(row.status) !== 'active') {
        return errorResponse('Call must be active to switch to video', 409)
      }
      nextCallType = 'video'
      metaPatch = {
        switchedBy: user.id,
        switchedAt: now,
        last_signal: 'switched_to_video',
        callType: 'video',
      }
    } else if (event === 'switch_to_audio') {
      if (String(row.status) !== 'active') {
        return errorResponse('Call must be active to switch to audio', 409)
      }
      nextCallType = 'audio'
      metaPatch = {
        switchedBy: user.id,
        switchedAt: now,
        last_signal: 'switched_to_audio',
        callType: 'audio',
      }
    } else if (event === 'request_video') {
      if (String(row.status) !== 'active') {
        return errorResponse('Call must be active to request video', 409)
      }
      metaPatch = {
        videoRequestedBy: user.id,
        videoRequestedAt: now,
        last_signal: 'video_requested',
      }
    } else if (event === 'accept_video') {
      if (String(row.status) !== 'active') {
        return errorResponse('Call must be active to accept video', 409)
      }
      nextCallType = 'video'
      metaPatch = {
        videoAcceptedBy: user.id,
        videoAcceptedAt: now,
        last_signal: 'video_accepted',
        callType: 'video',
      }
    } else if (event === 'decline_video') {
      if (String(row.status) !== 'active') {
        return errorResponse('Call must be active to decline video', 409)
      }
      metaPatch = {
        videoDeclinedBy: user.id,
        videoDeclinedAt: now,
        last_signal: 'video_declined',
      }
    } else if (event === 'missed') {
      const extra = body.extra_metadata && typeof body.extra_metadata === 'object' ? body.extra_metadata : {}
      if (row.status === 'active') {
        if (groupCall) {
          nextStatus = 'active'
          metaPatch = {
            missedBy: user.id,
            missedAt: now,
            last_signal: 'participant_missed',
            ...extra,
          }
        } else {
          nextStatus = 'ended'
          nextEndedAt = now
          if (duration_seconds !== undefined) nextDuration = duration_seconds
          metaPatch = {
            endedBy: user.id,
            endedAt: now,
            last_signal: 'ended',
            ...extra,
          }
        }
      } else if (groupCall) {
        nextParticipants = nextParticipants.filter((id) => id !== user.id)
        const callerStillPresent = nextParticipants.includes(String(row.created_by))
        if (callerStillPresent || nextParticipants.length > 0) {
          nextStatus = 'ringing'
          nextEndedAt = null
          metaPatch = {
            missedBy: user.id,
            missedAt: now,
            last_signal: 'participant_missed',
            activeParticipantCount: nextParticipants.length,
            ...extra,
          }
        } else {
          nextStatus = 'missed'
          nextEndedAt = now
          metaPatch = {
            endedBy: user.id,
            endedAt: now,
            last_signal: 'missed',
            ...extra,
          }
        }
      } else {
        nextStatus = 'missed'
        nextEndedAt = now
        metaPatch = {
          endedBy: user.id,
          endedAt: now,
          last_signal: 'missed',
          ...extra,
        }
      }
    }

    // The phone that hangs up does not always send how long the call lasted, which left
    // answered calls with no length in the call history. Work it out from the answer time.
    // `acceptedAt` lives in metadata a client can write to, so an answer from before the call
    // existed is ignored: a huge length would fail the update and leave the call running.
    if (nextStatus === 'ended' && nextDuration == null && nextEndedAt) {
      const acceptedMs = Date.parse(String(baseMeta.acceptedAt ?? ''))
      const createdMs = Date.parse(String(row.created_at ?? ''))
      const endedMs = Date.parse(nextEndedAt)
      if (acceptedMs >= createdMs && endedMs >= acceptedMs) {
        nextDuration = Math.floor((endedMs - acceptedMs) / 1000)
      }
    }

    const nextMetadata = mergeSessionMetadata(baseMeta, metaPatch)

    let sessionUpdate = serviceClient
      .from('call_sessions')
      .update({
        status: nextStatus,
        call_type: nextCallType,
        participants: nextParticipants,
        ended_at: nextEndedAt,
        duration_seconds: nextDuration,
        last_heartbeat_at: nextStatus === 'active' ? nextHeartbeatAt : row.last_heartbeat_at,
        metadata: nextMetadata,
        updated_at: now,
      })
      .eq('id', row.id)
    // These were decided from the status read above. If somebody answered or hung up since then,
    // theirs counts.
    const onlyIfUnchanged = event === 'missed' || (event === 'declined' && !groupCall)
    if (onlyIfUnchanged) sessionUpdate = sessionUpdate.eq('status', row.status)
    const { data: updated, error: updateError } = await sessionUpdate.select('*').maybeSingle()

    if (onlyIfUnchanged && !updateError && !updated) {
      const { data: latest } = await serviceClient
        .from('call_sessions')
        .select('*')
        .eq('id', row.id)
        .maybeSingle()
      return jsonResponse({ session: sanitizeCallSession(latest ?? row) })
    }

    if (updateError || !updated) {
      return errorResponse(updateError?.message || 'Failed to update call session', 400)
    }

    // Sealed E2EE: drop the departed user's seals so they cannot remint a token
    // and decrypt remaining media with a stale key. Full room key rotation for
    // remaining participants still requires a future client ratchet pass.
    if (
      isE2eeSessionRecord(row as { e2ee?: unknown; metadata?: unknown }) &&
      (event === 'leave' || event === 'declined') &&
      typeof row.call_id === 'string' &&
      row.call_id
    ) {
      try {
        await revokeCallKeysForUser(serviceClient, { callId: row.call_id, userId: user.id })
      } catch (err) {
        console.warn('[call_sessions] revokeCallKeysForUser failed', err)
      }
    }

    // Propagate join/accept onto sibling sessions that share this call_id so the
    // original 1:1 history row picks up participants who answered on an invite thread.
    if (
      (event === 'accept' || event === 'join') &&
      nextStatus === 'active' &&
      typeof updated.call_id === 'string' &&
      updated.call_id
    ) {
      await syncJoinedParticipantAcrossCallId(
        serviceClient,
        updated.call_id,
        user.id,
        typeof updated.id === 'string' ? updated.id : undefined,
      )
    }

    if (['ended', 'missed', 'declined', 'failed'].includes(nextStatus)) {
      // A hang-up, or a 1:1 decline, closes the room even if a phone is still in it.
      // A room left open is auto-rejoined by a phone that missed the "ended" signal, which then
      // sits in a dead call (and LiveKit keeps refreshing its token) - CastLooms hit this and
      // fixed it the same way. Group calls only reach 'ended' when at most one person remains
      // or the host ended it for everyone (counted from LiveKit, not the participants array),
      // so closing is right there too. A 'missed' signal can come from a second device of someone
      // already on the call, so it only closes an empty room.
      const roomToClose = typeof updated.room_id === 'string' ? updated.room_id : ''
      const closeUnconditionally = event === 'end' || (event === 'declined' && !groupCall)
      if (roomToClose && closeUnconditionally && sessionProvider(updated) === 'livekit') {
        void deleteLiveKitRoom(roomToClose)
      } else {
        void deleteLiveKitRoomIfEmpty(updated)
      }
    }

    if (event === 'accept' && nextStatus === 'active' && device_session_id && !groupCall) {
      const callIdForMessage = String(updated.call_id || call_id || '').trim()
      const callTypeForMessage = updated.call_type === 'video' ? 'video' : 'audio'
      const roomIdForMessage = String(updated.room_id || '').trim()
      if (callIdForMessage) {
        await persistAcceptedOnAnotherDeviceChatMessage(serviceClient, {
          threadId,
          callId: callIdForMessage,
          callType: callTypeForMessage,
          calleeUserId: user.id,
          acceptingSessionId: device_session_id,
          ...(roomIdForMessage ? { roomId: roomIdForMessage } : {}),
        })
      }
    }

    const preview =
      nextStatus === 'ended'
        ? 'Call ended'
        : nextStatus === 'missed'
          ? 'Missed call'
          : nextStatus === 'declined'
            ? 'Call declined'
            : nextStatus === 'active'
              ? 'Call accepted'
              : 'Call update'
    await touchThreadPreview(serviceClient, threadId, preview)

    const shouldSendTerminalStatusPush =
      event === 'accept' ||
      event === 'end' ||
      (event === 'declined' && !groupCall) ||
      (event === 'missed' && !groupCall)

    if (
      shouldSendTerminalStatusPush &&
      (nextStatus === 'missed' || nextStatus === 'declined' || nextStatus === 'active' || nextStatus === 'ended')
    ) {
      const actorName = await resolveActorName(serviceClient, user.id)
      const callType = (updated.call_type === 'video' ? 'video' : 'audio') as 'video' | 'audio'
      const metaObj =
        updated.metadata && typeof updated.metadata === 'object' && !Array.isArray(updated.metadata)
          ? (updated.metadata as Record<string, unknown>)
          : {}
      const actorAvatar =
        (typeof metaObj.callerAvatarUrl === 'string' && metaObj.callerAvatarUrl.trim()) ||
        (typeof metaObj.caller_avatar_url === 'string' && metaObj.caller_avatar_url.trim()) ||
        (await resolveActorAvatar(serviceClient, user.id))
      const targetUserId =
        (typeof metaObj.targetUserId === 'string' && metaObj.targetUserId) ||
        (typeof metaObj.target_user_id === 'string' && metaObj.target_user_id) ||
        null

      const recipients = await resolveCallNotificationRecipients(
        serviceClient,
        threadId,
        user.id,
        nextParticipants,
        { isGroup: groupCall, targetUserId },
      )
      const notificationRecipients =
        nextStatus === 'active'
          ? Array.from(new Set([...recipients, user.id]))
          : recipients
      if (notificationRecipients.length > 0) {
        const status = nextStatus as 'missed' | 'declined' | 'active' | 'ended'
        const title =
          status === 'declined'
            ? 'Call declined'
            : status === 'ended'
              ? 'Call ended'
              : status === 'active'
                ? 'Call accepted'
                : 'Missed Call'
        const message =
          status === 'declined'
            ? `${actorName} declined your ${callType} call`
            : status === 'ended'
              ? 'Call ended'
              : status === 'active'
                ? `${actorName} accepted your ${callType} call`
                : missedCallPushBody(
                    user.id,
                    actorName,
                    callType,
                    String(updated.created_by || ''),
                    targetUserId,
                  )

        const pushData = toPushDataRecord({
          type: status,
          call_type: callType,
          room_id: String(updated.room_id || ''),
          thread_id: threadId,
          actor_name: actorName,
          call_id: String(updated.call_id || ''),
          callId: String(updated.call_id || ''),
          caller_id: user.id,
          caller_name: actorName,
          ...(actorAvatar
            ? {
                caller_avatar_url: actorAvatar,
                actor_avatar: actorAvatar,
                sender_image: actorAvatar,
              }
            : {}),
          sent_at: new Date().toISOString(),
          url: threadId ? `/chat?thread=${threadId}` : '/feed',
        })

        await Promise.allSettled(
          notificationRecipients.map(async (user_id) => {
            try {
              const response = await fetch(`${apiBaseUrl}/api/push-notifications`, {
                method: 'POST',
                headers: pushRequestHeaders(request),
                body: JSON.stringify({
                  user_id,
                  title,
                  body: message,
                  notification_type: 'call',
                  skip_db: status === 'active',
                  tag: `call-status-${status}-${threadId}`,
                  requireInteraction: false,
                  silent: false,
                  vibrate: [200, 100, 200],
                  ...(actorAvatar ? { sender_image: actorAvatar } : {}),
                  data: pushData,
                  ...(device_session_id && (status === 'active' || status === 'declined')
                    ? {
                        device_session_id,
                        device_session_actor_id: user.id,
                      }
                    : {}),
                }),
                cache: 'no-store',
              })

              if (!response.ok) {
                const responseBody = await response.text().catch(() => '')
                console.error('Failed to send call status push via /api/push-notifications', {
                  status: response.status,
                  statusText: response.statusText,
                  body: responseBody,
                  user_id,
                  call_status: status,
                })
              }
            } catch (error) {
              console.error('Failed to call /api/push-notifications for call status', {
                error: error instanceof Error ? error.message : String(error),
                user_id,
                call_status: status,
              })
            }
          })
        )
      }
    }

    const lastSignal =
      typeof metaPatch.last_signal === 'string'
        ? metaPatch.last_signal
        : typeof nextMetadata.last_signal === 'string'
          ? String(nextMetadata.last_signal)
          : ''

    if (MID_CALL_PUSH_EVENTS.has(event || '') || lastSignal === 'participant_declined' || lastSignal === 'participant_missed') {
      const actorName = await resolveActorName(serviceClient, user.id)
      const callType = (updated.call_type === 'video' ? 'video' : 'audio') as 'video' | 'audio'
      const metaObj =
        updated.metadata && typeof updated.metadata === 'object' && !Array.isArray(updated.metadata)
          ? (updated.metadata as Record<string, unknown>)
          : {}
      const targetUserId =
        (typeof metaObj.targetUserId === 'string' && metaObj.targetUserId) ||
        (typeof metaObj.target_user_id === 'string' && metaObj.target_user_id) ||
        null
      const signal = lastSignal || event || 'call_update'
      const recipients = await resolveCallNotificationRecipients(
        serviceClient,
        threadId,
        user.id,
        Array.isArray(updated.participants) ? (updated.participants as string[]) : [],
        { isGroup: groupCall, targetUserId },
      )
      await sendMidCallPushNotifications(apiBaseUrl, pushRequestHeaders(request), recipients, {
        signal,
        actorName,
        actorId: user.id,
        callType,
        threadId,
        callId: String(updated.call_id || ''),
        roomId: String(updated.room_id || ''),
      })
    }

    return jsonResponse({ session: sanitizeCallSession(updated) })
  } catch (e: any) {
    if (e.message === 'Unauthorized' || e.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(e.message || 'Failed to update call session', 500)
  }
}
