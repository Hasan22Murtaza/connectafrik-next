import type { SupabaseClient } from '@supabase/supabase-js'
import { isCallRoomId, wasCallRoomCreatedFor } from './room-id'

const LIVE_STATUSES = ['initiated', 'ringing', 'active']
/** VideoSDK names its own rooms. livekit.ts refuses these, so they cannot reach a LiveKit room. */
const VIDEOSDK_ROOM_ID = /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/

type CallRoomRow = {
  room_id?: unknown
  status?: unknown
  created_by?: unknown
  participants?: unknown
}

/** Started this call, or answered or joined it. Being rung is not enough. */
export function isOnCall(row: CallRoomRow, userId: string): boolean {
  const uid = userId.trim().toLowerCase()
  const people = [row.created_by, ...(Array.isArray(row.participants) ? row.participants : [])]
  return people.some((id) => typeof id === 'string' && id.trim().toLowerCase() === uid)
}

/**
 * Whether `userId` may put `roomId` on a new call record. The record is what lets people into the
 * room and what closes it, so naming somebody else's room must not be possible.
 *
 * Allowed: the room this server just created for them. Also a room they are on a live call in, under
 * the same call id: older apps add people to a call by posting it again to another chat.
 */
export async function mayUseRoomForCall(
  supabase: SupabaseClient,
  { userId, roomId, callId }: { userId: string; roomId: string; callId: string },
): Promise<boolean> {
  const { data, error } = await supabase
    .from('call_sessions')
    .select('room_id, status, created_by, participants')
    .eq('call_id', callId)
    .limit(200)
  if (error) throw new Error(error.message)
  const sameCall = (data ?? []) as CallRoomRow[]

  // One call, one room. Joins and encryption keys are matched by call id, so a second room under
  // somebody else's call id would mix the two calls up.
  if (sameCall.some((row) => row.room_id !== roomId)) return false
  if (sameCall.some((row) => LIVE_STATUSES.includes(String(row.status)) && isOnCall(row, userId))) return true
  if (isCallRoomId(roomId)) return wasCallRoomCreatedFor(roomId, userId)
  if (!VIDEOSDK_ROOM_ID.test(roomId)) return false

  // These ids carry no signature, so the room belongs to whoever used it first.
  const { data: usedBy, error: usedByError } = await supabase
    .from('call_sessions')
    .select('created_by')
    .eq('room_id', roomId)
    .neq('created_by', userId)
    .limit(1)
  if (usedByError) throw new Error(usedByError.message)
  return (usedBy ?? []).length === 0
}
