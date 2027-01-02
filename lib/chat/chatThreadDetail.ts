import { createServiceClient } from '@/lib/supabase-server'
import { withDisplayName } from '@/lib/profileDisplayName'
import { getThreadBlockState } from '@/lib/chat/chatThreadBlock'

export const CHAT_THREAD_DETAIL_SELECT = `
  id,
  type,
  title,
  name,
  banner_url,
  group_id,
  product_id,
  seller_id,
  disappearing_duration_sec,
  group_banner:groups!chat_threads_group_id_fkey(banner_url),
  product:products!chat_threads_product_id_fkey(id, title, images, seller_id),
  last_message_preview,
  last_message_at,
  last_activity_at,
  created_at,
  updated_at,
  chat_participants(
    user:profiles!user_id(id, username, full_name, avatar_url, status, last_seen)
  )
`

/** Current user's row in `chat_participants` for a thread. */
export type ThreadParticipantPrefs = {
  unread_count: number
  pinned: boolean
  pinned_at: string | null
  archived: boolean
  is_block: boolean
  is_locked: boolean
  locked_at: string | null
  muted_until: string | null
  is_favourite: boolean
  favourited_at: string | null
  blocked_by_other: boolean
}

export async function getMyThreadParticipantPrefs(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  threadId: string
): Promise<ThreadParticipantPrefs> {
  const { data: row } = await serviceClient
    .from('chat_participants')
    .select(
      'unread_count, pinned, pinned_at, archived, is_block, is_locked, locked_at, muted_until, is_favourite, favourited_at'
    )
    .eq('thread_id', threadId)
    .eq('user_id', userId)
    .maybeSingle()
  const blockState = await getThreadBlockState(serviceClient, threadId, userId)
  return {
    unread_count: typeof row?.unread_count === 'number' ? row.unread_count : 0,
    pinned: Boolean(row?.pinned),
    pinned_at: typeof row?.pinned_at === 'string' ? row.pinned_at : null,
    archived: Boolean(row?.archived),
    is_block: blockState.blockedByMe,
    is_locked: Boolean(row?.is_locked),
    locked_at: typeof row?.locked_at === 'string' ? row.locked_at : null,
    muted_until: typeof row?.muted_until === 'string' ? row.muted_until : null,
    is_favourite: Boolean(row?.is_favourite),
    favourited_at: typeof row?.favourited_at === 'string' ? row.favourited_at : null,
    blocked_by_other: blockState.blockedByOther,
  }
}

export async function getMyThreadUnreadCount(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  threadId: string
): Promise<number> {
  const prefs = await getMyThreadParticipantPrefs(serviceClient, userId, threadId)
  return prefs.unread_count
}

export function threadToResponseBody(
  thread: Record<string, unknown>,
  prefs: ThreadParticipantPrefs,
  options?: { is_parent?: boolean }
) {
  const {
    group_banner,
    banner_url: threadBanner,
    archived: _omitArchivedFromThread,
    chat_participants: participants,
    ...threadRest
  } = thread as {
    group_banner?: { banner_url?: string | null } | null
    banner_url?: string | null
    archived?: unknown
    chat_participants?: unknown
  }
  return {
    data: {
      ...threadRest,
      ...(Array.isArray(participants)
        ? { chat_participants: participants.map((p) => (p?.user ? { ...p, user: withDisplayName(p.user) } : p)) }
        : {}),
      banner_url: threadBanner ?? group_banner?.banner_url ?? null,
      unread_count: prefs.unread_count,
      pinned: prefs.pinned,
      pinned_at: prefs.pinned_at,
      archived: prefs.archived,
      is_block: prefs.is_block,
      is_locked: prefs.is_locked,
      locked_at: prefs.locked_at,
      muted_until: prefs.muted_until,
      is_favourite: prefs.is_favourite,
      favourited_at: prefs.favourited_at,
      blocked_by_other: prefs.blocked_by_other,
      /** True when this 1:1 thread is with a family parent of the current managed child/teen. */
      is_parent: options?.is_parent === true,
    },
    meta: {
      page: 0,
      pageSize: 1,
      hasMore: false,
    },
  }
}
