export const PREDEFINED_CHAT_LISTS = [
  { slug: 'family', name: 'Family', sort_order: 1 },
  { slug: 'friends', name: 'Friends', sort_order: 2 },
  { slug: 'work', name: 'Work', sort_order: 3 },
  { slug: 'unread', name: 'Unread', sort_order: 4 },
] as const

export type PredefinedChatListSlug = (typeof PREDEFINED_CHAT_LISTS)[number]['slug']

export type ChatListRow = {
  id: string
  user_id: string
  name: string
  slug: string | null
  is_predefined: boolean
  sort_order: number
  created_at: string
  updated_at: string
  member_count?: number
  includes_thread?: boolean
}

export function normalizeChatListName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, 64)
}
