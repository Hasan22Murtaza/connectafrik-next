/** Per-thread notification mute durations (WhatsApp-style). */

export const MUTE_DURATION_OPTIONS = [
  { value: '8h' as const, label: '8 hours', ms: 8 * 60 * 60 * 1000 },
  { value: '1w' as const, label: '1 week', ms: 7 * 24 * 60 * 60 * 1000 },
  { value: 'always' as const, label: 'Always', ms: null },
] as const

export type MuteDurationValue = (typeof MUTE_DURATION_OPTIONS)[number]['value']

/** Far-future sentinel for “Always” mute (year 9999). */
export const MUTE_ALWAYS_UNTIL = '9999-12-31T23:59:59.999Z'

export function isMuteDurationValue(v: unknown): v is MuteDurationValue {
  return v === '8h' || v === '1w' || v === 'always'
}

export function computeMutedUntil(
  duration: MuteDurationValue,
  from: Date = new Date()
): string {
  if (duration === 'always') return MUTE_ALWAYS_UNTIL
  const opt = MUTE_DURATION_OPTIONS.find((o) => o.value === duration)
  const ms = opt?.ms ?? 8 * 60 * 60 * 1000
  return new Date(from.getTime() + ms).toISOString()
}

export function isThreadMuted(mutedUntil: string | null | undefined, now = new Date()): boolean {
  if (!mutedUntil) return false
  const t = Date.parse(mutedUntil)
  if (!Number.isFinite(t)) return false
  return t > now.getTime()
}

export function muteLabel(mutedUntil: string | null | undefined): string {
  if (!isThreadMuted(mutedUntil)) return 'Off'
  if (mutedUntil === MUTE_ALWAYS_UNTIL || (mutedUntil && mutedUntil.startsWith('9999'))) {
    return 'Always'
  }
  try {
    return `Until ${new Date(mutedUntil!).toLocaleString()}`
  } catch {
    return 'On'
  }
}
