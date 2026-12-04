import type { SupabaseClient } from '@supabase/supabase-js'
import { createNotification } from '@/lib/notifications/createNotification'

/** Remind participants this many minutes before the call starts. */
export const SCHEDULED_CALL_REMINDER_LEAD_MINUTES = 15

/** Also catch slightly overdue scheduled calls that never got a reminder. */
export const SCHEDULED_CALL_REMINDER_GRACE_MINUTES = 5

export type ScheduledCallReminderResult = {
  scanned: number
  reminded: number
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

export async function processScheduledCallReminders(
  serviceClient: SupabaseClient,
  now: Date = new Date()
): Promise<ScheduledCallReminderResult> {
  const leadMs = SCHEDULED_CALL_REMINDER_LEAD_MINUTES * 60_000
  const graceMs = SCHEDULED_CALL_REMINDER_GRACE_MINUTES * 60_000
  const windowStart = new Date(now.getTime() - graceMs).toISOString()
  const windowEnd = new Date(now.getTime() + leadMs).toISOString()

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
    return { scanned: 0, reminded: 0, notifications: 0, errors: [error.message] }
  }

  const rows = (dueCalls || []) as Array<ScheduledCallRow & { timezone?: string | null }>
  const result: ScheduledCallReminderResult = {
    scanned: rows.length,
    reminded: 0,
    notifications: 0,
    errors: [],
  }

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

    const recipients = Array.from(
      new Set(
        (Array.isArray(call.participant_ids) ? call.participant_ids : [])
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    )
    if (recipients.length === 0) {
      recipients.push(call.created_by)
    }

    const callLabel = call.call_type === 'video' ? 'video' : 'audio'
    const when = formatWhen(call.scheduled_at, call.timezone)
    const title = call.title?.trim() || `Upcoming ${callLabel} call`
    const message = `${title} starts at ${when}`

    const settled = await Promise.allSettled(
      recipients.map((userId) =>
        createNotification({
          user_id: userId,
          type: 'call',
          title: 'Scheduled call reminder',
          message,
          data: {
            thread_id: call.thread_id,
            scheduled_call_id: call.id,
            call_type: call.call_type,
            scheduled_at: call.scheduled_at,
            actor_id: call.created_by,
            sender_id: call.created_by,
            reminder: true,
          },
        })
      )
    )

    result.reminded += 1
    result.notifications += settled.filter((s) => s.status === 'fulfilled').length
    for (const item of settled) {
      if (item.status === 'rejected') {
        result.errors.push(
          `${call.id}: ${item.reason instanceof Error ? item.reason.message : String(item.reason)}`
        )
      }
    }
  }

  return result
}
