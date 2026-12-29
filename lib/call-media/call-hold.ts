import { createServiceClient } from '@/lib/supabase-server'
import {
  isLiveKitConfigured,
  setLiveKitParticipantHold,
} from '@/lib/call-media/livekit'

export const HOLD_ATTRIBUTE = 'hold'
export const LIVE_CALL_STATUSES = ['initiated', 'ringing', 'active'] as const

export type HoldMap = Record<string, boolean>

export type CallHoldSessionRow = {
  id: string
  call_id: string | null
  room_id: string | null
  status: string | null
  created_by: string | null
  participants: unknown
  metadata: unknown
  thread_id?: string | null
}

export type CallHoldParticipant = {
  userId: string
  identity: string
  onHold: boolean
}

export type CallHoldState = {
  callId: string
  roomId: string
  status: string
  held: boolean
  participants: CallHoldParticipant[]
}

export type CallHoldError = {
  status: 400 | 401 | 403 | 404 | 409 | 500
  message: string
}

export function parseHoldRequestBody(
  body: unknown,
): { ok: true; onHold: boolean } | { ok: false; error: CallHoldError } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: { status: 400, message: 'JSON body is required' } }
  }
  const onHold = (body as { onHold?: unknown }).onHold
  if (typeof onHold !== 'boolean') {
    return { ok: false, error: { status: 400, message: 'onHold must be a boolean' } }
  }
  return { ok: true, onHold }
}

export function normalizeHoldId(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export function parseHoldMap(metadata: unknown): HoldMap {
  const meta =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {}
  const raw = meta.holds
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: HoldMap = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = normalizeHoldId(key)
    if (!id) continue
    out[id] = value === true || value === 'true' || value === 1 || value === '1'
  }
  return out
}

export function mergeHoldMaps(...maps: HoldMap[]): HoldMap {
  const out: HoldMap = {}
  for (const map of maps) {
    for (const [id, onHold] of Object.entries(map)) {
      if (onHold) out[id] = true
      else if (out[id] !== true) out[id] = false
    }
  }
  return out
}

export function isCallHeld(holds: HoldMap): boolean {
  return Object.values(holds).some(Boolean)
}

export function sessionHasHold(row: { metadata?: unknown } | null | undefined): boolean {
  return isCallHeld(parseHoldMap(row?.metadata))
}

export function participantIdsFromSession(row: CallHoldSessionRow): string[] {
  const ids = new Set<string>()
  const created = normalizeHoldId(row.created_by)
  if (created) ids.add(created)
  if (Array.isArray(row.participants)) {
    for (const part of row.participants) {
      const id = normalizeHoldId(part)
      if (id) ids.add(id)
    }
  }
  const meta =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {}
  for (const key of ['targetUserId', 'target_user_id', 'lastInvitedUserId'] as const) {
    const id = normalizeHoldId(meta[key])
    if (id) ids.add(id)
  }
  if (Array.isArray(meta.invitedUserIds)) {
    for (const value of meta.invitedUserIds) {
      const id = normalizeHoldId(value)
      if (id) ids.add(id)
    }
  }
  return [...ids]
}

export function userIsCallParticipant(row: CallHoldSessionRow, userId: string): boolean {
  const uid = normalizeHoldId(userId)
  if (!uid) return false
  return participantIdsFromSession(row).includes(uid)
}

export function holdStateFromSessions(
  rows: CallHoldSessionRow[],
  fallbackCallId: string,
): CallHoldState {
  const primary = rows[0]
  const holds = mergeHoldMaps(...rows.map((row) => parseHoldMap(row.metadata)))
  const ids = new Set<string>()
  for (const row of rows) {
    for (const id of participantIdsFromSession(row)) ids.add(id)
  }
  for (const id of Object.keys(holds)) ids.add(id)
  const participants = [...ids].map((userId) => ({
    userId,
    identity: userId,
    onHold: holds[userId] === true,
  }))
  return {
    callId: String(primary?.call_id || fallbackCallId || ''),
    roomId: String(primary?.room_id || ''),
    status: String(primary?.status || ''),
    held: isCallHeld(holds),
    participants,
  }
}

export function applyHoldToMap(holds: HoldMap, userId: string, onHold: boolean): HoldMap {
  const next = { ...holds }
  const id = normalizeHoldId(userId)
  if (!id) return next
  if (onHold) next[id] = true
  else delete next[id]
  return next
}

function sessionProvider(row: CallHoldSessionRow): string {
  const meta =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {}
  return typeof meta.provider === 'string' ? meta.provider.trim() : ''
}

function mergeMetadata(existing: unknown, holds: HoldMap): Record<string, unknown> {
  const base =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {}
  return { ...base, holds }
}

type ServiceClient = ReturnType<typeof createServiceClient>

