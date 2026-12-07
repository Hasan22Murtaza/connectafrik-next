import type { SupabaseClient } from '@supabase/supabase-js'
import { createNotification } from '@/lib/notifications/createNotification'

/** Remind participants this many minutes before the call starts. */
export const SCHEDULED_CALL_REMINDER_LEAD_MINUTES = 15

/** Also catch slightly overdue scheduled calls that never got a reminder. */
export const SCHEDULED_CALL_REMINDER_GRACE_MINUTES = 5

/** Notify participants when the scheduled start time has arrived. */
export const SCHEDULED_CALL_START_GRACE_MINUTES = 3

export type ScheduledCallReminderResult = {
  scanned: number
  reminded: number
  starting: number
  notifications: number
  errors: string[]
}

type ScheduledCallRow = {
  id: string
  thread_id: string
  created_by: string
  call_type: 'audio' | 'video' | string
  title: string | null
  scheduled_at: string
  participant_ids: string[] | null
}

function formatWhen(iso: string, timezone?: string | null): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone || undefined,
    }).format(new Date(iso))
  } catch {
    try {
      return new Date(iso).toLocaleString()
    } catch {
      return iso
    }
  }
}

async function notifyRecipients(
  call: ScheduledCallRow & { timezone?: string | null },
  params: {
    title: string
    message: string
    starting?: boolean
    reminder?: boolean
  }
): Promise<{ sent: number; errors: string[] }> {
  const recipients = Array.from(
    new Set(
      (Array.isArray(call.participant_ids) ? call.participant_ids : []).filter(
        (id): id is string => typeof id === 'string' && id.length > 0
      )
    )
  )
  if (recipients.length === 0) recipients.push(call.created_by)

  const settled = await Promise.allSettled(
    recipients.map((userId) =>
      createNotification({
        user_id: userId,
        type: 'call',
        title: params.title,
        message: params.message,
        data: {
          thread_id: call.thread_id,
          scheduled_call_id: call.id,
          call_type: call.call_type,
          scheduled_at: call.scheduled_at,
          actor_id: call.created_by,
          sender_id: call.created_by,
          reminder: params.reminder === true,
          starting: params.starting === true,
        },
      })
    )
  )

  const errors: string[] = []
  for (const item of settled) {
    if (item.status === 'rejected') {
      errors.push(
        `${call.id}: ${item.reason instanceof Error ? item.reason.message : String(item.reason)}`
      )
    }
  }
  return {
    sent: settled.filter((s) => s.status === 'fulfilled').length,
    errors,
  }
}

export async function processScheduledCallReminders(
  serviceClient: SupabaseClient,
  now: Date = new Date()
): Promise<ScheduledCallReminderResult> {
  const leadMs = SCHEDULED_CALL_REMINDER_LEAD_MINUTES * 60_000
  const graceMs = SCHEDULED_CALL_REMINDER_GRACE_MINUTES * 60_000
  const startGraceMs = SCHEDULED_CALL_START_GRACE_MINUTES * 60_000
  const windowStart = new Date(now.getTime() - graceMs).toISOString()
  const windowEnd = new Date(now.getTime() + leadMs).toISOString()
  const result: ScheduledCallReminderResult = {
    scanned: 0,
    reminded: 0,
    starting: 0,
    notifications: 0,
    errors: [],
  }

  const { data: dueCalls, error } = await serviceClient
    .from('scheduled_calls')
    .select('id, thread_id, created_by, call_type, title, scheduled_at, timezone, participant_ids')
    .eq('status', 'scheduled')
    .is('reminder_sent_at', null)
    .gte('scheduled_at', windowStart)
    .lte('scheduled_at', windowEnd)
    .order('scheduled_at', { ascending: true })
    .limit(100)

  if (error) {
    return { ...result, errors: [error.message] }
  }

  const rows = (dueCalls || []) as Array<ScheduledCallRow & { timezone?: string | null }>
  result.scanned += rows.length

  for (const call of rows) {
    const claim = await serviceClient
      .from('scheduled_calls')
      .update({
        reminder_sent_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', call.id)
      .eq('status', 'scheduled')
      .is('reminder_sent_at', null)
      .select('id')
      .maybeSingle()

    if (claim.error) {
      result.errors.push(`${call.id}: ${claim.error.message}`)
      continue
    }
    if (!claim.data) continue

    const callLabel = call.call_type === 'video' ? 'video' : 'audio'
    const when = formatWhen(call.scheduled_at, call.timezone)
    const title = call.title?.trim() || `Upcoming ${callLabel} call`
    const startMs = Date.parse(call.scheduled_at)
    const alreadyDue =
      Number.isFinite(startMs) && startMs <= now.getTime() + 30_000

    const notified = await notifyRecipients(call, alreadyDue
      ? {
          title: 'Scheduled call starting',
          message: `${title} is starting now. Tap Join to connect.`,
          starting: true,
        }
      : {
          title: 'Scheduled call reminder',
          message: `${title} starts at ${when}`,
          reminder: true,
        })

    result.reminded += 1
    if (alreadyDue) result.starting += 1
    result.notifications += notified.sent
    result.errors.push(...notified.errors)
  }

  // Second pass: calls that already got the 15-min reminder and are now starting.
  const startWindowStart = new Date(now.getTime() - startGraceMs).toISOString()
  const startWindowEnd = now.toISOString()
  const { data: startingCalls, error: startErr } = await serviceClient
    .from('scheduled_calls')
    .select(
      'id, thread_id, created_by, call_type, title, scheduled_at, timezone, participant_ids, reminder_sent_at, updated_at'
    )
    .eq('status', 'scheduled')
    .not('reminder_sent_at', 'is', null)
    .gte('scheduled_at', startWindowStart)
    .lte('scheduled_at', startWindowEnd)
    .order('scheduled_at', { ascending: true })
    .limit(100)

  if (startErr) {
    result.errors.push(startErr.message)
    return result
  }

  const startRows = (startingCalls || []) as Array<
    ScheduledCallRow & {
      timezone?: string | null
      reminder_sent_at?: string | null
      updated_at?: string | null
    }
  >
  result.scanned += startRows.length

  for (const call of startRows) {
    // Claim start notification by bumping updated_at only when it still equals
    // reminder time (or is older than the start), avoiding a schema migration.
    const reminderAt = call.reminder_sent_at ? Date.parse(call.reminder_sent_at) : NaN
    const updatedAt = call.updated_at ? Date.parse(call.updated_at) : NaN
    if (
      Number.isFinite(reminderAt) &&
      Number.isFinite(updatedAt) &&
      updatedAt > reminderAt + 5_000
    ) {
      // Already claimed a later update (likely start notify or edit).
      continue
    }

    const claim = await serviceClient
      .from('scheduled_calls')
      .update({
        updated_at: now.toISOString(),
      })
      .eq('id', call.id)
      .eq('status', 'scheduled')
      .select('id')
      .maybeSingle()

    if (claim.error) {
      result.errors.push(`${call.id}: ${claim.error.message}`)
      continue
    }
    if (!claim.data) continue

    const callLabel = call.call_type === 'video' ? 'video' : 'audio'
    const title = call.title?.trim() || `${callLabel} call`
    const notified = await notifyRecipients(call, {
      title: 'Scheduled call starting',
      message: `${title} is starting now. Tap Join to connect.`,
      starting: true,
    })
    result.starting += 1
    result.notifications += notified.sent
    result.errors.push(...notified.errors)
  }

  return result
}
