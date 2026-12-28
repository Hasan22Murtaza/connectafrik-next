import type { SupabaseClient } from '@supabase/supabase-js'

export type SavedCollection = {
  id: string
  name: string
  created_at: string
  updated_at: string
  items_count: number
}

const NAME_MAX = 80

export function sanitizeCollectionName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(/\s+/g, ' ').trim()
  if (!name || name.length > NAME_MAX) return null
  return name
}

export async function readOptionalJson(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) return {}
  try {
    const body = await request.json()
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>
    }
  } catch {
    return {}
  }
  return {}
}

export async function assertOwnCollection(
  supabase: SupabaseClient,
  userId: string,
  collectionId: string | null
): Promise<{ ok: true } | { ok: false; message: string; status: number }> {
  if (!collectionId) return { ok: true }
  const { data, error } = await supabase
    .from('saved_collections')
    .select('id')
    .eq('id', collectionId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) return { ok: false, message: error.message, status: 400 }
  if (!data) return { ok: false, message: 'Collection not found', status: 404 }
  return { ok: true }
}

export function parseCollectionId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

export async function listSavedCollections(
  supabase: SupabaseClient,
  userId: string
): Promise<SavedCollection[]> {
  const { data: collections, error } = await supabase
    .from('saved_collections')
    .select('id, name, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error

  const rows = collections || []
  if (rows.length === 0) return []

  const ids = rows.map((row) => row.id as string)
  const [{ data: postSaves }, { data: groupSaves }] = await Promise.all([
    supabase.from('post_saves').select('collection_id').eq('user_id', userId).in('collection_id', ids),
    supabase.from('group_post_saves').select('collection_id').eq('user_id', userId).in('collection_id', ids),
  ])

  const counts = new Map<string, number>()
  for (const row of [...(postSaves || []), ...(groupSaves || [])]) {
    const id = row.collection_id as string | null
    if (!id) continue
    counts.set(id, (counts.get(id) || 0) + 1)
  }

  return rows.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    items_count: counts.get(row.id as string) || 0,
  }))
}

export async function loadSaveCollectionNames(
  supabase: SupabaseClient,
  userId: string,
  collectionIds: Array<string | null | undefined>
): Promise<Map<string, string>> {
  const ids = [...new Set(collectionIds.filter((id): id is string => Boolean(id)))]
  const map = new Map<string, string>()
  if (ids.length === 0) return map

  const { data } = await supabase
    .from('saved_collections')
    .select('id, name')
    .eq('user_id', userId)
    .in('id', ids)

  for (const row of data || []) {
    map.set(row.id as string, row.name as string)
  }
  return map
}
