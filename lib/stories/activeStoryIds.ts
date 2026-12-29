import { createServiceClient } from '@/lib/supabase-server'
import { loadFriendMaps } from '@/lib/privacy/queries'

const STORY_ID_CHUNK = 100

export type ProfileStoryFields = {
  story_id: string | null
  storyId: string | null
}

export function profileStoryFields(storyId: string | null | undefined): ProfileStoryFields {
  const id = typeof storyId === 'string' && storyId.trim() ? storyId.trim() : null
  return { story_id: id, storyId: id }
}

/**
 * Latest unexpired story id per user that `viewerId` is allowed to open.
 * Own stories are always included. Other users must be accepted friends and not blocked.
 */
export async function getLatestVisibleStoryIdByUser(
  viewerId: string | null,
  userIds: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (!viewerId) return result

  const unique = [...new Set(userIds.filter((id) => typeof id === 'string' && id.trim()))]
  if (unique.length === 0) return result

  try {
    const others = unique.filter((id) => id !== viewerId)
    const { accepted, blocked } = await loadFriendMaps(viewerId, others)
    const allowed = unique.filter((id) => {
      if (id === viewerId) return true
      return accepted.has(id) && !blocked.has(id)
    })
    if (allowed.length === 0) return result

    const service = createServiceClient()
    const now = new Date().toISOString()

    for (let i = 0; i < allowed.length; i += STORY_ID_CHUNK) {
      const chunk = allowed.slice(i, i + STORY_ID_CHUNK)
      const { data, error } = await service
        .from('stories')
        .select('id, user_id, created_at')
        .in('user_id', chunk)
        .gt('expires_at', now)
        .order('created_at', { ascending: false })

      if (error) throw new Error(error.message)

      for (const row of data || []) {
        const userId = typeof row.user_id === 'string' ? row.user_id : ''
        const storyId = typeof row.id === 'string' ? row.id : ''
        if (!userId || !storyId || result.has(userId)) continue
        result.set(userId, storyId)
      }
    }
  } catch {
    return result
  }

  return result
}

export async function getLatestVisibleStoryId(
  viewerId: string | null,
  userId: string
): Promise<string | null> {
  if (!userId) return null
  const map = await getLatestVisibleStoryIdByUser(viewerId, [userId])
  return map.get(userId) ?? null
}

function participantUserId(participant: {
  user_id?: string
  user?: { id?: string } | Array<{ id?: string }> | null
}): string | null {
  if (typeof participant?.user_id === 'string' && participant.user_id) return participant.user_id
  const user = participant?.user
  if (Array.isArray(user)) {
    const id = user[0]?.id
    return typeof id === 'string' && id ? id : null
  }
  return typeof user?.id === 'string' && user.id ? user.id : null
}

export async function attachLatestStoryIdsToThreads<T extends { chat_participants?: unknown }>(
  threads: T[],
  viewerId: string
): Promise<T[]> {
  if (!Array.isArray(threads) || threads.length === 0) return threads

  const userIds = [
    ...new Set(
      threads.flatMap((thread) =>
        Array.isArray(thread?.chat_participants)
          ? thread.chat_participants
              .map((participant) => participantUserId(participant as { user_id?: string; user?: { id?: string } }))
              .filter((id): id is string => Boolean(id))
          : []
      )
    ),
  ]

  const storyIds = await getLatestVisibleStoryIdByUser(viewerId, userIds)

  return threads.map((thread) => {
    if (!Array.isArray(thread?.chat_participants)) return thread
    return {
      ...thread,
      chat_participants: thread.chat_participants.map((participant: any) => {
        const userId = participantUserId(participant)
        const storyId = userId ? storyIds.get(userId) ?? null : null
        const user = Array.isArray(participant?.user) ? participant.user[0] : participant?.user
        if (!user || typeof user !== 'object') {
          return { ...participant, story_id: storyId }
        }
        return {
          ...participant,
          user: {
            ...user,
            story_id: storyId,
          },
        }
      }),
    }
  })
}
