import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteLiveKitRoom, listLiveKitParticipantIdentities } from '@/lib/call-media/livekit'

/** Time the caller gets to arrive after the other person answers. */
export const EMPTY_CALL_GRACE_SECONDS = 60
/** Second look before ending anything, so a short network drop is not mistaken for an empty call. */
export const EMPTY_CALL_RECHECK_MS = 20_000
const BATCH = 200

type SessionRow = {
  id: string
  room_id: string | null
  metadata: Record<string, unknown> | null
  participants: unknown
  started_at: string | null
  created_at: string | null
}

export type EndEmptyCallsResult = {
  checked: number
  ended: number
}

/**
 * When a one-to-one call was answered, or null if this pass must leave it alone.
 *
 * Only calls somebody pressed Answer on are considered. A group call, or a host waiting in a
 * scheduled call or an invite link, can rightly have one person in it for a while.
 */
export function answeredOneToOneAtMs(row: Pick<SessionRow, 'metadata' | 'participants'>): number | null {
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {}
  const provider = typeof meta.provider === 'string' ? meta.provider.trim().toLowerCase() : ''
  if (provider !== 'livekit' || meta.isGroupCall === true || meta.isGroupCall === 'true') return null
  if (Array.isArray(row.participants) && row.participants.length > 2) return null
  if (typeof meta.acceptedBy !== 'string' || typeof meta.acceptedAt !== 'string') return null
  const answeredAt = Date.parse(meta.acceptedAt)
  return Number.isFinite(answeredAt) ? answeredAt : null
}

/**
 * Ends answered one-to-one calls that have at most one person in the LiveKit room.
 *
 * The heartbeat route already ends such calls, but the phone apps beat straight into the
 * database (`call_session_heartbeat`), which knows nothing about LiveKit. On 29 Dec 2026 an
 * iPhone answered a call whose caller's browser never got into the room, and sat in it for
 * minutes: every beat said "still here", so `reapStaleActiveCalls` never looked at it either.
 *
 * Closing the room and marking the session ended is what installed apps already listen for.
 */
export async function endEmptyOneToOneCalls(supabase: SupabaseClient): Promise<EndEmptyCallsResult> {
  const { data, error } = await supabase
    .from('call_sessions')
    .select('id, room_id, metadata, participants, started_at, created_at')
    .eq('status', 'active')
    .order('created_at', { ascending: true })
    .limit(BATCH)
  if (error) throw new Error(error.message)

  const answeredBefore = Date.now() - EMPTY_CALL_GRACE_SECONDS * 1000
  const rows = ((data ?? []) as SessionRow[]).filter((row) => {
    const answeredAt = answeredOneToOneAtMs(row)
    return answeredAt !== null && answeredAt <= answeredBefore && Boolean(row.room_id?.trim())
  })
  const result: EndEmptyCallsResult = { checked: rows.length, ended: 0 }

  const suspects = await keepEmpty(rows)
  if (suspects.length === 0) return result
  await new Promise((resolve) => setTimeout(resolve, EMPTY_CALL_RECHECK_MS))

  for (const row of await keepEmpty(suspects)) {
    // Read again: the call may have ended, or changed, during the wait.
    const { data: fresh } = await supabase
      .from('call_sessions')
      .select('id, room_id, metadata, participants, started_at, created_at')
      .eq('id', row.id)
      .eq('status', 'active')
      .maybeSingle()
    const current = fresh as SessionRow | null
    if (!current || answeredOneToOneAtMs(current) === null) continue

    const now = new Date().toISOString()
    const started = Date.parse(current.started_at || current.created_at || now)
    const duration = Math.floor((Date.now() - started) / 1000)
    const { data: endedRows, error: endError } = await supabase
      .from('call_sessions')
      .update({
        status: 'ended',
        ended_at: now,
        duration_seconds: Number.isFinite(duration) ? Math.max(0, duration) : null,
        updated_at: now,
        metadata: {
          ...(current.metadata ?? {}),
          last_signal: 'ended',
          reapedBy: 'empty_call_reaper',
          endedAt: now,
        },
      })
      .eq('id', row.id)
      .eq('status', 'active')
      .select('id')
    if (!endError && endedRows && endedRows.length > 0) {
      result.ended += 1
      const roomId = (current.room_id || '').trim()
      if (roomId && !(await roomHasAnotherLiveCall(supabase, roomId, row.id))) {
        await deleteLiveKitRoom(roomId)
      }
    }
  }

  return result
}

/**
 * The room id on a call row is whatever the client that created it sent, and an invite can put
 * two rows on one room. Never close a room another live call is using; when unsure, leave it open.
 */
async function roomHasAnotherLiveCall(
  supabase: SupabaseClient,
  roomId: string,
  endedSessionId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('call_sessions')
    .select('id')
    .eq('room_id', roomId)
    .in('status', ['initiated', 'ringing', 'active'])
    .neq('id', endedSessionId)
    .limit(1)
  return Boolean(error) || (data ?? []).length > 0
}

/** Rows whose room has at most one person. A room LiveKit cannot be asked about is left alone. */
async function keepEmpty(rows: SessionRow[]): Promise<SessionRow[]> {
  const empty: SessionRow[] = []
  for (const row of rows) {
    const identities = await listLiveKitParticipantIdentities((row.room_id || '').trim())
    if (identities !== null && identities.length <= 1) empty.push(row)
  }
  return empty
}
