import type { SupabaseClient } from '@supabase/supabase-js'

const UPDATE_CHUNK = 100
const PAGE_SIZE = 1000

function coerceDeletedFor(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((id) => String(id))
}

function chunkIds(ids: string[], size: number): string[][] {
  const out: string[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

/**
 * Append `userId` to `chat_messages.deleted_for` (jsonb uuid list).
 * Live DB column is jsonb — Postgres `ANY()` / `array_append` RPCs fail with
 * "op ANY/ALL (array) requires array on right side".
 */
export async function markMessagesDeletedForUser(
  client: SupabaseClient,
  opts: {
    threadId: string
    userId: string
    /** When set, only these message ids (must belong to thread). */
    messageIds?: string[]
    /** Match clear-thread RPC: skip globally deleted rows. Default true. */
    skipGloballyDeleted?: boolean
  }
): Promise<{ clearedCount: number; error: string | null }> {
  const { threadId, userId, messageIds, skipGloballyDeleted = true } = opts

  const emptyIds: string[] = []
  const partial: Array<{ id: string; deleted_for: string[] }> = []

  if (messageIds?.length) {
    const { data: rows, error: fetchError } = await client
      .from('chat_messages')
      .select('id, deleted_for')
      .eq('thread_id', threadId)
      .in('id', messageIds)

    if (fetchError) return { clearedCount: 0, error: fetchError.message }
    collectTargets(rows, userId, emptyIds, partial)
  } else {
    let from = 0
    for (;;) {
      let query = client
        .from('chat_messages')
        .select('id, deleted_for')
        .eq('thread_id', threadId)
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1)

      if (skipGloballyDeleted) {
        query = query.or('is_deleted.is.null,is_deleted.eq.false')
      }

      const { data: rows, error: fetchError } = await query
      if (fetchError) return { clearedCount: 0, error: fetchError.message }

      const page = rows ?? []
      collectTargets(page, userId, emptyIds, partial)

      if (page.length < PAGE_SIZE) break
      from += PAGE_SIZE
    }
  }

  const now = new Date().toISOString()
  let clearedCount = 0

  for (const ids of chunkIds(emptyIds, UPDATE_CHUNK)) {
    const { error } = await client
      .from('chat_messages')
      .update({ deleted_for: [userId], updated_at: now })
      .in('id', ids)
    if (error) return { clearedCount, error: error.message }
    clearedCount += ids.length
  }

  for (const row of partial) {
    const { error } = await client
      .from('chat_messages')
      .update({
        deleted_for: [...row.deleted_for, userId],
        updated_at: now,
      })
      .eq('id', row.id)
    if (error) return { clearedCount, error: error.message }
    clearedCount += 1
  }

  return { clearedCount, error: null }
}

function collectTargets(
  rows: Array<{ id: string; deleted_for: unknown }> | null | undefined,
  userId: string,
  emptyIds: string[],
  partial: Array<{ id: string; deleted_for: string[] }>
) {
  for (const row of rows ?? []) {
    const current = coerceDeletedFor(row.deleted_for)
    if (current.includes(userId)) continue
    if (current.length === 0) emptyIds.push(row.id)
    else partial.push({ id: row.id, deleted_for: current })
  }
}