export async function findCallSessionsByCallId(
  service: ServiceClient,
  callId: string,
): Promise<CallHoldSessionRow[]> {
  const id = callId.trim()
  if (!id) return []
  const select = 'id, call_id, room_id, status, created_by, participants, metadata, thread_id'
  const seen = new Set<string>()
  const out: CallHoldSessionRow[] = []

  const lookup = async (column: 'call_id' | 'room_id', liveOnly: boolean) => {
    let query = service.from('call_sessions').select(select).eq(column, id)
    if (liveOnly) query = query.in('status', [...LIVE_CALL_STATUSES])
    const { data, error } = await query.order('updated_at', { ascending: false }).limit(10)
    if (error) throw new Error(error.message)
    for (const row of (data ?? []) as CallHoldSessionRow[]) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      out.push(row)
    }
  }

  await lookup('call_id', true)
  await lookup('room_id', true)
  if (out.length === 0) {
    await lookup('call_id', false)
    await lookup('room_id', false)
  }
  return out
}

export async function holdOnForToken(roomId: string, userId: string): Promise<boolean> {
  try {
    const service = createServiceClient()
    const rows = await findCallSessionsByCallId(service, roomId)
    const live = rows.filter((row) =>
      LIVE_CALL_STATUSES.includes(String(row.status) as (typeof LIVE_CALL_STATUSES)[number]),
    )
    const holds = mergeHoldMaps(...(live.length ? live : rows).map((row) => parseHoldMap(row.metadata)))
    return holds[normalizeHoldId(userId)] === true
  } catch {
    return false
  }
}

async function persistHolds(
  service: ServiceClient,
  rows: CallHoldSessionRow[],
  holds: HoldMap,
): Promise<void> {
  const now = new Date().toISOString()
  const liveRows = rows.filter((row) =>
    LIVE_CALL_STATUSES.includes(String(row.status) as (typeof LIVE_CALL_STATUSES)[number]),
  )
  const targets = liveRows.length ? liveRows : rows.slice(0, 1)
  await Promise.all(
    targets.map(async (row) => {
      const { error } = await service
        .from('call_sessions')
        .update({
          metadata: mergeMetadata(row.metadata, holds),
          updated_at: now,
        })
        .eq('id', row.id)
      if (error) throw new Error(error.message)
    }),
  )
}

export async function loadCallHoldState(
  callId: string,
  userId: string,
): Promise<{ ok: true; state: CallHoldState } | { ok: false; error: CallHoldError }> {
  const service = createServiceClient()
  const rows = await findCallSessionsByCallId(service, callId)
  if (rows.length === 0) {
    return { ok: false, error: { status: 404, message: 'Call not found' } }
  }
  const allowed = rows.some((row) => userIsCallParticipant(row, userId))
  if (!allowed) {
    return { ok: false, error: { status: 403, message: 'Only call participants can view hold state' } }
  }
  return { ok: true, state: holdStateFromSessions(rows, callId) }
}

export async function setCallHoldState(options: {
  callId: string
  userId: string
  onHold: boolean
}): Promise<{ ok: true; state: CallHoldState } | { ok: false; error: CallHoldError }> {
  const userId = normalizeHoldId(options.userId)
  const callId = options.callId.trim()
  if (!callId) {
    return { ok: false, error: { status: 400, message: 'callId is required' } }
  }
  if (!userId) {
    return { ok: false, error: { status: 401, message: 'Unauthorized' } }
  }

  const service = createServiceClient()
  const rows = await findCallSessionsByCallId(service, callId)
  if (rows.length === 0) {
    return { ok: false, error: { status: 404, message: 'Call not found' } }
  }

  const liveRows = rows.filter((row) => String(row.status) === 'active')
  if (liveRows.length === 0) {
    const ended = rows.every((row) =>
      ['ended', 'missed', 'declined', 'failed'].includes(String(row.status)),
    )
    return {
      ok: false,
      error: {
        status: ended ? 409 : 409,
        message: ended ? 'Call is not active' : 'Call must be active to hold or resume',
      },
    }
  }

  if (!liveRows.some((row) => userIsCallParticipant(row, userId))) {
    return { ok: false, error: { status: 403, message: 'Only call participants can hold or resume' } }
  }

  const provider = sessionProvider(liveRows[0])
  if (provider && provider !== 'livekit') {
    return { ok: false, error: { status: 409, message: 'Hold is available on LiveKit calls' } }
  }

  const currentHolds = mergeHoldMaps(...liveRows.map((row) => parseHoldMap(row.metadata)))
  const already = currentHolds[userId] === true
  const nextHolds = applyHoldToMap(currentHolds, userId, options.onHold)

  if (already !== options.onHold) {
    await persistHolds(service, liveRows, nextHolds)
  }

  const roomId = String(liveRows[0].room_id || '').trim()
  if (roomId && isLiveKitConfigured()) {
    try {
      await setLiveKitParticipantHold(roomId, userId, options.onHold)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      // Participant may be briefly gone during reconnect / app restart.
      // Database state is the restore source; token attributes reapply on rejoin.
      if (!/not found|does not exist|404|participant/i.test(message)) {
        console.warn('[call-hold] updateParticipant failed', message)
        return { ok: false, error: { status: 500, message: 'Could not update hold state' } }
      }
    }
  }

  const refreshed = await findCallSessionsByCallId(service, callId)
  return { ok: true, state: holdStateFromSessions(refreshed.length ? refreshed : liveRows, callId) }
}
