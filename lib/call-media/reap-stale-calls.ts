import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteLiveKitRoom, listLiveKitParticipantIdentities } from '@/lib/call-media/livekit'

/** Same window as the SQL reaper used to apply on its own. */
export const STALE_HEARTBEAT_SECONDS = 90
const BATCH = 200

type SessionRow = {
  id: string
  status: string
  room_id: string | null
  metadata: Record<string, unknown> | null
  started_at: string | null
  created_at: string | null
  updated_at: string | null
  last_heartbeat_at: string | null
}

export type ReapResult = {
  checked: number
  kept_alive: number
  ended: number
  skipped_unknown: number
}

function provider(row: SessionRow): string {
  const p = row.metadata && typeof row.metadata.provider === 'string' ? row.metadata.provider : ''
  return p.trim().toLowerCase()
}

/**
 * Ends `active` calls whose heartbeat went quiet — but asks LiveKit first.
 *
 * Phones can stop heartbeating while a call is perfectly healthy (screen locked, app in the
 * background, a slow network). The SQL reaper used to end every such call 90 s after the last
 * beat, cutting off two people who were still talking. CastLooms had the same bug and fixed it
 * this way: if LiveKit still has two or more people in the room, the call is alive — refresh
 * its heartbeat. Only a room with fewer than two people is ended (and closed).
 *
 * A session LiveKit cannot be asked about (other provider, LiveKit unreachable) is left alone;
 * the SQL reaper stays on as a slower backstop for those.
 */
export async function reapStaleActiveCalls(supabase: SupabaseClient): Promise<ReapResult> {
  const cutoff = new Date(Date.now() - STALE_HEARTBEAT_SECONDS * 1000).toISOString()
  const { data, error } = await supabase
    .from('call_sessions')
    .select('id, status, room_id, metadata, started_at, created_at, updated_at, last_heartbeat_at')
    .eq('status', 'active')
    .or(`last_heartbeat_at.lte.${cutoff},and(last_heartbeat_at.is.null,updated_at.lte.${cutoff})`)
    .order('last_heartbeat_at', { ascending: true, nullsFirst: true })
    .limit(BATCH)
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as SessionRow[]
  const result: ReapResult = { checked: rows.length, kept_alive: 0, ended: 0, skipped_unknown: 0 }

  for (const row of rows) {
    const roomId = (row.room_id || '').trim()
    if (!roomId || provider(row) !== 'livekit') {
      result.skipped_unknown += 1
      continue
    }

    const identities = await listLiveKitParticipantIdentities(roomId)
    if (identities === null) {
      result.skipped_unknown += 1
      continue
    }

    const now = new Date().toISOString()
    const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {}

    if (identities.length >= 2) {
      const { error: keepError } = await supabase
        .from('call_sessions')
        .update({
          last_heartbeat_at: now,
          updated_at: now,
          metadata: { ...meta, last_liveness_check_at: now, last_liveness_source: 'livekit' },
        })
        .eq('id', row.id)
        .eq('status', 'active')
      if (!keepError) result.kept_alive += 1
      continue
    }

    const started = row.started_at || row.created_at || now
    const duration = Math.max(0, Math.floor((Date.now() - Date.parse(started)) / 1000))
    const { data: endedRows, error: endError } = await supabase
      .from('call_sessions')
      .update({
        status: 'ended',
        ended_at: now,
        duration_seconds: Number.isFinite(duration) ? duration : null,
        updated_at: now,
        metadata: {
          ...meta,
          last_signal: 'heartbeat_timeout',
          reapedBy: 'livekit_reaper',
          endedAt: now,
          livekitParticipantsAtReap: identities.length,
        },
      })
      .eq('id', row.id)
      .eq('status', 'active')
      .select('id')
    if (!endError && endedRows && endedRows.length > 0) {
      result.ended += 1
      await deleteLiveKitRoom(roomId)
    }
  }

  return result
}
