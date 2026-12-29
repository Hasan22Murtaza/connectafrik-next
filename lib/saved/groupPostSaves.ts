import type { SupabaseClient } from '@supabase/supabase-js'

export async function loadGroupPostSavedIds(
  supabase: SupabaseClient,
  userId: string | null | undefined,
  postIds: string[]
): Promise<Set<string>> {
  const saved = new Set<string>()
  if (!userId || postIds.length === 0) return saved

  const { data } = await supabase
    .from('group_post_saves')
    .select('group_post_id')
    .eq('user_id', userId)
    .in('group_post_id', postIds)

  for (const row of data || []) {
    saved.add(row.group_post_id as string)
  }
  return saved
}

export function attachGroupPostSavedFlag<T extends { id: string }>(
  posts: T[],
  savedIds: Set<string>
): Array<T & { is_saved: boolean }> {
  return posts.map((post) => ({
    ...post,
    is_saved: savedIds.has(post.id),
  }))
}
