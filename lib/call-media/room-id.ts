import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/**
 * LiveKit addresses a room by name alone, and the media server does not keep one app's rooms apart
 * from another's. So a room id has to show that it came from here, and who it was made for.
 *
 * It is still an ordinary UUID v4 for every client: the first half is random, the second half is a
 * signature over the first half and the user the room was created for.
 */
const CALL_ROOM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function signedHalf(firstHalf: Buffer, userId: string): Buffer {
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!secret) throw new Error('LiveKit API credentials not configured');
  const half = createHmac('sha256', secret)
    .update('call-room-id:v1:')
    .update(firstHalf)
    .update(userId.trim().toLowerCase())
    .digest()
    .subarray(0, 8);
  half[0] = (half[0] & 0x3f) | 0x80; // UUID variant bits
  return half;
}

/** A new LiveKit room id for a call that `userId` is starting. */
export function generateCallRoomId(userId: string): string {
  const firstHalf = randomBytes(8);
  firstHalf[6] = (firstHalf[6] & 0x0f) | 0x40; // UUID version bits
  const hex = Buffer.concat([firstHalf, signedHalf(firstHalf, userId)]).toString('hex');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Whether this can be one of our LiveKit rooms at all. VideoSDK ids and other names are not. */
export function isCallRoomId(roomId: string): boolean {
  return CALL_ROOM_ID.test(roomId);
}

/** Whether this server created the room for `userId`. */
export function wasCallRoomCreatedFor(roomId: string, userId: string): boolean {
  if (!isCallRoomId(roomId) || !userId.trim() || !process.env.LIVEKIT_API_SECRET?.trim()) return false;
  const bytes = Buffer.from(roomId.replace(/-/g, ''), 'hex');
  return timingSafeEqual(bytes.subarray(8), signedHalf(bytes.subarray(0, 8), userId));
}
