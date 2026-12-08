/** WhatsApp-like join window: a few minutes early through 2 hours after start. */
export const SCHEDULED_CALL_JOIN_EARLY_MS = 5 * 60_000
export const SCHEDULED_CALL_JOIN_LATE_MS = 2 * 60 * 60_000

export function parseScheduledAtMs(scheduledAt: string | null | undefined): number | null {
  if (!scheduledAt) return null
  const t = Date.parse(scheduledAt)
  return Number.isFinite(t) ? t : null
}

export function isScheduledCallEnded(
  scheduledAt: string | null | undefined,
  status?: string | null,
  now = Date.now()
): boolean {
  if (status === 'completed' || status === 'cancelled' || status === 'missed') return true
  const t = parseScheduledAtMs(scheduledAt)
  if (t == null) return true
  return t < now - SCHEDULED_CALL_JOIN_LATE_MS
}

export function isScheduledCallJoinWindow(
  scheduledAt: string | null | undefined,
  status?: string | null,
  now = Date.now()
): boolean {
  if (status === 'completed' || status === 'cancelled' || status === 'missed') return false
  const t = parseScheduledAtMs(scheduledAt)
  if (t == null) return false
  return now >= t - SCHEDULED_CALL_JOIN_EARLY_MS && now <= t + SCHEDULED_CALL_JOIN_LATE_MS
}

/** True once the scheduled start time has been reached (and still within join window). */
export function isScheduledCallDue(
  scheduledAt: string | null | undefined,
  status?: string | null,
  now = Date.now()
): boolean {
  if (!isScheduledCallJoinWindow(scheduledAt, status, now)) return false
  const t = parseScheduledAtMs(scheduledAt)
  if (t == null) return false
  return now >= t
}

export function isScheduledCallUpcoming(
  scheduledAt: string | null | undefined,
  status?: string | null,
  now = Date.now()
): boolean {
  if (status === 'completed' || status === 'cancelled' || status === 'missed') return false
  const t = parseScheduledAtMs(scheduledAt)
  if (t == null) return false
  return t >= now - SCHEDULED_CALL_JOIN_LATE_MS
}
